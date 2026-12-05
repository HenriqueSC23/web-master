// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Panel } from '../panel/Panel';
import type { GlobalsCaptureClient, GlobalsCaptureResult } from './client';
import { GlobalsCapturePanel } from './GlobalsCapturePanel';

// DOM simulado em Shadow DOM; invariantes de fronteira, não certifica o editor real.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let shadow: ShadowRoot;
let root: Root;
const SUMMARY: GlobalsCaptureResult = { ok: true, value: { elements: 4, globalClasses: 1, variables: 1, digest: 'a'.repeat(32), omitted: [] } };

function fakeClient() {
  let resolve!: (r: GlobalsCaptureResult) => void;
  const capture = vi.fn(() => new Promise<GlobalsCaptureResult>(r => { resolve = r; }));
  const client = { capture, isBusy: () => false, dispose: vi.fn() } as unknown as GlobalsCaptureClient;
  return { client, capture, resolve: (r: GlobalsCaptureResult) => resolve(r) };
}
const button = () => [...shadow.querySelectorAll('button')].find(b => b.textContent === 'Capturar com globais') as HTMLButtonElement | undefined;
const status = () => shadow.querySelector('#wm-globals-status')!;
const section = () => shadow.querySelector('.wm-globals')!;

beforeEach(() => {
  const host = document.createElement('div');
  document.body.append(host);
  shadow = host.attachShadow({ mode: 'open' });
  const container = document.createElement('div');
  shadow.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

describe('GlobalsCapturePanel', () => {
  it('a forged click changes nothing and calls nothing', () => {
    const { client, capture } = fakeClient();
    act(() => root.render(<GlobalsCapturePanel client={client} />));
    act(() => button()!.click()); // happy-dom: isTrusted false, como um clique da página
    expect(capture).not.toHaveBeenCalled();
    expect(status().textContent).toBe('');
    expect(section().getAttribute('aria-busy')).toBe('false');
  });

  it('busy before the response, one request on double click, focus kept on the button, accessible status', async () => {
    const { client, capture, resolve } = fakeClient();
    act(() => root.render(<GlobalsCapturePanel client={client} isTrustedGesture={() => true} />));
    const b = button()!;
    b.focus();
    act(() => { b.click(); b.click(); });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(section().getAttribute('aria-busy')).toBe('true');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.disabled).toBe(false);
    expect(status().getAttribute('role')).toBe('status');
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(b.getAttribute('aria-describedby')).toBe('wm-globals-status');
    await act(async () => resolve(SUMMARY));
    expect(status().textContent).toContain('4 elementos, 1 classe, 1 variável');
    expect(status().textContent).toContain('a'.repeat(32));
    expect(status().textContent).toContain('nada enviado nem importado');
    expect(section().getAttribute('aria-busy')).toBe('false');
    expect(shadow.activeElement).toBe(b);
  });

  it('shows only closed text for failures, including unknown codes', async () => {
    const { client, resolve } = fakeClient();
    act(() => root.render(<GlobalsCapturePanel client={client} isTrustedGesture={() => true} />));
    act(() => button()!.click());
    await act(async () => resolve({ ok: false, code: '<img src=x>' as any }));
    expect(status().textContent).toBe('Recusado: falha inesperada.');
    expect(shadow.querySelector('img')).toBeNull();
  });

  it('a late response after unmount does not update or warn', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { client, resolve } = fakeClient();
    act(() => root.render(<GlobalsCapturePanel client={client} isTrustedGesture={() => true} />));
    act(() => button()!.click());
    act(() => root.render(<div />));
    await act(async () => resolve(SUMMARY));
    expect(shadow.textContent).not.toContain('Capturado');
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('Panel: no section without the client (gate off); with it, Escape from the button still closes', () => {
    const onClose = vi.fn();
    act(() => root.render(<Panel postId={66} onClose={onClose} diagnose={() => new Promise(() => {})} />));
    expect(button()).toBeUndefined();
    const { client } = fakeClient();
    act(() => root.render(<Panel postId={66} onClose={onClose} diagnose={() => new Promise(() => {})} globals={client} />));
    expect(button()).toBeDefined();
    act(() => { button()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
