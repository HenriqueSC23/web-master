/**
 * Funções executadas UMA VEZ no mundo MAIN por `chrome.scripting.executeScript({ func, args })`.
 *
 * Regras (verificadas por teste de autocontenção):
 * - Autocontidas: o Chrome serializa só o corpo da função; nada de imports, closures ou helpers de
 *   módulo. Helpers ficam declarados dentro de cada função.
 * - Não instalam listener nem deixam estado na página; cada chamada é um comando fechado.
 * - Não aceitam código, URL, nome de comando ou caminho vindos de fora: o comando nativo usado é
 *   fixo no corpo. Os argumentos são dados já validados pelo service worker.
 * - Toda resposta é observação da página (o realm da página pode forjá-la). O service worker
 *   revalida tudo; a página já tem os mesmos privilégios no editor, mas não ganha os da extensão.
 *
 * Acoplamento: Elementor 4.4.2 (APIs internas `elementor.documents`, `elementor.selection`,
 * `elementor.getContainer`, `$e.run('document/elements/import')`, hooks `$e.hooks.data`).
 */

export type PageTarget = { kind: 'document' } | { kind: 'container'; id: string };

export interface InspectInput {
  postId: number;
}

export type InspectOutput =
  | {
      ok: true;
      documentId: number;
      target: { kind: 'document'; childCount: number } | { kind: 'container'; id: string; elType: string; childCount: number };
      selection: 'none' | 'container' | 'unsupported' | 'multiple';
    }
  | { ok: false; code: 'location' | 'capability' | 'document' | 'exception' };

export function inspectTargetInPage(input: InspectInput): InspectOutput {
  try {
    const w = window as unknown as Record<string, any>;
    const url = new URL(w.location.href);
    if (url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
      return { ok: false, code: 'location' };
    }
    const el = w.elementor;
    if (!el || typeof el.documents?.getCurrent !== 'function' || typeof el.selection?.getElements !== 'function') {
      return { ok: false, code: 'capability' };
    }
    const doc = el.documents.getCurrent();
    if (!doc || doc.id !== input.postId || !doc.container) return { ok: false, code: 'document' };
    const childCount = (c: any): number => {
      const models = c?.model?.get?.('elements')?.models;
      return Array.isArray(models) ? models.length : -1;
    };
    const belongs = (c: any): boolean => {
      let cur = c;
      for (let i = 0; i < 64 && cur; i++) {
        if (cur === doc.container) return true;
        cur = cur.parent;
      }
      return false;
    };
    const selected = el.selection.getElements();
    const list = Array.isArray(selected) ? selected : [];
    if (list.length === 1) {
      const c = list[0];
      const elType = c?.model?.get?.('elType');
      if ((elType === 'e-flexbox' || elType === 'e-div-block') && belongs(c) && typeof c.id === 'string') {
        return { ok: true, documentId: doc.id, target: { kind: 'container', id: c.id, elType, childCount: childCount(c) }, selection: 'container' };
      }
    }
    const selection = list.length === 0 ? 'none' : list.length === 1 ? 'unsupported' : 'multiple';
    return { ok: true, documentId: doc.id, target: { kind: 'document', childCount: childCount(doc.container) }, selection };
  } catch {
    return { ok: false, code: 'exception' };
  }
}

export interface InsertInput {
  postId: number;
  target: PageTarget;
  /**
   * Árvore já reconstruída pelo sanitizador no service worker, como texto JSON: a conversão de
   * argumentos/resultados do `executeScript` não preserva `null` dentro de objetos.
   */
  treeJson: string;
  maxIds: number;
}

export type InsertOutput =
  | {
      ok: true;
      documentId: number;
      index: number;
      before: string[];
      after: string[];
      idsBefore: string[];
      returned: string[];
      /** JSON canônico do elemento inserido (o que o save serializa), ou null. */
      insertedJson: string | null;
    }
  | {
      ok: false;
      code: 'location' | 'capability' | 'style-hook' | 'document' | 'target' | 'navigated' | 'no-change' | 'exception-before-run' | 'exception-after-run';
    };

export async function insertTreeInPage(input: InsertInput): Promise<InsertOutput> {
  let ran = false;
  try {
    const w = window as unknown as Record<string, any>;
    const href = w.location.href;
    const url = new URL(href);
    if (url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
      return { ok: false, code: 'location' };
    }
    const el = w.elementor;
    const $e = w.$e;
    const Backbone = w.Backbone;
    if (!el || typeof el.documents?.getCurrent !== 'function' || typeof el.getContainer !== 'function' ||
        !$e || typeof $e.run !== 'function' || !Backbone || typeof Backbone.Model !== 'function') {
      return { ok: false, code: 'capability' };
    }
    // O remapeamento de estilos locais depende do hook Atomic after-import; sem ele, recusar.
    // 4.4.2: callbacks.after[comando] agrupa entradas por componente ('all' etc.): {id, isActive}.
    const afterHooks = $e.hooks?.data?.callbacks?.after?.['document/elements/import'];
    const entries: any[] = [];
    if (afterHooks && typeof afterHooks === 'object') {
      for (const group of Object.values(afterHooks)) if (Array.isArray(group)) entries.push(...group);
    }
    const hookActive = entries.some(h => {
      try {
        if (h?.id !== 'regenerate-local-style-ids--document/elements/import') return false;
        return typeof h.isActive === 'function' ? h.isActive() === true : h.isActive !== false;
      } catch {
        return false;
      }
    });
    if (!hookActive) return { ok: false, code: 'style-hook' };

    const doc = el.documents.getCurrent();
    if (!doc || doc.id !== input.postId || !doc.container) return { ok: false, code: 'document' };
    const belongs = (c: any): boolean => {
      let cur = c;
      for (let i = 0; i < 64 && cur; i++) {
        if (cur === doc.container) return true;
        cur = cur.parent;
      }
      return false;
    };
    const resolve = (): any => {
      if (input.target.kind === 'document') return doc.container;
      const c = el.getContainer(input.target.id);
      const elType = c?.model?.get?.('elType');
      if (!c || !belongs(c) || (elType !== 'e-flexbox' && elType !== 'e-div-block')) return null;
      return c;
    };
    const childIds = (c: any): string[] | null => {
      const models = c?.model?.get?.('elements')?.models;
      return Array.isArray(models) ? models.map((m: any) => String(m.get('id'))) : null;
    };
    const allIds = (): string[] | null => {
      const out: string[] = [];
      const stack = [...(doc.container.model.get('elements')?.models ?? [])];
      while (stack.length) {
        const m = stack.pop();
        out.push(String(m.get('id')));
        if (out.length > input.maxIds) return null;
        stack.push(...(m.get('elements')?.models ?? []));
      }
      return out;
    };

    const target = resolve();
    if (!target) return { ok: false, code: 'target' };
    const before = childIds(target);
    const idsBefore = allIds();
    if (!before || !idsBefore) return { ok: false, code: 'target' };
    const index = before.length;
    const tree = JSON.parse(input.treeJson);

    ran = true;
    const raw = $e.run('document/elements/import', {
      container: target,
      model: new Backbone.Model({ title: 'WebMaster' }),
      data: { content: [tree] },
      options: { at: index, clone: true, edit: false },
    });
    const result = await Promise.resolve(raw);

    // Revalidar documento, URL e destino depois do await.
    if (w.location.href !== href || el.documents.getCurrent() !== doc || doc.id !== input.postId) return { ok: false, code: 'navigated' };
    const again = resolve();
    if (again !== target) return { ok: false, code: 'navigated' };
    const after = childIds(target);
    if (!after) return { ok: false, code: 'exception-after-run' };
    const returned = (Array.isArray(result) ? result : [result])
      .map((c: any) => (c && typeof c.id === 'string' ? c.id : null))
      .filter((id: string | null): id is string => id !== null);
    if (after.length === before.length) return { ok: false, code: 'no-change' };
    const newId = after[index];
    const insertedModel = newId ? el.getContainer(newId)?.model?.toJSON?.({ remove: ['defaultEditSettings', 'editSettings'] }) : undefined;
    // JSON canônico (o que o save serializa), transportado como texto.
    const insertedJson = insertedModel === undefined ? null : JSON.stringify(insertedModel);
    return { ok: true, documentId: doc.id, index, before, after, idsBefore, returned, insertedJson };
  } catch {
    return { ok: false, code: ran ? 'exception-after-run' : 'exception-before-run' };
  }
}

export interface CaptureInput {
  postId: number;
  maxElements: number;
  maxDepth: number;
  maxBytes: number;
}

export type CaptureOutput =
  | { ok: true; documentId: number; sourceId: string; treeJson: string }
  | { ok: false; code: 'location' | 'capability' | 'document' | 'selection' | 'too-large' | 'exception' };

export function captureSelectionInPage(input: CaptureInput): CaptureOutput {
  try {
    const w = window as unknown as Record<string, any>;
    const url = new URL(w.location.href);
    if (url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
      return { ok: false, code: 'location' };
    }
    const el = w.elementor;
    if (!el || typeof el.documents?.getCurrent !== 'function' || typeof el.selection?.getElements !== 'function') {
      return { ok: false, code: 'capability' };
    }
    const doc = el.documents.getCurrent();
    if (!doc || doc.id !== input.postId || !doc.container) return { ok: false, code: 'document' };
    const selected = el.selection.getElements();
    if (!Array.isArray(selected) || selected.length !== 1) return { ok: false, code: 'selection' };
    const c = selected[0];
    let cur = c;
    let inside = false;
    for (let i = 0; i < 64 && cur; i++) {
      if (cur === doc.container) { inside = true; break; }
      cur = cur.parent;
    }
    if (!inside || c === doc.container || typeof c.id !== 'string') return { ok: false, code: 'selection' };
    // Limites ANTES de serializar: contar elementos/profundidade pelo modelo.
    let count = 0;
    const stack: Array<[any, number]> = [[c.model, 1]];
    while (stack.length) {
      const [m, depth] = stack.pop()!;
      count += 1;
      if (count > input.maxElements || depth > input.maxDepth) return { ok: false, code: 'too-large' };
      for (const child of m?.get?.('elements')?.models ?? []) stack.push([child, depth + 1]);
    }
    // toJSON padrão remove htmlCache; também remove estado de UI do editor.
    const tree = c.model.toJSON({ remove: ['defaultEditSettings', 'editSettings'] });
    const text = JSON.stringify(tree);
    if (typeof text !== 'string' || text.length > input.maxBytes) return { ok: false, code: 'too-large' };
    return { ok: true, documentId: doc.id, sourceId: c.id, treeJson: text };
  } catch {
    return { ok: false, code: 'exception' };
  }
}
