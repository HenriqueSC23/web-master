export interface PanelControllerDeps {
  /** Documento da página, usado só para lembrar/restaurar o foco anterior. */
  doc: Document;
  /** Elemento que hospeda o Shadow DOM; foco dentro dele não é "foco anterior". */
  getHost: () => Element | null;
  mount: () => void;
  unmount: () => void;
}

export interface PanelController {
  isOpen(): boolean;
  open(): void;
  close(): void;
  toggle(): boolean;
  dispose(): void;
}

/**
 * Ciclo de vida do painel: instância única, abrir/fechar idempotentes, restauração de foco
 * e cleanup definitivo. Foco inicial dentro do painel é responsabilidade do componente.
 */
export function createPanelController(deps: PanelControllerDeps): PanelController {
  let open = false;
  let disposed = false;
  let previousFocus: Element | null = null;

  const restoreFocus = () => {
    const target = previousFocus;
    previousFocus = null;
    if (!target || !target.isConnected) return;
    const focusable = target as Element & { focus?: (options?: FocusOptions) => void };
    try {
      focusable.focus?.({ preventScroll: true });
    } catch {
      // Elemento pode ter deixado de ser focável; não interferir no editor.
    }
  };

  const controller: PanelController = {
    isOpen: () => open,
    open() {
      if (disposed || open) return;
      const active = deps.doc.activeElement;
      const host = deps.getHost();
      previousFocus = active && active !== deps.doc.body && active !== host ? active : null;
      deps.mount();
      open = true;
    },
    close() {
      if (!open) return;
      open = false;
      deps.unmount();
      restoreFocus();
    },
    toggle() {
      if (open) controller.close();
      else controller.open();
      return open;
    },
    dispose() {
      if (disposed) return;
      controller.close();
      disposed = true;
      previousFocus = null;
    },
  };
  return controller;
}
