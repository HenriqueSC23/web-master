/**
 * Structural payload boundary shared by the extension and the Figma importer.
 *
 * This module only bounds work and rejects values that are not plain JSON data.
 * It does not sanitize HTML/SVG/URLs, check Elementor node types or prove
 * compatibility. Counting rules (documented in docs/POC_TEST_REPORT.md):
 *
 * - bytes: UTF-8 length of the received text, or, for an in-memory value, of
 *   its compact `JSON.stringify` serialization;
 * - nodes: every JSON value, including the root, containers and scalars;
 *   object keys are not nodes;
 * - depth: number of nested objects/arrays on the deepest path; the root
 *   container is depth 1 and a scalar root is depth 0.
 *
 * A value passes when bytes <= maxBytes, nodes <= maxNodes and depth <= maxDepth.
 */

export interface PayloadLimits {
  maxBytes: number;
  maxNodes: number;
  maxDepth: number;
}

/** Starting limits from ARCHITECTURE.md §7. Callers may tighten, never raise. */
export const DEFAULT_PAYLOAD_LIMITS: Readonly<PayloadLimits> = Object.freeze({
  maxBytes: 5 * 1024 * 1024,
  maxNodes: 5000,
  maxDepth: 50,
});

export type PayloadBoundaryCode =
  | 'invalid-limits'
  | 'payload-too-large'
  | 'invalid-encoding'
  | 'invalid-json'
  | 'too-many-nodes'
  | 'too-deep'
  | 'unsupported-value'
  | 'shared-reference'
  | 'forbidden-key';

/** Messages are fixed strings; they never echo payload content. */
export class PayloadBoundaryError extends Error {
  readonly code: PayloadBoundaryCode;
  /** JSON Pointer to the offending value when known, segments truncated. */
  readonly pointer: string | undefined;
  constructor(code: PayloadBoundaryCode, message: string, pointer?: string) {
    super(message);
    this.name = 'PayloadBoundaryError';
    this.code = code;
    this.pointer = pointer;
  }
}

/** Keys that change prototype/merge semantics in common consumers. */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function resolvePayloadLimits(limits?: Partial<PayloadLimits>): PayloadLimits {
  const resolved = { ...DEFAULT_PAYLOAD_LIMITS };
  if (!limits) return resolved;
  for (const key of ['maxBytes', 'maxNodes', 'maxDepth'] as const) {
    const value = limits[key];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 0 || value > DEFAULT_PAYLOAD_LIMITS[key]) {
      throw new PayloadBoundaryError('invalid-limits', `Limit ${key} must be an integer between 0 and the default`);
    }
    resolved[key] = value;
  }
  return resolved;
}

/**
 * UTF-8 length of a well-formed string, stopping once `stopAbove` is exceeded.
 * Returns -1 for lone surrogates (not representable as canonical UTF-8).
 */
function utf8Length(text: string, stopAbove: number): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return -1;
      bytes += 4;
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return -1;
    else bytes += 3;
    if (bytes > stopAbove) return bytes;
  }
  return bytes;
}

/** Bytes of `JSON.stringify(text)` in UTF-8, or -1 for lone surrogates. */
function jsonStringBytes(text: string, stopAbove: number): number {
  let bytes = 2;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 0x22 || unit === 0x5c || unit === 0x08 || unit === 0x0c || unit === 0x0a || unit === 0x0d || unit === 0x09) bytes += 2;
    else if (unit < 0x20) bytes += 6;
    else if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return -1;
      bytes += 4;
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return -1;
    else bytes += 3;
    if (bytes > stopAbove) return bytes;
  }
  return bytes;
}

function pointerSegment(key: string | number): string {
  const text = String(key);
  const short = text.length > 32 ? `${text.slice(0, 32)}…` : text;
  return `/${short.replace(/~/g, '~0').replace(/\//g, '~1')}`;
}

/**
 * Linear lexical pre-scan of JSON text: counts nodes and container depth before
 * JSON.parse allocates the tree. Exact for valid JSON; on invalid JSON it may
 * stop early, which is still a rejection.
 */
function scanJsonText(text: string, limits: PayloadLimits): void {
  const containers: number[] = [];
  let nodes = 0;
  let expectKey = false;
  const countNode = () => {
    if (++nodes > limits.maxNodes) throw new PayloadBoundaryError('too-many-nodes', 'Payload has too many JSON values');
  };
  let i = 0;
  while (i < text.length) {
    const c = text.charCodeAt(i);
    if (c === 0x22) {
      let j = i + 1;
      while (j < text.length) {
        const d = text.charCodeAt(j);
        if (d === 0x5c) j += 2;
        else if (d === 0x22) break;
        else j++;
      }
      if (expectKey && containers[containers.length - 1] === 0x7b) expectKey = false;
      else countNode();
      i = j + 1;
    } else if (c === 0x7b || c === 0x5b) {
      countNode();
      containers.push(c);
      if (containers.length > limits.maxDepth) throw new PayloadBoundaryError('too-deep', 'Payload nesting is too deep');
      expectKey = c === 0x7b;
      i++;
    } else if (c === 0x7d || c === 0x5d) {
      containers.pop();
      expectKey = false;
      i++;
    } else if (c === 0x2c) {
      expectKey = containers[containers.length - 1] === 0x7b;
      i++;
    } else if (c === 0x3a || c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) {
      i++;
    } else {
      countNode();
      i++;
      while (i < text.length && /[0-9A-Za-z+\-.]/.test(text[i]!)) i++;
    }
  }
}

/**
 * Iterative check of an in-memory value (JSON.parse output or a structured
 * clone received by the extension). Accepts only null, booleans, finite
 * numbers, well-formed strings, dense arrays and plain/null-prototype objects
 * with enumerable data properties. Getters are inspected via descriptors and
 * never invoked. Repeated references (cycles or aliases) are rejected because
 * JSON cannot represent them. Proxies are outside the model: callers must pass
 * data produced by JSON.parse or structured clone.
 */
export function assertBoundedJsonValue(value: unknown, limits?: Partial<PayloadLimits>): void {
  const max = resolvePayloadLimits(limits);
  const seen = new Set<object>();
  const stack: Array<{ value: unknown; depth: number; pointer: string }> = [{ value, depth: 0, pointer: '' }];
  let nodes = 0;
  let bytes = 0;
  const addBytes = (amount: number, pointer: string) => {
    bytes += amount;
    if (bytes > max.maxBytes) throw new PayloadBoundaryError('payload-too-large', 'Payload exceeds the byte limit', pointer);
  };

  while (stack.length > 0) {
    const item = stack.pop()!;
    const { pointer } = item;
    if (++nodes > max.maxNodes) throw new PayloadBoundaryError('too-many-nodes', 'Payload has too many JSON values', pointer);
    const current = item.value;

    if (current === null) { addBytes(4, pointer); continue; }
    switch (typeof current) {
      case 'boolean': addBytes(current ? 4 : 5, pointer); continue;
      case 'number':
        if (!Number.isFinite(current)) throw new PayloadBoundaryError('unsupported-value', 'Numbers must be finite', pointer);
        addBytes(String(current).length, pointer);
        continue;
      case 'string': {
        const size = jsonStringBytes(current, max.maxBytes - bytes);
        if (size < 0) throw new PayloadBoundaryError('invalid-encoding', 'Strings must be well-formed Unicode', pointer);
        addBytes(size, pointer);
        continue;
      }
      case 'object': break;
      default: throw new PayloadBoundaryError('unsupported-value', 'Value is not JSON data', pointer);
    }

    const container = current as object;
    if (seen.has(container)) throw new PayloadBoundaryError('shared-reference', 'Payload contains a cycle or shared reference', pointer);
    seen.add(container);
    const depth = item.depth + 1;
    if (depth > max.maxDepth) throw new PayloadBoundaryError('too-deep', 'Payload nesting is too deep', pointer);
    const remaining = max.maxNodes - nodes;
    const proto = Object.getPrototypeOf(container);

    if (Array.isArray(container)) {
      if (proto !== Array.prototype) throw new PayloadBoundaryError('unsupported-value', 'Array has a custom prototype', pointer);
      const length = container.length;
      if (length > remaining) throw new PayloadBoundaryError('too-many-nodes', 'Payload has too many JSON values', pointer);
      if (Reflect.ownKeys(container).length !== length + 1) throw new PayloadBoundaryError('unsupported-value', 'Array has extra properties', pointer);
      addBytes(2 + Math.max(0, length - 1), pointer);
      for (let index = length - 1; index >= 0; index--) {
        const descriptor = Reflect.getOwnPropertyDescriptor(container, String(index));
        if (!descriptor || !('value' in descriptor)) throw new PayloadBoundaryError('unsupported-value', 'Array must be dense data', pointer + pointerSegment(index));
        stack.push({ value: descriptor.value, depth, pointer: pointer + pointerSegment(index) });
      }
      continue;
    }

    if (proto !== Object.prototype && proto !== null) throw new PayloadBoundaryError('unsupported-value', 'Only plain objects are accepted', pointer);
    const keys = Reflect.ownKeys(container);
    if (keys.length > remaining) throw new PayloadBoundaryError('too-many-nodes', 'Payload has too many JSON values', pointer);
    addBytes(2 + Math.max(0, keys.length - 1), pointer);
    for (let index = keys.length - 1; index >= 0; index--) {
      const key = keys[index]!;
      if (typeof key !== 'string') throw new PayloadBoundaryError('unsupported-value', 'Symbol keys are not JSON data', pointer);
      const child = pointer + pointerSegment(key);
      if (FORBIDDEN_KEYS.has(key)) throw new PayloadBoundaryError('forbidden-key', 'Key is reserved', child);
      const descriptor = Reflect.getOwnPropertyDescriptor(container, key)!;
      if (!('value' in descriptor) || !descriptor.enumerable) throw new PayloadBoundaryError('unsupported-value', 'Only enumerable data properties are accepted', child);
      const keySize = jsonStringBytes(key, max.maxBytes - bytes);
      if (keySize < 0) throw new PayloadBoundaryError('invalid-encoding', 'Keys must be well-formed Unicode', child);
      addBytes(keySize + 1, child);
      stack.push({ value: descriptor.value, depth, pointer: child });
    }
  }
}

/**
 * Bounded JSON parse. Order: byte length (before decoding/parsing), strict
 * UTF-8 decoding without BOM, lexical node/depth scan, JSON.parse, then the
 * value check above. `input` is the full text or its bytes; consumers reading
 * files or streams must stop reading after `maxBytes + 1` bytes themselves.
 */
export function parseBoundedJson(input: string | Uint8Array, limits?: Partial<PayloadLimits>): unknown {
  const max = resolvePayloadLimits(limits);
  let text: string;
  if (typeof input === 'string') {
    // UTF-16 length is a lower bound of UTF-8 length: cheap early rejection.
    if (input.length > max.maxBytes) throw new PayloadBoundaryError('payload-too-large', 'Payload exceeds the byte limit');
    const size = utf8Length(input, max.maxBytes);
    if (size < 0) throw new PayloadBoundaryError('invalid-encoding', 'Text must be well-formed Unicode');
    if (size > max.maxBytes) throw new PayloadBoundaryError('payload-too-large', 'Payload exceeds the byte limit');
    text = input;
  } else if (input instanceof Uint8Array) {
    if (input.byteLength > max.maxBytes) throw new PayloadBoundaryError('payload-too-large', 'Payload exceeds the byte limit');
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input);
    } catch {
      throw new PayloadBoundaryError('invalid-encoding', 'Payload is not valid UTF-8');
    }
  } else {
    throw new PayloadBoundaryError('unsupported-value', 'Input must be text or bytes');
  }
  if (text.charCodeAt(0) === 0xfeff) throw new PayloadBoundaryError('invalid-encoding', 'Byte order mark is not accepted');

  scanJsonText(text, max);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new PayloadBoundaryError('invalid-json', 'Payload is not valid JSON');
  }
  assertBoundedJsonValue(parsed, max);
  return parsed;
}
