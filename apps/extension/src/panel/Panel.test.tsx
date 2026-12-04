// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeResult } from '../bridge-client';
import { collectObservation } from '../diagnose';
import { createNativeClient } from '../native/client';
import f01 from '../native/fixtures/f01.json';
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

describe('Panel — copiar/colar entre sites', () => {
  const valid = JSON.stringify({ type: 'elementor', siteurl: 'http://127.0.0.1:8086/index.php?rest_route=/', elements: [f01] });
  const pasteEvent = (text: string | null) => {
    const event = new Event('paste', { bubbles: true, composed: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { types: text === null ? [] : ['text/plain'], getData: (type: string) => (type === 'text/plain' && text !== null ? text : '') },
    });
    return event;
  };
  function renderNative(trustedPaste: boolean, send = vi.fn()) {
    const native = createNativeClient({ postId: 59, send, writeClipboard: vi.fn().mockResolvedValue(undefined), pageOrigin: 'http://127.0.0.1:8087' });
    act(() => {
      root.render(
        <Panel postId={59} onClose={vi.fn()} diagnose={() => new Promise(() => {})} native={native}
          isTrustedGesture={() => true} isTrustedPaste={() => trustedPaste} />,
      );
    });
    return native;
  }
  const input = () => q<HTMLInputElement>('#wm-paste-input')!;

  it('campo rotulado, cópia indisponível sem captura e colar indisponível sem conteúdo/destino', () => {
    renderNative(true);
    const label = q<HTMLLabelElement>('label[for="wm-paste-input"]')!;
    expect(label.textContent).toBe('Campo de colagem (Ctrl+V)');
    expect(input().getAttribute('aria-describedby')).toBe('wm-clipboard-status');
    expect(buttonByText('Copiar captura')!.disabled).toBe(true);
    expect(buttonByText('Colar no destino')!.disabled).toBe(true);
  });

  it('colagem sintética (isTrusted=false) é recusada e não chega à página', () => {
    renderNative(false);
    const pageListener = vi.fn();
    document.addEventListener('paste', pageListener);
    act(() => { input().dispatchEvent(pasteEvent(valid)); });
    document.removeEventListener('paste', pageListener);
    expect(q('#wm-clipboard-status')!.textContent).toContain('gesto real');
    expect(pageListener).not.toHaveBeenCalled();
  });

  it('colagem confiável válida informa origem; inválida explica o recorte; nada vira texto no campo', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, type: 'inspect', target: { kind: 'document', childCount: 0 }, selection: 'none' });
    renderNative(true, send);
    act(() => { input().dispatchEvent(pasteEvent(valid)); });
    expect(q('#wm-clipboard-status')!.textContent).toContain('Conteúdo válido: 4 elementos');
    expect(q('#wm-clipboard-status')!.textContent).toContain('http://127.0.0.1:8086 (outro site)');
    expect(input().value).toBe('');
    expect(buttonByText('Colar no destino')!.disabled).toBe(true);
    await act(async () => buttonByText('Ler destino')!.click());
    expect(buttonByText('Colar no destino')!.disabled).toBe(false);
    act(() => { input().dispatchEvent(pasteEvent('{"type":"elementor","siteurl":"https://evil.example/wp-json/","elements":[{}]}')); });
    expect(q('#wm-clipboard-status')!.textContent).toContain('Recusado: o conteúdo colado não é um elemento Elementor suportado');
    expect(q('#wm-clipboard-status')!.textContent).toContain('siteurl');
    expect(buttonByText('Colar no destino')!.disabled).toBe(true);
    act(() => { input().dispatchEvent(pasteEvent(null)); });
    expect(q('#wm-clipboard-status')!.textContent).toContain('not-text');
  });
});

describe('Panel — conferência estrutural', () => {
  it('não atribui a origem da raiz nem afirma fidelidade; escrita do WebMaster limpa a preparação exibida', async () => {
    const send = vi.fn()
      .mockResolvedValueOnce({ ok: true, type: 'baseline', baseline: { nodes: [{ id: 'document', parent: '', children: [] }], styles: [] }, elementCount: 0 })
      .mockResolvedValueOnce({ ok: true, type: 'verify', rootId: 'abc1234', parent: 'document', index: 0, elementCount: 4, types: ['e-flexbox'], styleCount: 4, digest: '0123456789abcdef', omitted: [] })
      .mockResolvedValueOnce({ ok: true, type: 'baseline', baseline: { nodes: [{ id: 'document', parent: '', children: [] }], styles: [] }, elementCount: 0 })
      .mockResolvedValueOnce({ ok: true, type: 'inspect', target: { kind: 'document', childCount: 0 }, selection: 'none' })
      .mockResolvedValueOnce({ ok: true, type: 'insert', rootId: 'abc1234', index: 0, elementIds: ['abc1234'], styleIds: [], replayed: false });
    const native = createNativeClient({ postId: 59, send });
    act(() => {
      root.render(<Panel postId={59} onClose={vi.fn()} diagnose={() => new Promise(() => {})} native={native} isTrustedGesture={() => true} />);
    });
    await act(async () => buttonByText('Preparar conferência')!.click());
    await act(async () => buttonByText('Conferir colagem')!.click());
    const text = q('#wm-verify-status')!.textContent!;
    expect(text).toContain('Estrutura conferida');
    expect(text).toContain('não identifica qual ação criou');
    expect(text).toContain('compare a impressão 0123456789abcdef');
    expect(text).not.toMatch(/Colagem conferida|Paste from other site/);
    await act(async () => buttonByText('Preparar conferência')!.click());
    expect(buttonByText('Conferir colagem')!.disabled).toBe(false);
    await act(async () => buttonByText('Ler destino')!.click());
    await act(async () => buttonByText('Inserir F01')!.click());
    expect(q('#wm-baseline-status')!.textContent).toBe('');
    expect(buttonByText('Conferir colagem')!.disabled).toBe(true);
  });
});
