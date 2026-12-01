import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBridgeClient } from './bridge-client';
import { installBridgeHost } from './bridge-host';
import { collectObservation } from './diagnose';
import { BRIDGE_CHANNEL } from './protocol';
import { FakeWindow } from './test/fake-window';

const ID = 'r'.repeat(32);
const observation = collectObservation({});
const reply = (id = ID, extra: Record<string, unknown> = {}) => ({
  channel: BRIDGE_CHANNEL, v: 1, kind: 'response', id, ok: true, observation, ...extra,
});

let ids = 0;
const nextId = () => `req${String(++ids).padStart(16, '0')}`;

beforeEach(() => {
  vi.useFakeTimers();
  ids = 0;
});
afterEach(() => vi.useRealTimers());

describe('cliente + host na mesma janela', () => {
  it('correlaciona requisição e resposta e usa origem explícita', async () => {
    const win = new FakeWindow();
    win.loopback = true;
    const page = { elementor: {}, $e: { run: () => undefined } };
    installBridgeHost(win, { 'diagnose-environment': () => collectObservation(page) });
    const client = createBridgeClient(win, { newId: nextId });

    const result = await client.request('diagnose-environment');
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.observation.globals.elementor).toBe('object');
      expect(result.observation.members['$e.run']).toBe('function');
    }
    expect(win.posted.every(p => p.targetOrigin === 'http://localhost:8080')).toBe(true);
    expect(client.pendingCount()).toBe(0);
    expect(client.stats()).toEqual({ rejected: 0, unmatched: 0 });
  });

  it('host devolve erro fechado quando o handler falha ou produz dado fora do schema', async () => {
    for (const handler of [() => { throw new Error('boom'); }, () => ({ globals: {} }) as never]) {
      const win = new FakeWindow();
      win.loopback = true;
      const dispose = installBridgeHost(win, { 'diagnose-environment': handler });
      const client = createBridgeClient(win, { newId: nextId });
      await expect(client.request('diagnose-environment')).resolves.toEqual({ status: 'error', code: 'internal' });
      dispose();
      client.dispose();
    }
  });
});

describe('cliente', () => {
  it('expira por timeout e conta resposta atrasada como sem correspondência', async () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: () => ID, timeoutMs: 100 });
    const pending = client.request('diagnose-environment');
    vi.advanceTimersByTime(100);
    await expect(pending).resolves.toEqual({ status: 'timeout' });
    win.deliver(reply());
    expect(client.stats().unmatched).toBe(1);
  });

  it('resolve uma única vez para respostas duplicadas', async () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: () => ID });
    const pending = client.request('diagnose-environment');
    win.deliver(reply());
    win.deliver(reply());
    await expect(pending).resolves.toMatchObject({ status: 'ok' });
    expect(client.stats().unmatched).toBe(1);
  });

  it('ignora outra origem, outro frame e mensagens fora do canal', () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: () => ID });
    void client.request('diagnose-environment');
    win.deliver(reply(), { origin: 'http://localhost:9999' });
    win.deliver(reply(), { source: {} });
    win.deliver(reply(), { source: null });
    win.deliver({ type: 'wxt:content-script-started' });
    win.deliver('texto');
    expect(client.pendingCount()).toBe(1);
    expect(client.stats()).toEqual({ rejected: 0, unmatched: 0 });
  });

  it('rejeita resposta malformada no canal sem resolver a pendente', () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: () => ID });
    void client.request('diagnose-environment');
    win.deliver(reply(ID, { script: 'alert(1)' }));
    win.deliver({ channel: BRIDGE_CHANNEL, v: 1, kind: 'response', id: ID, ok: true, observation: { forged: true } });
    win.deliver({ ...reply(), v: 2 });
    expect(client.stats().rejected).toBe(3);
    expect(client.pendingCount()).toBe(1);
  });

  it('não confunde a própria requisição com resposta', () => {
    const win = new FakeWindow();
    win.loopback = true;
    const client = createBridgeClient(win, { newId: () => ID });
    void client.request('diagnose-environment');
    expect(client.stats()).toEqual({ rejected: 0, unmatched: 0 });
    expect(client.pendingCount()).toBe(1);
  });

  it('limita requisições pendentes', async () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: nextId, maxPending: 2 });
    void client.request('diagnose-environment');
    void client.request('diagnose-environment');
    await expect(client.request('diagnose-environment')).resolves.toEqual({ status: 'busy' });
    expect(win.posted).toHaveLength(2);
  });

  it('dispose encerra pendentes, remove listener e recusa novas requisições', async () => {
    const win = new FakeWindow();
    const client = createBridgeClient(win, { newId: nextId });
    const pending = client.request('diagnose-environment');
    client.dispose();
    await expect(pending).resolves.toEqual({ status: 'disposed' });
    expect(win.listenerCount()).toBe(0);
    await expect(client.request('diagnose-environment')).resolves.toEqual({ status: 'disposed' });
    vi.runAllTimers();
  });

  it('não envia nada quando a origem é opaca', async () => {
    const win = new FakeWindow();
    win.location = { origin: 'null' };
    const client = createBridgeClient(win);
    await expect(client.request('diagnose-environment')).resolves.toEqual({ status: 'unavailable' });
    expect(win.posted).toHaveLength(0);
  });
});

describe('host', () => {
  const request = { channel: BRIDGE_CHANNEL, v: 1, kind: 'request', id: ID, command: 'diagnose-environment' };

  it('ignora sem responder comandos desconhecidos, campos extras, outra origem e outro frame', () => {
    const win = new FakeWindow();
    const handler = vi.fn(() => observation);
    installBridgeHost(win, { 'diagnose-environment': handler });
    win.deliver({ ...request, command: 'run-script' });
    win.deliver({ ...request, url: 'https://example.com' });
    win.deliver(request, { origin: 'http://evil.test' });
    win.deliver(request, { source: {} });
    win.deliver(reply());
    expect(handler).not.toHaveBeenCalled();
    expect(win.posted).toHaveLength(0);
  });

  it('aplica limite de requisições por janela de tempo', () => {
    const win = new FakeWindow();
    let t = 0;
    installBridgeHost(win, { 'diagnose-environment': () => observation }, { maxRequests: 2, windowMs: 1000, now: () => t });
    for (let i = 0; i < 5; i++) win.deliver(request);
    expect(win.posted).toHaveLength(2);
    t = 1000;
    win.deliver(request);
    expect(win.posted).toHaveLength(3);
  });

  it('dispose remove o listener', () => {
    const win = new FakeWindow();
    const dispose = installBridgeHost(win, { 'diagnose-environment': () => observation });
    dispose();
    expect(win.listenerCount()).toBe(0);
  });
});
