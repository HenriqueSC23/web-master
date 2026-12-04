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

/** Somente Shadow DOM aberto; falha fechada em cadeia hostil/cíclica ou muito profunda. */
function deepestActiveElement(start: Element): Element | null {
  const visited = new Set<Element>();
  let active = start;
  try {
    for (let depth = 0; depth < 32; depth++) {
      if (visited.has(active)) return null;
      visited.add(active);
      const child = active.shadowRoot?.activeElement;
      if (!child) return active;
      active = child;
    }
  } catch {
    // A página pode adulterar getters; não impedir abrir/fechar por restauração de foco.
  }
  return null;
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
      previousFocus = active && active !== deps.doc.body && active !== host ? deepestActiveElement(active) : null;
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
