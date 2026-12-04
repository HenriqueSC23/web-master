/**
 * Editor Elementor FALSO para testes de unidade das funções MAIN. Reproduz só as formas usadas
 * (documento, containers com `model.get('elements').models`, seleção, `$e.run('document/elements/import')`
 * com clone + hook de remapeamento). Não certifica o Elementor real; a prova real é a jornada CDP.
 */
type Json = Record<string, any>;

let seq = 0;
const newId = () => (0x1000000 + ++seq).toString(16).slice(-7);

export class FakeModel {
  attrs: Json;
  children: FakeModel[];
  constructor(data: Json) {
    const { elements = [], ...rest } = data;
    this.attrs = rest;
    this.children = elements.map((e: Json) => new FakeModel(e));
  }
  get(key: string): any {
    if (key === 'elements') return { models: this.children };
    return this.attrs[key];
  }
  toJSON(options: { remove?: string[] } = {}): Json {
    const out: Json = { ...JSON.parse(JSON.stringify(this.attrs)), elements: this.children.map(c => c.toJSON(options)) };
    delete out.htmlCache;
    for (const key of options.remove ?? []) delete out[key];
    return out;
  }
}

export interface FakeOptions {
  postId?: number;
  hook?: boolean;
  /** Ajusta o comportamento do import para cenários de falha. */
  importMode?: 'normal' | 'noop' | 'throw' | 'keep-style-ids' | 'navigate' | 'two-roots';
  /** Comportamento de `document/elements/paste`; `ajax-fail` simula recusa do import_from_json. */
  pasteMode?: 'normal' | 'ajax-fail' | 'throw' | 'keep-style-ids' | 'navigate' | 'noop';
  /**
   * Estado oculto do destino: clipboard nativo no localStorage (`elementorCommon.storage`). A
   * dependência nativa `is-paste-enabled` (4.4.2) só é avaliada sem `rebuild` e consulta ESTE estado,
   * não o `data` colado. Padrão: vazio (perfil sem copy nativo anterior).
   */
  nativeClipboard?: boolean;
  /** Hook after-paste ausente. */
  pasteHook?: boolean;
  /** URL REST relatada pela página (`elementorCommon.config.urls.rest`); null = ausente. */
  rest?: string | null;
  href?: string;
}

export function createFakeEditor(options: FakeOptions = {}) {
  const postId = options.postId ?? 58;
  const docModel = new FakeModel({ id: 'document', elType: 'document', elements: [] });
  const containers = new Map<string, any>();
  const containerFor = (model: FakeModel, parent: any): any => {
    const id = String(model.get('id'));
    let c = containers.get(id);
    if (!c) {
      c = { id, model, parent };
      containers.set(id, c);
    }
    c.parent = parent;
    model.children.forEach(child => containerFor(child, c));
    return c;
  };
  const docContainer: any = { id: 'document', model: docModel, parent: null };
  const doc: any = { id: postId, container: docContainer };
  let current: any = doc;
  const selection: any[] = [];

  const regenerate = (model: FakeModel) => {
    const walk = (m: FakeModel) => {
      const styles = m.attrs.styles ?? {};
      const map: Record<string, string> = {};
      const next: Json = {};
      for (const [key, style] of Object.entries<Json>(styles)) {
        const fresh = `e-${m.attrs.id}-${newId()}`;
        map[key] = fresh;
        next[fresh] = { ...style, id: fresh };
      }
      m.attrs.styles = next;
      const classes = m.attrs.settings?.classes;
      if (classes) classes.value = classes.value.map((c: string) => map[c] ?? c);
      m.children.forEach(walk);
    };
    walk(model);
  };

  const cloneTree = (data: Json): Json => ({
    ...JSON.parse(JSON.stringify(data)),
    id: newId(),
    settings: { ...JSON.parse(JSON.stringify(data.settings ?? {})), _element_id: '' },
    interactions: {},
    elements: (data.elements ?? []).map(cloneTree),
  });

  const href = options.href ?? `http://127.0.0.1:8087/wp-admin/post.php?post=${postId}&action=elementor`;
  const rest = options.rest === undefined ? `${new URL(href).origin}/index.php?rest_route=/` : options.rest;
  const ajaxCalls: Json[] = [];
  const win: any = {
    location: { href },
    elementorCommon: rest === null ? undefined : { config: { urls: { rest } } },
    Backbone: { Model: class { constructor(public attrs: Json) {} } },
    elementor: {
      documents: { getCurrent: () => current },
      selection: { getElements: () => selection },
      getContainer: (id: string) => (id === 'document' ? docContainer : containers.get(id) ?? null),
    },
    $e: {
      hooks: {
        data: {
          callbacks: {
            after: {
              'document/elements/import': options.hook === false ? { all: [] } : { all: [{ id: 'regenerate-local-style-ids--document/elements/import', isActive: true }] },
              'document/elements/paste': options.pasteHook === false ? { all: [] } : { all: [{ id: 'regenerate-local-style-ids--document/elements/paste', isActive: true }] },
            },
          },
        },
      },
      calls: [] as Json[],
      run(command: string, args: Json) {
        this.calls.push({ command, args });
        if (command === 'document/elements/paste') return paste(args);
        if (command !== 'document/elements/import') throw new Error('unexpected command');
        const mode = options.importMode ?? 'normal';
        if (mode === 'throw') throw new Error('boom');
        if (mode === 'noop') return [];
        const created: any[] = [];
        for (const data of args.data.content) {
          const model = new FakeModel(cloneTree(data));
          if (mode !== 'keep-style-ids') regenerate(model);
          const target = args.container;
          target.model.children.splice(args.options.at, 0, model);
          created.push(containerFor(model, target));
          if (mode === 'two-roots') target.model.children.push(new FakeModel({ id: newId(), elType: 'e-flexbox', settings: {}, styles: {} }));
        }
        if (mode === 'navigate') {
          current = { id: postId + 1, container: { id: 'document', model: new FakeModel({ id: 'document', elements: [] }) } };
        }
        return created;
      },
    },
  };

  /** Forma de `paste.js` 4.4.2: rawdata → envelope; siteurl diferente → AJAX; create clone em `at`. */
  async function paste(args: Json): Promise<any> {
    const mode = options.pasteMode ?? 'normal';
    // Dependência (HookBreak → run devolve false) antes do apply, só quando !rebuild.
    if (args.rebuild !== true && options.nativeClipboard !== true) return false;
    if (mode === 'throw') throw new Error('boom');
    let data: Json;
    try {
      data = JSON.parse(args.data) || {};
    } catch {
      data = {};
    }
    if (!data?.elements?.length || data.type !== 'elementor') return false;
    let elements = data.elements;
    if (data.siteurl !== rest) {
      ajaxCalls.push({ action: 'import_from_json', count: elements.length });
      if (mode === 'ajax-fail') return false;
      elements = JSON.parse(JSON.stringify(elements));
    }
    if (mode === 'noop') return [];
    const target = args.container;
    let at = args.at ?? target.model.children.length;
    const result: any[] = [];
    for (const element of elements) {
      const model = new FakeModel(cloneTree(element));
      if (mode !== 'keep-style-ids') regenerate(model);
      if (args.rebuild === true && element.elType === 'widget') {
        // Ramo rebuild 4.4.2: widget Atomic ganha um wrapper e-div-block (useHistory:false).
        const wrapper = new FakeModel({ id: newId(), elType: 'e-div-block', settings: {}, styles: {} });
        wrapper.children.push(model);
        target.model.children.splice(at++, 0, wrapper);
        containerFor(wrapper, target);
        result.push([containers.get(String(model.get('id')))]);
        continue;
      }
      target.model.children.splice(at++, 0, model);
      result.push([containerFor(model, target)]);
    }
    if (mode === 'navigate') current = { id: postId + 1, container: { id: 'document', model: new FakeModel({ id: 'document', elements: [] }) } };
    return result.length === 1 ? result[0] : result;
  }

  return {
    win,
    doc,
    ajaxCalls,
    select(id: string | null) {
      selection.length = 0;
      if (id) selection.push(id === 'document' ? docContainer : containers.get(id));
    },
    add(data: Json, parentId = 'document') {
      const parent = parentId === 'document' ? docContainer : containers.get(parentId);
      const model = new FakeModel(data);
      parent.model.children.push(model);
      return containerFor(model, parent);
    },
    rootIds: () => docModel.children.map(m => String(m.get('id'))),
    switchDocument() {
      current = { id: postId + 1, container: { id: 'document', model: new FakeModel({ id: 'document', elements: [] }) } };
    },
  };
}

/** Executa a função como o Chrome faria: a partir do texto, sem acesso ao escopo do módulo. */
export function asSerialized<F extends (...args: any[]) => any>(fn: F): F {
  // eslint-disable-next-line no-new-func
  return new Function(`return (${fn.toString()});`)() as F;
}
