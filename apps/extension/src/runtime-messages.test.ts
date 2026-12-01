import { describe, expect, it, vi } from 'vitest';
import { TOGGLE_PANEL_MESSAGE } from './protocol';
import { handleRuntimeMessage } from './runtime-messages';

const EXT = 'abcdefghijklmnopabcdefghijklmnop';

describe('handleRuntimeMessage', () => {
  it('alterna o painel para mensagem válida do service worker', () => {
    const toggle = vi.fn(() => true);
    expect(handleRuntimeMessage(TOGGLE_PANEL_MESSAGE, { id: EXT }, { extensionId: EXT, toggle }))
      .toEqual({ ok: true, open: true });
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['outra extensão', TOGGLE_PANEL_MESSAGE, { id: 'other' }],
    ['outro content script (tem tab)', TOGGLE_PANEL_MESSAGE, { id: EXT, tab: { id: 1 } }],
    ['sem remetente', TOGGLE_PANEL_MESSAGE, {}],
    ['campo extra', { ...TOGGLE_PANEL_MESSAGE, code: 'x' }],
    ['tipo desconhecido', { ...TOGGLE_PANEL_MESSAGE, type: 'insert' }],
    ['nulo', null],
  ])('recusa %s sem efeito', (_label, message, sender = { id: EXT }) => {
    const toggle = vi.fn(() => true);
    expect(handleRuntimeMessage(message, sender, { extensionId: EXT, toggle })).toEqual({ ok: false, reason: 'rejected' });
    expect(toggle).not.toHaveBeenCalled();
  });
});
