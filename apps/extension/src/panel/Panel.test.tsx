// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeResult } from '../bridge-client';
import { collectObservation } from '../diagnose';
import { Panel } from './Panel';

// Renderização em DOM simulado dentro de Shadow DOM; não certifica o editor real.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let shadow: ShadowRoot;
let root: Root;

function render(diagnose: () => Promise<BridgeResult>, onClose = vi.fn()) {
  act(() => {
    root.render(<Panel postId={12} onClose={onClose} diagnose={diagnose} />);
  });
  return onClose;
}

const q = <T extends Element>(selector: string) => shadow.querySelector<T>(selector);
const buttonByText = (text: string) =>
  [...shadow.querySelectorAll('button')].find(b => b.textContent === text) as HTMLButtonElement | undefined;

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

describe('Panel', () => {
  it('recebe foco ao montar e fecha com Escape', () => {
    const onClose = render(() => new Promise(() => {}));
    expect(shadow.activeElement).toBe(q('[role="dialog"]'));
    act(() => {
      q('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('botão Fechar chama onClose', () => {
    const onClose = render(() => new Promise(() => {}));
    act(() => buttonByText('Fechar')!.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mostra observação como não verificada', async () => {
    const observation = collectObservation({ elementor: {}, $e: { run() {} } });
    render(async () => ({ status: 'ok', observation }));
    await act(async () => buttonByText('Observar ambiente')!.click());
    expect(q('caption')!.textContent).toBe('Observado na página (não verificado)');
    expect(shadow.textContent).toContain('$e.run');
  });

  it('desabilita o botão enquanto observa e exibe timeout honesto', async () => {
    let finish!: (r: BridgeResult) => void;
    render(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => buttonByText('Observar ambiente')!.click());
    expect(buttonByText('Observar ambiente')!.disabled).toBe(true);
    await act(async () => finish({ status: 'timeout' }));
    expect(q('[role="status"]')!.textContent).toContain('Sem resposta da ponte');
    expect(q('table')).toBeNull();
  });

  it('sem cliente nativo não oferece operações de componentes', () => {
    render(() => new Promise(() => {}));
    const labels = [...shadow.querySelectorAll('button')].map(b => b.textContent);
    expect(labels).toEqual(['Fechar', 'Observar ambiente']);
    expect(shadow.textContent).toContain('As operações de componentes não estão disponíveis nesta página.');
  });
});
