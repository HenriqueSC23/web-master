import { describe, expect, it, vi } from 'vitest';
import { CLASS_ID, message, realService, sender, testBundle } from '../test/globals-capture-fixture';
import { GLOBALS_CAPTURE_ENABLED, isGlobalsMessage, routeGlobalsCapture } from './feature';
import { globalsReplySchema } from './protocol';

const REJECTED = { ok: false, type: 'failure', code: 'rejected' };
const importAction = () => ({ type: 'import', source: { origin: 'http://127.0.0.1:8086', postId: 66 }, bundle: testBundle(), target: { kind: 'document' }, finalizeCache: true });
const spyService = () => ({ handle: vi.fn(async () => ({ ok: false as const, code: 'dirty' as const })) });

describe('globals capture gate and closed background route (unit, not WordPress)', () => {
  it('ships with capture enabled after the real browser proof; import remains independently blocked', () => {
    expect(GLOBALS_CAPTURE_ENABLED).toBe(true);
  });

  it('gate off: a valid capture is refused without touching the service', async () => {
    const service = spyService();
    expect(await routeGlobalsCapture(message(66), sender(), { enabled: false, service })).toEqual(REJECTED);
    expect(await routeGlobalsCapture(message(66), sender(), { enabled: true, service: null })).toEqual(REJECTED);
    expect(service.handle).not.toHaveBeenCalled();
  });

  it('import is refused even with the gate on, valid schema and an authorized B135 sender', async () => {
    const { service, executeInMain } = realService();
    const handle = vi.spyOn(service, 'handle');
    const reply = await routeGlobalsCapture(message(135, importAction()), sender('http://127.0.0.1:8087', 135), { enabled: true, service });
    expect(reply).toEqual(REJECTED);
    expect(handle).not.toHaveBeenCalled();
    expect(executeInMain).not.toHaveBeenCalled();
  });

  it('capture-only background service independently refuses import without a journal, even if routing is bypassed', async () => {
    const { service, executeInMain } = realService();
    const capture = await routeGlobalsCapture(message(66), sender(), { enabled: true, service });
    expect(capture).toMatchObject({ ok: true, type: 'capture' });
    expect(executeInMain).toHaveBeenCalledTimes(1);
    const direct = await service.handle(message(135, importAction()), sender('http://127.0.0.1:8087', 135));
    expect(direct).toEqual({ ok: false, code: 'journal', detail: 'journal-unavailable' });
    expect(executeInMain).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['forged import type casing', message(66, { type: 'IMPORT' })],
    ['capture with extra action field', message(66, { type: 'capture', bundle: {} })],
    ['capture with extra top-level field', { ...message(66), command: 'import' }],
    ['import smuggled as capture sibling', { ...message(66), action: { type: 'capture' }, import: importAction() }],
    ['wrong channel version', { ...message(66), v: 2 }],
    ['non-object', 'capture'],
    ['oversized', { ...message(66), pad: 'x'.repeat(100 * 1024) }],
  ])('refuses %s before the service', async (_name, forged) => {
    const service = spyService();
    expect(await routeGlobalsCapture(forged, sender(), { enabled: true, service })).toEqual(REJECTED);
    expect(service.handle).not.toHaveBeenCalled();
  });

  it('passes the service only a rebuilt capture message, never the original object', async () => {
    const service = spyService();
    const original = message(66);
    const who = sender();
    await routeGlobalsCapture(original, who, { enabled: true, service });
    expect(service.handle).toHaveBeenCalledTimes(1);
    const [passed, passedSender] = service.handle.mock.calls[0] as unknown as [any, unknown];
    expect(passed).toEqual(original);
    expect(passed).not.toBe(original);
    expect(passed.action).not.toBe(original.action);
    expect(passedSender).toBe(who);
  });

  it('a non-capture success from the service never leaves the route; a throw becomes exception', async () => {
    const leaking = { handle: vi.fn(async () => ({ ok: true, type: 'import' }) as any) };
    expect(await routeGlobalsCapture(message(66), sender(), { enabled: true, service: leaking })).toEqual({ ok: false, type: 'failure', code: 'exception' });
    const throwing = { handle: vi.fn(async () => { throw new Error('private detail'); }) };
    expect(await routeGlobalsCapture(message(66), sender(), { enabled: true, service: throwing })).toEqual({ ok: false, type: 'failure', code: 'exception' });
  });

  it('with the real service: A66 capture returns a schema-valid reply; protected and non-source pages never run MAIN', async () => {
    const { service, executeInMain } = realService();
    const ok = await routeGlobalsCapture(message(66), sender(), { enabled: true, service });
    const parsed = globalsReplySchema.safeParse(ok);
    expect(parsed.success && parsed.data.ok && parsed.data.type === 'capture' && parsed.data.counts).toEqual({ elements: 4, globalClasses: 1, variables: 1 });
    expect(executeInMain).toHaveBeenCalledTimes(1);
    for (const [origin, postId] of [['http://127.0.0.1:8086', 25], ['http://127.0.0.1:8087', 59], ['http://127.0.0.1:8086', 134]] as const) {
      const reply = await routeGlobalsCapture(message(postId), sender(origin, postId), { enabled: true, service });
      expect(reply).toMatchObject({ ok: false, code: 'protected-post' });
    }
    expect(await routeGlobalsCapture(message(66), { ...sender(), id: 'other-extension' }, { enabled: true, service })).toEqual(REJECTED);
    expect(await routeGlobalsCapture(message(66), { ...sender(), frameId: 3 }, { enabled: true, service })).toEqual(REJECTED);
    expect(executeInMain).toHaveBeenCalledTimes(1);
  });

  it('recognizes only its own channel', () => {
    expect(isGlobalsMessage(message(66))).toBe(true);
    expect(isGlobalsMessage({ channel: 'webmaster.poc.native' })).toBe(false);
    expect(isGlobalsMessage(null)).toBe(false);
    expect(CLASS_ID).toMatch(/^g-/);
  });
});
