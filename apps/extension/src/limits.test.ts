import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBridgeClient } from './bridge-client';
import { installBridgeHost } from './bridge-host';
import { collectObservation } from './diagnose';
import { BRIDGE_CHANNEL, MESSAGE_LIMITS, TOGGLE_PANEL_MESSAGE, isWithinMessageLimits } from './protocol';
import { handleRuntimeMessage } from './runtime-messages';
import { FakeWindow } from './test/fake-window';

// Limite global (contracts.assertBoundedJsonValue) aplicado antes dos schemas.
const ID = 'b'.repeat(32);
const request = { channel: BRIDGE_CHANNEL, v: 1, kind: 'request', id: ID, command: 'diagnose-environment' };
const observation = collectObservation({ elementor: { config: { version: '9.9.9' } }, $e: { run() {} } });
const response = { channel: BRIDGE_CHANNEL, v: 1, kind: 'response', id: ID, ok: true, observation };

const nest = (depth: number): unknown => (depth === 0 ? 1 : { a: nest(depth - 1) });

/** Payloads que o limite deve recusar; todos carregam o canal para chegar à checagem. */
const oversized: Array<[string, (base: Record<string, unknown>) => unknown]> = [
  ['string grande (> 8 KiB)', b => ({ ...b, pad: 'x'.repeat(MESSAGE_LIMITS.maxBytes) })],
  ['muitos valores (> 128)', b => ({ ...b, pad: Array.from({ length: 130 }, () => 0) })],
  ['profundo (> 8)', b => ({ ...b, pad: nest(9) })],
  ['não JSON: função', b => ({ ...b, pad: () => 1 })],
  ['não JSON: undefined', b => ({ ...b, pad: undefined })],
  ['não JSON: NaN', b => ({ ...b, pad: Number.NaN })],
  ['não JSON: Date', b => ({ ...b, pad: new Date(0) })],
  ['não JSON: Map', b => ({ ...b, pad: new Map() })],
  ['referência cíclica', b => { const o: Record<string, unknown> = { ...b }; o.self = o; return o; }],
  ['chave __proto__', b => JSON.parse(`{"__proto__":{"x":1},"channel":${JSON.stringify(b.channel)}}`)],
  ['surrogate isolado', b => ({ ...b, pad: '\ud800' })],
];

describe('MESSAGE_LIMITS', () => {
  it('é pequeno e explícito', () => {
    expect(MESSAGE_LIMITS).toEqual({ maxBytes: 8192, maxNodes: 128, maxDepth: 8 });
  });

  it('aceita a requisição e a resposta fechadas legítimas', () => {
    expect(isWithinMessageLimits(request)).toBe(true);
    expect(isWithinMessageLimits(response)).toBe(true);
    expect(isWithinMessageLimits(TOGGLE_PANEL_MESSAGE)).toBe(true);
    expect(JSON.stringify(response).length).toBeLessThan(1024);
  });

  it.each(oversized)('recusa %s', (_label, make) => {
    expect(isWithinMessageLimits(make(request))).toBe(false);
  });
});

describe('host com payload fora do limite', () => {
  it.each(oversized)('não aciona handler nem responde: %s', (_label, make) => {
    const win = new FakeWindow();
    const handler = vi.fn(() => observation);
    installBridgeHost(win, { 'diagnose-environment': handler });
    win.deliver(make(request));
    expect(handler).not.toHaveBeenCalled();
    expect(win.posted).toHaveLength(0);
  });

  it('dentro do limite mas com campo extra ou string longa continua recusado pelo schema', () => {
    const win = new FakeWindow();
    const handler = vi.fn(() => observation);
    installBridgeHost(win, { 'diagnose-environment': handler });
    win.deliver({ ...request, pad: 'x'.repeat(4000) });
    win.deliver({ ...request, id: 'c'.repeat(4000) });
    win.deliver({ ...request, command: 'x'.repeat(2000) });
    expect(handler).not.toHaveBeenCalled();
    expect(win.posted).toHaveLength(0);
  });
});

describe('cliente com resposta fora do limite', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each(oversized)('não resolve a pendente e conta rejeição: %s', (_label, make) => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: () => ID });
    void client.request('diagnose-environment');
    win.deliver(make(response));
    expect(client.pendingCount()).toBe(1);
    expect(client.stats().rejected).toBe(1);
    client.dispose();
  });

  it('versão grande dentro do limite é recusada pelo schema', () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: () => ID });
    void client.request('diagnose-environment');
    const bad = structuredClone(response);
    (bad.observation.versions as Record<string, unknown>)['ElementorConfig.version'] = { state: 'present', value: '1'.repeat(3000) };
    win.deliver(bad);
    expect(client.pendingCount()).toBe(1);
    expect(client.stats().rejected).toBe(1);
    client.dispose();
  });
});

describe('runtime com payload fora do limite', () => {
  const EXT = 'abcdefghijklmnopabcdefghijklmnop';
  it.each(oversized)('não alterna o painel: %s', (_label, make) => {
    const toggle = vi.fn(() => true);
    const reply = handleRuntimeMessage(make(TOGGLE_PANEL_MESSAGE), { id: EXT }, { extensionId: EXT, toggle });
    expect(reply).toEqual({ ok: false, reason: 'rejected' });
    expect(toggle).not.toHaveBeenCalled();
  });
});

describe('ordem: limite antes do schema', () => {
  it('schema nem é consultado para payload fora do limite (host, cliente, runtime)', async () => {
    const protocol = await import('./protocol');
    const reqSpy = vi.spyOn(protocol.bridgeRequestSchema, 'safeParse');
    const resSpy = vi.spyOn(protocol.bridgeResponseSchema, 'safeParse');
    const rtSpy = vi.spyOn(protocol.runtimeMessageSchema, 'safeParse');
    const win = new FakeWindow();
    installBridgeHost(win, { 'diagnose-environment': () => observation });
    const client = createBridgeClient(win, { newId: () => ID });
    void client.request('diagnose-environment');
    win.deliver({ ...request, pad: 'x'.repeat(9000) });
    win.deliver({ ...response, pad: nest(9) });
    handleRuntimeMessage({ ...TOGGLE_PANEL_MESSAGE, pad: Array(200).fill(0) }, { id: 'e' }, { extensionId: 'e', toggle: () => true });
    expect(reqSpy).not.toHaveBeenCalled();
    expect(resSpy).not.toHaveBeenCalled();
    expect(rtSpy).not.toHaveBeenCalled();
    client.dispose();
    vi.restoreAllMocks();
  });

  it('recusa objeto que o Zod aceitaria: protótipo customizado e getter (sem invocá-lo)', () => {
    const protocol = { request, toggle: TOGGLE_PANEL_MESSAGE };
    const withProto = Object.assign(Object.create({ inherited: true }), protocol.request);
    let getterCalls = 0;
    const withGetter = Object.defineProperty({ ...protocol.request }, 'id', {
      enumerable: true,
      get() { getterCalls += 1; return ID; },
    });

    const win = new FakeWindow();
    const handler = vi.fn(() => observation);
    installBridgeHost(win, { 'diagnose-environment': handler });
    win.deliver(withProto);
    win.deliver(withGetter);
    expect(handler).not.toHaveBeenCalled();
    expect(getterCalls).toBe(0);

    const toggle = vi.fn(() => true);
    const rtProto = Object.assign(Object.create({ x: 1 }), protocol.toggle);
    expect(handleRuntimeMessage(rtProto, { id: 'e' }, { extensionId: 'e', toggle })).toEqual({ ok: false, reason: 'rejected' });
    expect(toggle).not.toHaveBeenCalled();
  });
});
