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
