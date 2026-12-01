import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBridgeClient } from '../../apps/extension/src/bridge-client.ts';
import { installBridgeHost } from '../../apps/extension/src/bridge-host.ts';
import { collectObservation } from '../../apps/extension/src/diagnose.ts';
import { BRIDGE_CHANNEL } from '../../apps/extension/src/protocol.ts';
import { FakeWindow } from '../../apps/extension/src/test/fake-window.ts';

// Unit tests with the extension's existing transport double. These do not exercise a browser.
const ID = 'independent_qa_request_001';
const request = { channel: BRIDGE_CHANNEL, v: 1, kind: 'request', id: ID, command: 'diagnose-environment' };
afterEach(() => vi.useRealTimers());

describe('closed diagnostic bridge and lifecycle', () => {
  it('keeps its valid-request budget after rejecting an invalid flood, then disposes the host', () => {
    const win = new FakeWindow();
    const observe = vi.fn(() => collectObservation({}));
    const stop = installBridgeHost(win, { 'diagnose-environment': observe }, { maxRequests: 1 });
    try {
      for (let i = 0; i < 20; i++) {
        win.deliver({ ...request, command: 'insert-component' });
        win.deliver(request, { source: {} });
        win.deliver({ ...request, payload: '<script>untrusted text only</script>' });
      }
      expect(observe).not.toHaveBeenCalled();
      expect(win.posted).toEqual([]);
      win.deliver(request);
      expect(observe).toHaveBeenCalledTimes(1);
      expect(win.posted).toHaveLength(1);
      stop();
      win.deliver(request);
      expect(observe).toHaveBeenCalledTimes(1);
      expect(win.listenerCount()).toBe(0);
    } finally {
      stop();
    }
  });

  it('drops late responses after client disposal even while the MAIN host still exists', async () => {
    vi.useFakeTimers();
    const win = new FakeWindow();
    const observe = vi.fn(() => collectObservation({}));
    const stop = installBridgeHost(win, { 'diagnose-environment': observe });
    const client = createBridgeClient(win, { newId: () => ID });
    try {
      const pending = client.request('diagnose-environment');
      client.dispose();
      await expect(pending).resolves.toEqual({ status: 'disposed' });
      expect(client.pendingCount()).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      // Explicitly document the current WXT limitation: host is NOT invalidated by client disposal.
      win.deliver(request);
      expect(observe).toHaveBeenCalledTimes(1);
      expect(win.listenerCount()).toBe(1);
      expect(client.stats()).toEqual({ rejected: 0, unmatched: 0 });
      await expect(client.request('diagnose-environment')).resolves.toEqual({ status: 'disposed' });
    } finally {
      client.dispose();
      stop();
    }
  });

  it('demonstrates that a same-frame page can forge the correlated observation', async () => {
    const win = new FakeWindow();
    // No host installed: the only reply is the forged page message.
    const client = createBridgeClient(win, { newId: () => ID });
    try {
      const pending = client.request('diagnose-environment');
      win.deliver({
        channel: BRIDGE_CHANNEL, v: 1, kind: 'response', id: ID, ok: true,
        observation: collectObservation({ elementorPro: { config: { version: '4.4.2' } } }),
      });
      const response = await pending;
      expect(response.status).toBe('ok');
      if (response.status !== 'ok') throw new Error('Expected the documented untrusted observation');
      expect(response.observation.versions['elementorPro.config.version']).toEqual({ state: 'present', value: '4.4.2' });
    } finally {
      client.dispose();
    }
  });
});
