/** Constantes sem dependências, importáveis pelo service worker sem empacotar Zod. */
export const RUNTIME_CHANNEL = 'webmaster.poc.runtime';
export const PROTOCOL_VERSION = 1;

export const TOGGLE_PANEL_MESSAGE = {
  channel: RUNTIME_CHANNEL,
  v: PROTOCOL_VERSION,
  type: 'toggle-panel',
} as const;
