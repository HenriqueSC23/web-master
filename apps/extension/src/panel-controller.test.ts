// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPanelController } from './panel-controller';

// Ciclo de vida verificado em DOM simulado; não certifica comportamento dentro do editor Elementor.
function setup() {
  document.body.innerHTML = '<input id="editor-field"><div id="host" tabindex="-1"></div>';
  const field = document.getElementById('editor-field') as HTMLInputElement;
  const host = document.getElementById('host')!;
  const mount = vi.fn(() => host.focus());
  const unmount = vi.fn();
  const controller = createPanelController({ doc: document, getHost: () => host, mount, unmount });
  return { field, host, mount, unmount, controller };
}

describe('createPanelController', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('abre uma única instância e restaura o foco anterior ao fechar', () => {
    const { field, mount, unmount, controller } = setup();
    field.focus();
    controller.open();
    controller.open();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(controller.isOpen()).toBe(true);

    controller.close();
    controller.close();
    expect(unmount).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(field);
  });

  it('toggle alterna e informa o estado', () => {
    const { controller } = setup();
    expect(controller.toggle()).toBe(true);
    expect(controller.toggle()).toBe(false);
  });

  it('não falha nem move foco se o elemento anterior saiu do DOM', () => {
    const { field, controller } = setup();
    field.focus();
    controller.open();
    field.remove();
    expect(() => controller.close()).not.toThrow();
  });

  it('não registra o próprio host como foco anterior', () => {
    const { host, controller } = setup();
    host.focus();
    controller.open();
    const blurSpy = vi.spyOn(host, 'focus');
    controller.close();
    expect(blurSpy).not.toHaveBeenCalled();
  });

  it('restaura o controle real dentro de Shadow DOM aberto aninhado', () => {
    const { controller } = setup();
    const outer = document.createElement('div');
    document.body.append(outer);
    const inner = document.createElement('div');
    outer.attachShadow({ mode: 'open' }).append(inner);
    const field = document.createElement('input');
    inner.attachShadow({ mode: 'open' }).append(field);
    field.focus();
    expect(document.activeElement).toBe(outer);
    controller.open();
    controller.close();
    expect(inner.shadowRoot!.activeElement).toBe(field);
  });

  it('não restaura controle desconectado mesmo que seu host continue na página', () => {
    const { controller } = setup();
    const outer = document.createElement('div');
    document.body.append(outer);
    const field = document.createElement('input');
    outer.attachShadow({ mode: 'open' }).append(field);
    field.focus();
    controller.open();
    field.remove();
    const focusSpy = vi.spyOn(field, 'focus');
    controller.close();
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('ignora foco dentro da própria UI em Shadow DOM', () => {
    const { controller, host } = setup();
    const button = document.createElement('button');
    host.attachShadow({ mode: 'open' }).append(button);
    button.focus();
    controller.open();
    const focusSpy = vi.spyOn(button, 'focus');
    controller.close();
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('recusa ciclo em activeElement adulterado sem travar o painel', () => {
    const { controller } = setup();
    const outer = document.createElement('div');
    document.body.append(outer);
    const shadow = outer.attachShadow({ mode: 'open' });
    const field = document.createElement('input');
    shadow.append(field);
    field.focus();
    const getter = vi.spyOn(shadow, 'activeElement', 'get').mockReturnValue(outer);
    try {
      controller.open();
      const focusSpy = vi.spyOn(outer, 'focus');
      controller.close();
      expect(focusSpy).not.toHaveBeenCalled();
      expect(getter).toHaveBeenCalledTimes(1);
    } finally { getter.mockRestore(); }
  });

  it('limita a profundidade e não tenta restaurar uma cadeia excessiva', () => {
    const { controller } = setup();
    let parent: HTMLElement | ShadowRoot = document.body;
    for (let i = 0; i < 33; i++) {
      const host = document.createElement('div');
      parent.append(host);
      parent = host.attachShadow({ mode: 'open' });
    }
    const field = document.createElement('input');
    parent.append(field);
    field.focus();
    controller.open();
    const focusSpy = vi.spyOn(field, 'focus');
    controller.close();
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('ignora getter de foco que lança erro', () => {
    const { controller, field } = setup();
    field.focus();
    const getter = vi.spyOn(field, 'shadowRoot', 'get').mockImplementation(() => { throw new Error('hostile'); });
    try {
      expect(() => controller.open()).not.toThrow();
      const focusSpy = vi.spyOn(field, 'focus');
      controller.close();
      expect(focusSpy).not.toHaveBeenCalled();
    } finally { getter.mockRestore(); }
  });

  it('dispose fecha, é idempotente e impede reabrir', () => {
    const { mount, unmount, controller } = setup();
    controller.open();
    controller.dispose();
    controller.dispose();
    expect(unmount).toHaveBeenCalledTimes(1);
    controller.open();
    expect(controller.toggle()).toBe(false);
    expect(mount).toHaveBeenCalledTimes(1);
  });
});
