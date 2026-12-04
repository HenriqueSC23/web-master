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
    if (!['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087'].includes(url.origin) ||
        url.pathname !== '/wp-admin/post.php' || url.hash || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action') ||
        url.searchParams.getAll('post').length !== 1 || url.searchParams.getAll('action').length !== 1 ||
        url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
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
   * Árvore reconstruída pelo sanitizador, transportada como JSON para manter o roundtrip
   * observado no laboratório. A causa da divergência anterior de objetos/null não foi isolada.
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
      stylesBefore: string[];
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
    if (!['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087'].includes(url.origin) ||
        url.pathname !== '/wp-admin/post.php' || url.hash || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action') ||
        url.searchParams.getAll('post').length !== 1 || url.searchParams.getAll('action').length !== 1 ||
        url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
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
      return Array.isArray(models) && models.length <= input.maxIds ? models.map((m: any) => String(m.get('id'))) : null;
    };
    const stylesBefore: string[] = [];
    const allIds = (): string[] | null => {
      const out: string[] = [];
      const stack = [...(doc.container.model.get('elements')?.models ?? [])];
      while (stack.length) {
        const m = stack.pop();
        const id = String(m.get('id'));
        if (id.length > 64) return null;
        out.push(id);
        if (out.length > input.maxIds) return null;
        const styles = m.get('styles') ?? {};
        for (const key in styles) {
          if (!Object.hasOwn(styles, key)) continue;
          if (key.length > 64 || stylesBefore.length >= input.maxIds * 4) return null;
          stylesBefore.push(key);
        }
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
    if (new TextEncoder().encode(input.treeJson).byteLength > 64 * 1024) return { ok: false, code: 'target' };
    // Margem conservadora para metadados/IDs regenerados: recusa documentos/payloads grandes antes da chamada.
    const estimated = JSON.stringify({ before, after: [...before, 'f'.repeat(16)], idsBefore, stylesBefore, returned: ['f'.repeat(16)], insertedJson: input.treeJson });
    if (new TextEncoder().encode(estimated).byteLength * 2 > 80 * 1024) return { ok: false, code: 'target' };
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
    if (after.length === before.length && before.every((id, i) => after[i] === id)) return { ok: false, code: 'no-change' };
    const newId = after[index];
    const insertedModel = newId ? el.getContainer(newId)?.model?.toJSON?.({ remove: ['defaultEditSettings', 'editSettings'] }) : undefined;
    // JSON canônico (o que o save serializa), transportado como texto.
    const insertedJson = insertedModel === undefined ? null : JSON.stringify(insertedModel);
    if (insertedJson !== null && new TextEncoder().encode(insertedJson).byteLength > 64 * 1024) return { ok: false, code: 'exception-after-run' };
    const output = { ok: true as const, documentId: doc.id, index, before, after, idsBefore, stylesBefore, returned, insertedJson };
    if (new TextEncoder().encode(JSON.stringify(output)).byteLength > 80 * 1024) return { ok: false, code: 'exception-after-run' };
    return output;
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
  | { ok: true; documentId: number; sourceId: string; treeJson: string; rest: string | null }
  | { ok: false; code: 'location' | 'capability' | 'document' | 'selection' | 'too-large' | 'unsupported' | 'exception' };

export function captureSelectionInPage(input: CaptureInput): CaptureOutput {
  try {
    const w = window as unknown as Record<string, any>;
    const url = new URL(w.location.href);
    if (!['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087'].includes(url.origin) ||
        url.pathname !== '/wp-admin/post.php' || url.hash || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action') ||
        url.searchParams.getAll('post').length !== 1 || url.searchParams.getAll('action').length !== 1 ||
        url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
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
      const type = m?.get?.('elType') === 'widget' ? m?.get?.('widgetType') : m?.get?.('elType');
      const keysByType: Record<string, string[]> = {
        'e-flexbox': ['classes', 'tag'], 'e-div-block': ['classes', 'tag'],
        'e-heading': ['classes', 'tag', 'title'], 'e-paragraph': ['classes', 'paragraph'], 'e-button': ['classes', 'text', 'link'],
      };
      if (typeof type !== 'string' || !Object.hasOwn(keysByType, type)) return { ok: false, code: 'unsupported' };
      const rawSettings = m.get('settings');
      const settings = typeof rawSettings?.toJSON === 'function' ? rawSettings.toJSON() : rawSettings?.attributes ?? rawSettings ?? {};
      for (const key of Object.keys(settings)) {
        if (key === '_element_id' && settings[key] === '') continue;
        if (!keysByType[type]!.includes(key)) return { ok: false, code: 'unsupported' };
        if (key === 'link') {
          const link = settings[key];
          if (!link || Object.keys(link).length !== 2 || link.$$type !== 'link' || !link.value ||
              Object.keys(link.value).length !== 1 || !Object.hasOwn(link.value, 'isTargetBlank') || link.value.isTargetBlank !== null) return { ok: false, code: 'unsupported' };
        }
      }
      for (const child of m?.get?.('elements')?.models ?? []) stack.push([child, depth + 1]);
    }
    // toJSON padrão remove htmlCache; também remove estado de UI do editor.
    const tree = c.model.toJSON({ remove: ['defaultEditSettings', 'editSettings'] });
    const text = JSON.stringify(tree);
    if (typeof text !== 'string' || text.length > input.maxBytes || new TextEncoder().encode(text).byteLength > input.maxBytes) return { ok: false, code: 'too-large' };
    if (w.location.href !== url.href || el.documents.getCurrent() !== doc) return { ok: false, code: 'document' };
    // URL REST que o próprio `document/elements/copy` usaria como `siteurl`; o worker confere a origem.
    const restRaw = w.elementorCommon?.config?.urls?.rest;
    const rest = typeof restRaw === 'string' && restRaw.length <= 200 ? restRaw : null;
    return { ok: true, documentId: doc.id, sourceId: c.id, treeJson: text, rest };
  } catch {
    return { ok: false, code: 'exception' };
  }
}

export interface PasteInput {
  postId: number;
  target: PageTarget;
  /** Envelope nativo `{type:'elementor', siteurl, elements:[árvore]}` montado pelo worker. */
  envelopeJson: string;
  maxIds: number;
}

export type PasteOutput =
  | (Extract<InsertOutput, { ok: true }> & { pageRest: string })
  | {
      ok: false;
      code: 'location' | 'capability' | 'style-hook' | 'document' | 'target' | 'navigated' | 'no-change' | 'refused' | 'exception-before-run' | 'exception-after-run';
    };

/**
 * Colagem pelo comando nativo de dados `document/elements/paste` com `storageType: 'rawdata'`,
 * o mesmo usado pelo diálogo nativo "Paste from other site" (via `document/ui/paste`). Com
 * `siteurl` diferente da URL REST desta página, o Elementor chama a ação AJAX nativa
 * `import_from_json` com a sessão já existente na página; esta função não toca nonce/cookie.
 * Destino e índice explícitos; o hook Atomic after-paste remapeia estilos locais.
 */
export async function pasteEnvelopeInPage(input: PasteInput): Promise<PasteOutput> {
  let ran = false;
  try {
    const w = window as unknown as Record<string, any>;
    const href = w.location.href;
    const url = new URL(href);
    if (!['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087'].includes(url.origin) ||
        url.pathname !== '/wp-admin/post.php' || url.hash || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action') ||
        url.searchParams.getAll('post').length !== 1 || url.searchParams.getAll('action').length !== 1 ||
        url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
      return { ok: false, code: 'location' };
    }
    const el = w.elementor;
    const $e = w.$e;
    const pageRest = w.elementorCommon?.config?.urls?.rest;
    if (!el || typeof el.documents?.getCurrent !== 'function' || typeof el.getContainer !== 'function' ||
        !$e || typeof $e.run !== 'function' || typeof pageRest !== 'string' || pageRest.length > 200) {
      return { ok: false, code: 'capability' };
    }
    const afterHooks = $e.hooks?.data?.callbacks?.after?.['document/elements/paste'];
    const entries: any[] = [];
    if (afterHooks && typeof afterHooks === 'object') {
      for (const group of Object.values(afterHooks)) if (Array.isArray(group)) entries.push(...group);
    }
    const hookActive = entries.some(h => {
      try {
        if (h?.id !== 'regenerate-local-style-ids--document/elements/paste') return false;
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
      return Array.isArray(models) && models.length <= input.maxIds ? models.map((m: any) => String(m.get('id'))) : null;
    };
    const stylesBefore: string[] = [];
    const allIds = (): string[] | null => {
      const out: string[] = [];
      const stack = [...(doc.container.model.get('elements')?.models ?? [])];
      while (stack.length) {
        const m = stack.pop();
        const id = String(m.get('id'));
        if (id.length > 64) return null;
        out.push(id);
        if (out.length > input.maxIds) return null;
        const styles = m.get('styles') ?? {};
        for (const key in styles) {
          if (!Object.hasOwn(styles, key)) continue;
          if (key.length > 64 || stylesBefore.length >= input.maxIds * 4) return null;
          stylesBefore.push(key);
        }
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
    if (new TextEncoder().encode(input.envelopeJson).byteLength > 64 * 1024 + 1024) return { ok: false, code: 'target' };
    const estimated = JSON.stringify({ before, after: [...before, 'f'.repeat(16)], idsBefore, stylesBefore, returned: ['f'.repeat(16)], insertedJson: input.envelopeJson, pageRest });
    if (new TextEncoder().encode(estimated).byteLength * 2 > 80 * 1024) return { ok: false, code: 'target' };

    ran = true;
    // Sempre o ramo `rebuild: true` com `at` explícito (o do menu nativo do preview). Sem rebuild, a
    // dependência nativa `is-paste-enabled` consulta o armazenamento local de cópias DESTE site,
    // estado oculto alheio ao conteúdo colado. No rebuild, raiz e-flexbox/e-div-block vai direto para o
    // destino no índice dado; raiz widget ganharia um wrapper, então só raízes contêiner passam.
    const rootType = JSON.parse(input.envelopeJson)?.elements?.[0]?.elType;
    if (rootType !== 'e-flexbox' && rootType !== 'e-div-block') return { ok: false, code: 'target' };
    const raw = $e.run('document/elements/paste', {
      container: target,
      storageType: 'rawdata',
      data: input.envelopeJson,
      at: index,
      rebuild: true,
      options: { edit: false },
    });
    const result = await Promise.resolve(raw);

    if (w.location.href !== href || el.documents.getCurrent() !== doc || doc.id !== input.postId) return { ok: false, code: 'navigated' };
    const again = resolve();
    if (again !== target) return { ok: false, code: 'navigated' };
    const after = childIds(target);
    if (!after) return { ok: false, code: 'exception-after-run' };
    const unchanged = after.length === before.length && before.every((id, i) => after[i] === id);
    // `false`: recusa do próprio comando (envelope, AJAX import_from_json). Não liberar incerteza aqui.
    if (result === false && unchanged) return { ok: false, code: 'refused' };
    if (unchanged) return { ok: false, code: 'no-change' };
    const flatResult = (value: any, depth: number): any[] => (Array.isArray(value) && depth < 3 ? value.flatMap(v => flatResult(v, depth + 1)) : [value]);
    const returned = flatResult(result, 0)
      .map((c: any) => (c && typeof c.id === 'string' ? c.id : null))
      .filter((id: string | null): id is string => id !== null)
      .slice(0, 10);
    const newId = after[index];
    const insertedModel = newId ? el.getContainer(newId)?.model?.toJSON?.({ remove: ['defaultEditSettings', 'editSettings'] }) : undefined;
    const insertedJson = insertedModel === undefined ? null : JSON.stringify(insertedModel);
    if (insertedJson !== null && new TextEncoder().encode(insertedJson).byteLength > 64 * 1024) return { ok: false, code: 'exception-after-run' };
    const output = { ok: true as const, documentId: doc.id, index, before, after, idsBefore, stylesBefore, returned, insertedJson, pageRest };
    if (new TextEncoder().encode(JSON.stringify(output)).byteLength > 80 * 1024) return { ok: false, code: 'exception-after-run' };
    return output;
  } catch {
    return { ok: false, code: ran ? 'exception-after-run' : 'exception-before-run' };
  }
}

export interface SnapshotInput {
  postId: number;
  maxIds: number;
  /** IDs da linha de base (conferência). Ausente: só a estrutura atual. */
  knownIds?: string[];
}

export type SnapshotNode = { id: string; parent: string; children: string[] };

export type SnapshotOutput =
  | {
      ok: true;
      documentId: number;
      nodes: SnapshotNode[];
      styles: string[];
      /** JSON do único elemento novo cujo pai é conhecido, quando houver exatamente um. */
      freshJson: string | null;
      /** A única subárvore nova excede 64 KiB (código honesto em vez de "fora do subconjunto"). */
      freshTooLarge: boolean;
    }
  | { ok: false; code: 'location' | 'capability' | 'document' | 'too-large' | 'exception' };

/**
 * SOMENTE LEITURA: estrutura pai → filhos de todo o documento e IDs de estilos locais. Não chama
 * `$e.run`, não seleciona, não altera histórico. Usada antes e depois da colagem nativa feita pelo
 * próprio usuário no diálogo do Elementor; o worker refaz toda a comparação.
 */
export function snapshotDocumentInPage(input: SnapshotInput): SnapshotOutput {
  try {
    const w = window as unknown as Record<string, any>;
    const url = new URL(w.location.href);
    if (!['http://127.0.0.1:8086', 'http://127.0.0.1:8087', 'http://localhost:8086', 'http://localhost:8087'].includes(url.origin) ||
        url.pathname !== '/wp-admin/post.php' || url.hash || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action') ||
        url.searchParams.getAll('post').length !== 1 || url.searchParams.getAll('action').length !== 1 ||
        url.searchParams.get('post') !== String(input.postId) || url.searchParams.get('action') !== 'elementor') {
      return { ok: false, code: 'location' };
    }
    const el = w.elementor;
    if (!el || typeof el.documents?.getCurrent !== 'function' || typeof el.getContainer !== 'function') return { ok: false, code: 'capability' };
    const doc = el.documents.getCurrent();
    if (!doc || doc.id !== input.postId || !doc.container) return { ok: false, code: 'document' };
    const nodes: SnapshotNode[] = [];
    const styles: string[] = [];
    const known = new Set(input.knownIds ?? []);
    const fresh: any[] = [];
    let count = 0;
    const stack: Array<[any, string]> = [[doc.container.model, '']];
    while (stack.length) {
      const [m, parent] = stack.pop()!;
      const id = parent === '' ? 'document' : String(m.get('id'));
      if (id.length > 64) return { ok: false, code: 'too-large' };
      const kids = m.get('elements')?.models ?? [];
      if (!Array.isArray(kids)) return { ok: false, code: 'exception' };
      count += kids.length;
      if (count > input.maxIds) return { ok: false, code: 'too-large' };
      const children = kids.map((k: any) => String(k.get('id')));
      nodes.push({ id, parent, children });
      if (parent !== '') {
        const s = m.get('styles') ?? {};
        for (const key in s) {
          if (!Object.hasOwn(s, key)) continue;
          if (key.length > 64 || styles.length >= input.maxIds * 4) return { ok: false, code: 'too-large' };
          styles.push(key);
        }
        if (input.knownIds && !known.has(id) && (parent === 'document' || known.has(parent))) fresh.push(m);
      }
      for (let i = kids.length - 1; i >= 0; i--) stack.push([kids[i], id]);
    }
    let freshJson: string | null = null;
    let freshTooLarge = false;
    if (fresh.length === 1) {
      freshJson = JSON.stringify(fresh[0].toJSON({ remove: ['defaultEditSettings', 'editSettings'] }));
      if (new TextEncoder().encode(freshJson).byteLength > 64 * 1024) {
        freshJson = null;
        freshTooLarge = true;
      }
    }
    const output = { ok: true as const, documentId: doc.id, nodes, styles, freshJson, freshTooLarge };
    if (new TextEncoder().encode(JSON.stringify(output)).byteLength > 78 * 1024) return { ok: false, code: 'too-large' };
    return output;
  } catch {
    return { ok: false, code: 'exception' };
  }
}
