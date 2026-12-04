import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { PayloadBoundaryError, environmentSchema, parsePocComponent, parsePocComponentJson } from './index';

function fixture() {
  return {
    schemaVersion: 1, id: 'hero-test', name: 'Hero',
    source: { kind: 'synthetic', label: 'Synthetic contract test' },
    implementation: {
      technology: 'elementor', family: 'atomic',
      document: { title: 'Hero', type: 'page', version: '0.4', page_settings: [], content: [{ id: 'test', elType: 'e-flexbox', elements: [] }] },
    },
    requirements: { provider: 'free', features: [] },
    evidence: { status: 'unverified', notes: [] },
  };
}

describe('PoC package shape', () => {
  it('preserves unverified evidence instead of claiming lab validation', () => {
    expect(parsePocComponent(fixture()).evidence.status).toBe('unverified');
  });
  it('rejects unknown schema versions', () => {
    expect(() => parsePocComponent({ ...fixture(), schemaVersion: 2 })).toThrow();
  });
  it.each(['../secret.png', '/asset.png', 'https://example.test/a.png', 'assets/../../a.png'])('rejects unsafe asset path %s', path => {
    expect(() => parsePocComponent({ ...fixture(), assets: [{ id: 'image', path, sha256: 'a'.repeat(64), mimeType: 'image/png' }] })).toThrow();
  });
  it('keeps PRO Elements distinct from official Pro', () => {
    expect(environmentSchema.parse({ provider: 'pro-elements', atomic: true }).provider).toBe('pro-elements');
    expect(environmentSchema.safeParse({ provider: 'pro', atomic: true }).success).toBe(false);
  });
});


const asset = (id: string, path: string, mimeType = 'image/png') => ({ id, path, sha256: 'a'.repeat(64), mimeType });
const issuesOf = (value: unknown) => {
  try { parsePocComponent(value); } catch (error) { if (error instanceof ZodError) return error.issues.map(i => `${i.path.join('.')}: ${i.message}`); throw error; }
  return [];
};

describe('asset identity and references (Q02)', () => {
  it('accepts distinct assets, even when two files share the same bytes', () => {
    expect(issuesOf({ ...fixture(), assets: [asset('hero', 'assets/hero.png'), asset('hero-copy', 'assets/hero-copy.png')] })).toEqual([]);
  });
  it('rejects duplicate asset ids instead of picking one by array order', () => {
    expect(issuesOf({ ...fixture(), assets: [asset('hero', 'assets/a.png'), asset('hero', 'assets/b.png')] })).toEqual(['assets.1.id: Duplicate asset id']);
  });
  it('rejects two ids pointing to the same path', () => {
    expect(issuesOf({ ...fixture(), assets: [asset('a', 'assets/a.png'), asset('b', 'assets/a.png')] })).toEqual(['assets.1.path: Duplicate asset path']);
  });
  it('rejects a path that is also a directory of another asset', () => {
    expect(issuesOf({ ...fixture(), assets: [asset('a', 'assets/a.png'), asset('b', 'assets/a.png/b.png')] })).toEqual(['assets: Asset path is also used as a directory']);
  });
  it('rejects extension/MIME disagreement in the declaration', () => {
    expect(issuesOf({ ...fixture(), assets: [asset('a', 'assets/a.svg', 'image/png')] })).toEqual(['assets.0.path: File extension does not match the declared MIME type']);
  });
  it.each(['Hero', 'a b', 'a\u0000', '-a', 'a/b'])('rejects non-canonical asset id %j', id => {
    expect(issuesOf({ ...fixture(), assets: [asset(id, 'assets/a.png')] })).not.toEqual([]);
  });
  it('rejects duplicate required features', () => {
    expect(issuesOf({ ...fixture(), requirements: { provider: 'free', features: ['e-flexbox', 'e-flexbox'] } })).toEqual(['requirements.features.1: Duplicate feature']);
  });
  it.each(['assets/%2e%2e/secret.png', 'assets/a.png:stream', 'assets/con.png', 'assets/a\u0000.png'])('rejects non-canonical path %j through the package parser', path => {
    expect(issuesOf({ ...fixture(), assets: [asset('a', path)] })).not.toEqual([]);
  });
});

describe('bounded package parsing (Q03)', () => {
  it('parses a valid package from JSON bytes and text', () => {
    const text = JSON.stringify(fixture());
    expect(parsePocComponentJson(new TextEncoder().encode(text)).id).toBe('hero-test');
    expect(parsePocComponentJson(text).id).toBe('hero-test');
  });
  it('applies payload limits before the schema, on objects and on text', () => {
    const big = { ...fixture(), tokens: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`t${i}`, 1])) };
    expect(() => parsePocComponent(big)).toThrow(PayloadBoundaryError);
    expect(() => parsePocComponentJson(JSON.stringify(big))).toThrow(PayloadBoundaryError);
  });
  it('rejects deep page_settings and unbounded free-form content', () => {
    let deep: unknown = 1;
    for (let i = 0; i < 60; i++) deep = [deep];
    const package_ = fixture();
    package_.implementation.document.page_settings = deep as never[];
    expect(() => parsePocComponent(package_)).toThrow(expect.objectContaining({ code: 'too-deep' }));
  });
  it('rejects prototype keys smuggled in content before any consumer merges them', () => {
    const text = JSON.stringify(fixture()).replace('"elType"', '"__proto__":{"isAdmin":true},"elType"');
    expect(() => parsePocComponentJson(text)).toThrow(expect.objectContaining({ code: 'forbidden-key' }));
  });
  it('rejects cyclic objects handed over in memory', () => {
    const value = fixture() as Record<string, unknown>;
    (value.tokens as unknown) = { loop: value };
    expect(() => parsePocComponent(value)).toThrow(expect.objectContaining({ code: 'shared-reference' }));
  });
  it('honours tighter caller limits', () => {
    expect(() => parsePocComponentJson(JSON.stringify(fixture()), { maxBytes: 100 })).toThrow(expect.objectContaining({ code: 'payload-too-large' }));
  });
  it.each([
    ['name with newline', { name: 'Hero\nInjected' }],
    ['unbounded fileKey', { source: { kind: 'figma', label: 'x', fileKey: 'k'.repeat(201), nodeId: '1:2' } }],
  ])('rejects %s', (_label, patch) => {
    expect(issuesOf({ ...fixture(), ...patch })).not.toEqual([]);
  });
  it('bounds environment versions and capabilities', () => {
    expect(environmentSchema.safeParse({ provider: 'free', atomic: true, coreVersion: '9'.repeat(51) }).success).toBe(false);
    expect(environmentSchema.safeParse({ provider: 'free', atomic: true, capabilities: Array(201).fill('x') }).success).toBe(false);
  });
});

describe('declared evidence is not verification (Q06)', () => {
  it('returns the declared status unchanged; parsing never upgrades it', () => {
    expect(parsePocComponentJson(JSON.stringify(fixture())).evidence).toEqual({ status: 'unverified', notes: [] });
    const claimed = { ...fixture(), evidence: { status: 'lab-verified', notes: [] } };
    // Accepted as a claim only: the field documents what the author asserts, not what was observed.
    expect(parsePocComponent(claimed).evidence.status).toBe('lab-verified');
  });
});
