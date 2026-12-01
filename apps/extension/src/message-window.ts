/** Subconjunto de `Window` usado pela ponte; permite testes sem navegador. */
export interface MessageWindow {
  readonly location: { readonly origin: string };
  postMessage(message: unknown, targetOrigin: string): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

/**
 * Aceita apenas mensagens do próprio frame e da mesma origem. Isso descarta outros frames/abas,
 * mas não distingue a página do script MAIN: ambos compartilham `window`.
 */
export function isSameWindowMessage(win: MessageWindow, event: MessageEvent): boolean {
  const origin = win.location.origin;
  return origin !== 'null' && event.source === (win as unknown) && event.origin === origin;
}
