import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PAYLOAD_LIMITS, PayloadBoundaryError, assertBoundedJsonValue, parseBoundedJson } from './boundary.ts';

const MiB = 1024 * 1024;
const utf8 = (text: string) => new TextEncoder().encode(text);

function codeOf(run: () => unknown): string | undefined {
  try { run(); } catch (error) { return error instanceof PayloadBoundaryError ? error.code : `other:${(error as Error).name}`; }
  return undefined;
}
function errorOf(run: () => unknown): PayloadBoundaryError {
  try { run(); } catch (error) { if (error instanceof PayloadBoundaryError) return error; throw error; }
  throw new Error('expected rejection');
}
/** JSON string literal whose total UTF-8 size is exactly `bytes`, using `unit` (1–4 bytes) as filler. */
function literalOfBytes(bytes: number, unit = 'a'): string {
  const unitBytes = utf8(unit).length;
  const body = bytes - 2;
  return `"${unit.repeat(Math.floor(body / unitBytes))}${'a'.repeat(body % unitBytes)}"`;
}
const nestedArrays = (depth: number) => '['.repeat(depth) + ']'.repeat(depth);

afterEach(() => vi.restoreAllMocks());

describe('byte limit (UTF-8, measured before JSON.parse)', () => {
  it('uses 5 MiB / 5000 nodes / depth 50 as defaults', () => {
    expect(DEFAULT_PAYLOAD_LIMITS).toEqual({ maxBytes: 5 * MiB, maxNodes: 5000, maxDepth: 50 });
  });
  it.each([['ASCII', 'a'], ['2-byte é', 'é'], ['3-byte €', '€'], ['4-byte emoji', '😀']])('accepts exactly 5 MiB and rejects 5 MiB + 1 with %s', (_label, unit) => {
    const exact = literalOfBytes(5 * MiB, unit);
    expect(utf8(exact).length).toBe(5 * MiB);
    expect(typeof parseBoundedJson(exact)).toBe('string');
    expect(codeOf(() => parseBoundedJson(literalOfBytes(5 * MiB + 1, unit)))).toBe('payload-too-large');
  });
  it('counts multibyte text by UTF-8 bytes, not UTF-16 length', () => {
    const text = literalOfBytes(1000, 'é');
    expect(text.length).toBeLessThan(1000);
    expect(codeOf(() => parseBoundedJson(text, { maxBytes: 999 }))).toBe('payload-too-large');
    expect(codeOf(() => parseBoundedJson(text, { maxBytes: 1000 }))).toBeUndefined();
  });
  it('rejects oversized bytes before decoding or parsing them', () => {
    const parse = vi.spyOn(JSON, 'parse');
    const invalidUtf8 = new Uint8Array(65).fill(0xff);
    expect(codeOf(() => parseBoundedJson(invalidUtf8, { maxBytes: 64 }))).toBe('payload-too-large');
    expect(parse).not.toHaveBeenCalled();
  });
  it('accepts bytes exactly at the limit', () => {
    expect(parseBoundedJson(utf8(literalOfBytes(64, 'é')), { maxBytes: 64 })).toBe('é'.repeat(31));
  });
});

describe('encoding', () => {
  it.each([
    ['invalid byte', [0x22, 0xff, 0x22]],
    ['overlong slash', [0x22, 0xc0, 0xaf, 0x22]],
    ['UTF-8 encoded surrogate', [0x22, 0xed, 0xa0, 0x80, 0x22]],
    ['truncated sequence', [0x22, 0xe2, 0x82]],
  ])('rejects %s in bytes', (_label, bytes) => {
    expect(codeOf(() => parseBoundedJson(new Uint8Array(bytes)))).toBe('invalid-encoding');
  });
  it('rejects a byte order mark in bytes and text', () => {
    expect(codeOf(() => parseBoundedJson(new Uint8Array([0xef, 0xbb, 0xbf, 0x31])))).toBe('invalid-encoding');
    expect(codeOf(() => parseBoundedJson('\ufeff1'))).toBe('invalid-encoding');
  });
  it('rejects lone surrogates in raw text and in escaped JSON strings', () => {
    expect(codeOf(() => parseBoundedJson('"\ud800"'))).toBe('invalid-encoding');
    expect(codeOf(() => parseBoundedJson('"\\ud800"'))).toBe('invalid-encoding');
    expect(parseBoundedJson('"\\ud83d\\ude00"')).toBe('😀');
  });
  it('reports invalid JSON with a stable code', () => {
    expect(codeOf(() => parseBoundedJson('{"a":'))).toBe('invalid-json');
    expect(codeOf(() => parseBoundedJson('NaN'))).toBe('invalid-json');
  });
});

describe('depth and node limits on text', () => {
  it('accepts depth 50 and rejects depth 51 without calling JSON.parse', () => {
    expect(codeOf(() => parseBoundedJson(nestedArrays(50)))).toBeUndefined();
    const parse = vi.spyOn(JSON, 'parse');
    expect(codeOf(() => parseBoundedJson(nestedArrays(51)))).toBe('too-deep');
    expect(parse).not.toHaveBeenCalled();
  });
  it('rejects very deep text linearly, without recursion', () => {
    expect(codeOf(() => parseBoundedJson(nestedArrays(500_000)))).toBe('too-deep');
  });
  it('scalar root is depth 0 and a root container is depth 1', () => {
    expect(codeOf(() => parseBoundedJson('7', { maxDepth: 0 }))).toBeUndefined();
    expect(codeOf(() => parseBoundedJson('{}', { maxDepth: 0 }))).toBe('too-deep');
    expect(codeOf(() => parseBoundedJson('{"a":[1]}', { maxDepth: 2 }))).toBeUndefined();
    expect(codeOf(() => parseBoundedJson('{"a":[[]]}', { maxDepth: 2 }))).toBe('too-deep');
  });
  it('counts every value including the root, but not object keys', () => {
    const array = (values: number) => `[${Array(values).fill(0).join(',')}]`;
    expect(codeOf(() => parseBoundedJson(array(4999)))).toBeUndefined();
    const parse = vi.spyOn(JSON, 'parse');
    expect(codeOf(() => parseBoundedJson(array(5000)))).toBe('too-many-nodes');
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
    const object = (keys: number) => `{${Array.from({ length: keys }, (_, i) => `"k${i}":true`).join(',')}}`;
    expect(codeOf(() => parseBoundedJson(object(4999)))).toBeUndefined();
    expect(codeOf(() => parseBoundedJson(object(5000)))).toBe('too-many-nodes');
  });
  it('ignores brackets, commas and quotes inside strings and keys', () => {
    const tricky = JSON.stringify({ '{[': '[[[[,,,\\"]]]', 'a"b': ['}{', '\\'] });
    expect(parseBoundedJson(tricky, { maxNodes: 5, maxDepth: 2 })).toEqual(JSON.parse(tricky));
    expect(codeOf(() => parseBoundedJson(tricky, { maxNodes: 4 }))).toBe('too-many-nodes');
    expect(codeOf(() => parseBoundedJson(JSON.stringify('['.repeat(200)), { maxDepth: 0 }))).toBeUndefined();
  });
});

describe('in-memory values (structured clone / JSON.parse output)', () => {
  it('computes bytes exactly as compact JSON.stringify in UTF-8', () => {
    const samples: unknown[] = [
      { quote: '"', slash: '\\', controls: '\b\f\n\r\t\u0000\u001f', unicode: 'ção€😀', n: [-0, 1e21, 0.1, -5e-7], flags: [true, false, null] },
      [[], {}, '', [{}]],
      'plain',
    ];
    for (const sample of samples) {
      const exact = utf8(JSON.stringify(sample)).length;
      expect(codeOf(() => assertBoundedJsonValue(sample, { maxBytes: exact }))).toBeUndefined();
      expect(codeOf(() => assertBoundedJsonValue(sample, { maxBytes: exact - 1 }))).toBe('payload-too-large');
    }
  });
  it('applies the same node and depth counts as the text scanner', () => {
    const value = { a: [1, { b: 'x' }], c: null };
    expect(codeOf(() => assertBoundedJsonValue(value, { maxNodes: 6, maxDepth: 3 }))).toBeUndefined();
    expect(codeOf(() => parseBoundedJson(JSON.stringify(value), { maxNodes: 6, maxDepth: 3 }))).toBeUndefined();
    expect(codeOf(() => assertBoundedJsonValue(value, { maxNodes: 5 }))).toBe('too-many-nodes');
    expect(codeOf(() => parseBoundedJson(JSON.stringify(value), { maxNodes: 5 }))).toBe('too-many-nodes');
    expect(codeOf(() => assertBoundedJsonValue(value, { maxDepth: 2 }))).toBe('too-deep');
    expect(codeOf(() => parseBoundedJson(JSON.stringify(value), { maxDepth: 2 }))).toBe('too-deep');
  });
  it('rejects cycles and shared references instead of looping', () => {
    const cyclic: Record<string, unknown> = { a: 1 };
    cyclic.self = cyclic;
    expect(codeOf(() => assertBoundedJsonValue(cyclic))).toBe('shared-reference');
    const shared = { x: 1 };
    expect(errorOf(() => assertBoundedJsonValue({ a: shared, b: shared })).pointer).toBe('/b');
  });
  it('rejects a huge array by its length before visiting elements', () => {
    const huge = new Array(10_000_000).fill(0);
    expect(codeOf(() => assertBoundedJsonValue(huge))).toBe('too-many-nodes');
  });
  it('never invokes getters', () => {
    const getter = vi.fn(() => 'secret');
    const value = Object.defineProperty({}, 'x', { get: getter, enumerable: true });
    expect(codeOf(() => assertBoundedJsonValue(value))).toBe('unsupported-value');
    expect(getter).not.toHaveBeenCalled();
  });
  it.each([
    ['class instance', new (class Box { v = 1; })()],
    ['Date', new Date(0)],
    ['Map', new Map()],
    ['sparse array', [1, , 3]],
    ['array with extra property', Object.assign([1], { extra: true })],
    ['symbol key', { [Symbol('s')]: 1 }],
    ['non-enumerable property', Object.defineProperty({}, 'hidden', { value: 1, enumerable: false })],
    ['NaN', { n: NaN }],
    ['Infinity', [Infinity]],
    ['undefined', { u: undefined }],
    ['function', [() => 1]],
    ['bigint', { b: 1n }],
  ])('rejects %s', (_label, value) => {
    expect(codeOf(() => assertBoundedJsonValue(value))).toBe('unsupported-value');
  });
  it('accepts null-prototype objects', () => {
    const value = Object.assign(Object.create(null), { a: 1 });
    expect(codeOf(() => assertBoundedJsonValue(value))).toBeUndefined();
  });
  it.each(['__proto__', 'constructor', 'prototype'])('rejects reserved key %s, including from JSON.parse', key => {
    const error = errorOf(() => parseBoundedJson(`{"a":[{"${key}":{"polluted":true}}]}`));
    expect(error.code).toBe('forbidden-key');
    expect(error.pointer).toBe(`/a/0/${key}`);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('limits and error hygiene', () => {
  it.each([{ maxNodes: 5001 }, { maxBytes: 5 * MiB + 1 }, { maxDepth: 51 }, { maxDepth: -1 }, { maxNodes: 1.5 }])('refuses to raise or corrupt limits %o', limits => {
    expect(codeOf(() => parseBoundedJson('1', limits))).toBe('invalid-limits');
  });
  it('does not echo payload content in messages', () => {
    const error = errorOf(() => parseBoundedJson(JSON.stringify({ token: 'TOP-SECRET-VALUE'.repeat(10) }), { maxBytes: 20 }));
    expect(error.message).not.toContain('TOP-SECRET');
  });
  it('truncates long keys in pointers', () => {
    const key = 'k'.repeat(1000);
    const error = errorOf(() => assertBoundedJsonValue({ [key]: NaN }));
    expect(error.pointer!.length).toBeLessThan(40);
  });
});
