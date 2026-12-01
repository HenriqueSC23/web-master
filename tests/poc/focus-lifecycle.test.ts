import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPanelController } from '../../apps/extension/src/panel-controller.ts';

// Simulated DOM only; the extension front owns browser/Elementor reproduction.
describe('Q09: restoring focus inside a pre-existing shadow tree', () => {
  let win: Window;
  let restored: Element | null;
  let field: HTMLInputElement;
  beforeEach(() => {
    win = new Window();
    const doc = win.document as unknown as Document;
    const editorHost = doc.createElement('div');
    doc.body.append(editorHost);
    const shadow = editorHost.attachShadow({ mode: 'open' });
    field = doc.createElement('input');
    shadow.append(field);
    const panelHost = doc.createElement('div');
    panelHost.tabIndex = -1;
    doc.body.append(panelHost);
    const controller = createPanelController({
      doc,
      getHost: () => panelHost,
      mount: () => panelHost.focus(),
      unmount: () => panelHost.remove(),
    });
    field.focus();
    // Establish the initial condition outside the expected-failure assertion.
    if (shadow.activeElement !== field) throw new Error('The simulated editor input was not focused');
    controller.open();
    controller.close();
    restored = shadow.activeElement;
    controller.dispose();
  });
  afterEach(async () => { await win?.happyDOM.close(); });

  it.fails('restores the actual focused input rather than only document.activeElement', () => {
    expect(restored).toBe(field);
  });
});
