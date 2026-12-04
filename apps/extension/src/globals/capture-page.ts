/** MAIN-world, GET-only lab probe. Its JSON output remains untrusted until worker validation. */
export interface CaptureGlobalsInput { postId: number }

export type CaptureGlobalsCode =
  | 'input' | 'location' | 'frame' | 'capability' | 'document' | 'dirty' | 'selection'
  | 'unsupported' | 'too-large' | 'class-reference' | 'variable-reference'
  | 'readback' | 'timeout' | 'navigated' | 'exception';

export type CaptureGlobalsOutput =
  | { ok: true; documentId: number; sourceId: string; bundleJson: string; sourceWatermark: number | null }
  | { ok: false; code: CaptureGlobalsCode };

/**
 * Pass this function itself to scripting.executeScript, MAIN, frameIds:[0]. No module closures.
 * This does not call an Elementor write command or certify the page's identity/provider.
 */
export async function captureGlobalSelectionInPage(input: CaptureGlobalsInput): Promise<CaptureGlobalsOutput> {
  const codes = new Set([
    'input', 'location', 'frame', 'capability', 'document', 'dirty', 'selection', 'unsupported',
    'too-large', 'class-reference', 'variable-reference', 'readback', 'timeout', 'navigated', 'exception',
  ]);
  try {
    const w = window as unknown as Record<string, any>;
    const record = (value: any): value is Record<string, any> => value !== null && typeof value === 'object'
      && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
    if (!record(input) || Reflect.ownKeys(input).length !== 1
      || !Object.getOwnPropertyDescriptor(input, 'postId')?.enumerable
      || !Object.hasOwn(Object.getOwnPropertyDescriptor(input, 'postId')!, 'value')
      || !Number.isSafeInteger(input.postId)) throw 'input';
    const originalHref = w.location.href;
    const url = new URL(originalHref);
    const allowed = url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
      && ((url.port === '8086' && input.postId === 66)
        || (url.port === '8087' && (input.postId === 134 || input.postId === 135)));
    if (!allowed || url.username || url.password || url.hash || url.pathname !== '/wp-admin/post.php'
      || [...url.searchParams.keys()].some(key => key !== 'post' && key !== 'action')
      || url.searchParams.getAll('post').length !== 1 || url.searchParams.get('post') !== String(input.postId)
      || url.searchParams.getAll('action').length !== 1 || url.searchParams.get('action') !== 'elementor') throw 'location';
    if (w.top !== w) throw 'frame';
    const el = w.elementor;
    if (typeof el?.documents?.getCurrent !== 'function' || typeof el?.selection?.getElements !== 'function'
      || typeof w.wp?.apiFetch !== 'function' || typeof AbortController !== 'function') throw 'capability';
    const doc = el.documents.getCurrent();
    if (!doc || doc.id !== input.postId || !doc.container) throw 'document';
    if (!doc.editor || typeof doc.editor.isChanged !== 'boolean') throw 'capability';
    if (doc.editor.isChanged) throw 'dirty';
    const selected = el.selection.getElements();
    if (!Array.isArray(selected) || selected.length !== 1) throw 'selection';
    const container = selected[0];
    if (!container || container === doc.container || typeof container.id !== 'string' || !/^[a-z0-9]{1,16}$/.test(container.id)
      || typeof container.model?.get !== 'function' || typeof container.model?.toJSON !== 'function') throw 'selection';
    const belongs = (): boolean => {
      const seen = new Set<any>();
      let parent = container;
      for (let i = 0; parent && i < 64; i++) {
        if (parent === doc.container) return true;
        if (seen.has(parent)) return false;
        seen.add(parent);
        parent = parent.parent;
      }
      return false;
    };
    if (!belongs()) throw 'selection';
    const model = container.model;
    if (model.get('elType') !== 'e-flexbox' && model.get('elType') !== 'e-div-block') throw 'selection';
    const supported = new Set(['e-flexbox', 'e-div-block', 'e-heading', 'e-paragraph', 'e-button']);
    const seenModels = new Set<any>();
    const walkModel = (m: any, depth: number): void => {
      if (depth > 6 || seenModels.size >= 40) throw 'too-large';
      if (!m || seenModels.has(m) || typeof m.get !== 'function') throw 'unsupported';
      seenModels.add(m);
      const type = m.get('elType') === 'widget' ? m.get('widgetType') : m.get('elType');
      if (!supported.has(type)) throw 'unsupported';
      const children = m.get('elements')?.models;
      if (!Array.isArray(children)) throw 'unsupported';
      for (const child of children) walkModel(child, depth + 1);
    };
    walkModel(model, 1);

    // Validate before stringify: no accessors, custom toJSON, sparse arrays, cycles or unbounded graphs.
    // Shared plain subobjects are counted on every occurrence, as they will be on the JSON wire.
    const boundedJson = (value: any, bytes: number, values: number, maxDepth: number): string => {
      let count = 0;
      let characters = 0;
      const ancestors = new Set<any>();
      const visit = (v: any, depth: number): void => {
        if (++count > values || depth > maxDepth) throw 'too-large';
        if (v === null || typeof v === 'boolean') return;
        if (typeof v === 'number') { if (!Number.isFinite(v)) throw 'unsupported'; return; }
        if (typeof v === 'string') { characters += v.length; if (characters > bytes) throw 'too-large'; return; }
        if (typeof v !== 'object' || ancestors.has(v) || (!Array.isArray(v) && !record(v))) throw 'unsupported';
        // Containers count depth like the worker's assertBoundedJsonValue: the root object is depth 1.
        if (depth + 1 > maxDepth) throw 'too-large';
        if (Array.isArray(v) && Object.getPrototypeOf(v) !== Array.prototype) throw 'unsupported';
        const keys = Reflect.ownKeys(v);
        if (keys.length > values || (Array.isArray(v) && v.length > values)) throw 'too-large';
        if (Array.isArray(v) && keys.length !== v.length + 1) throw 'unsupported';
        ancestors.add(v);
        for (const key of keys) {
          if (Array.isArray(v) && key === 'length') continue;
          if (typeof key !== 'string' || key === '__proto__' || key === 'prototype' || key === 'constructor') throw 'unsupported';
          if (Array.isArray(v) && !/^(0|[1-9][0-9]*)$/.test(key)) throw 'unsupported';
          const descriptor = Object.getOwnPropertyDescriptor(v, key)!;
          if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw 'unsupported';
          characters += key.length;
          if (characters > bytes) throw 'too-large';
          visit(descriptor.value, depth + 1);
        }
        ancestors.delete(v);
      };
      visit(value, 0);
      const text = JSON.stringify(value);
      if (typeof text !== 'string' || text.length > bytes || new TextEncoder().encode(text).length > bytes) throw 'too-large';
      return text;
    };
    const tree = model.toJSON({ remove: ['defaultEditSettings', 'editSettings', 'htmlCache'] });
    const treeJson = boundedJson(tree, 64 * 1024, 4_000, 40);
    const globalIds = new Set<string>();
    const variableIds = new Set<string>();
    const collectVariables = (value: any, used = true): void => {
      if (!value || typeof value !== 'object') return;
      if (typeof value.$$type === 'string') {
        if (value.$$type.startsWith('global-')) {
          if (value.$$type !== 'global-color-variable' || typeof value.value !== 'string'
            || !/^e-gv-[0-9a-f]{7}$/.test(value.value)) throw 'variable-reference';
          if (used) {
            variableIds.add(value.value);
            if (variableIds.size > 10) throw 'too-large';
          }
        }
        if (/(?:image|media|font-family|url)/i.test(value.$$type)) throw 'unsupported';
      }
      if (Object.hasOwn(value, 'custom_css') && value.custom_css !== null) throw 'unsupported';
      if (Object.hasOwn(value, 'font-family')) throw 'unsupported';
      for (const child of Object.values(value)) collectVariables(child, used);
    };
    // Bundle refuses every global-* $$type in local styles (used or not); settings are local too.
    // Neither flatten nor collect them here: refuse early, before any request.
    const hasGlobalRef = (value: any): boolean => !!value && typeof value === 'object'
      && ((typeof value.$$type === 'string' && value.$$type.startsWith('global-')) || Object.values(value).some(hasGlobalRef));
    const treeIds = new Set<string>();
    const walkTree = (node: any, depth: number): void => {
      if (depth > 6 || treeIds.size >= 40) throw 'too-large';
      if (!record(node) || typeof node.id !== 'string' || !/^[a-z0-9]{1,16}$/.test(node.id)
        || !record(node.settings) || !Array.isArray(node.elements)) throw 'unsupported';
      if (treeIds.has(node.id)) throw 'unsupported';
      treeIds.add(node.id);
      const type = node.elType === 'widget' ? node.widgetType : node.elType;
      if (!supported.has(type)) throw 'unsupported';
      const settingsKeys: Record<string, string[]> = {
        'e-flexbox': ['classes', 'tag'], 'e-div-block': ['classes', 'tag'],
        'e-heading': ['classes', 'tag', 'title'], 'e-paragraph': ['classes', 'paragraph'],
        'e-button': ['classes', 'text', 'link'],
      };
      for (const [key, value] of Object.entries<any>(node.settings)) {
        if (key === '_element_id' && value === '') continue;
        if (!settingsKeys[type]?.includes(key)) throw 'unsupported';
        if (key === 'link' && !(record(value) && value.$$type === 'link' && record(value.value)
          && Object.keys(value.value).length === 1 && value.value.isTargetBlank === null)) throw 'unsupported';
      }
      if (hasGlobalRef(node.styles) || hasGlobalRef(node.settings)) throw 'unsupported';
      const classes = node.settings.classes;
      if (classes !== undefined) {
        if (!record(classes) || classes.$$type !== 'classes' || !Array.isArray(classes.value)) throw 'class-reference';
        // Same per-element cap as the bundle: four class references, local + global together.
        if (classes.value.length > 4) throw 'too-large';
        if (new Set(classes.value).size !== classes.value.length) throw 'class-reference';
        for (const id of classes.value) {
          if (typeof id !== 'string' || id.length > 80) throw 'class-reference';
          if (id.startsWith('g-')) {
            if (!/^g-[0-9a-f]{7}$/.test(id)) throw 'class-reference';
            globalIds.add(id);
            if (globalIds.size > 10) throw 'too-large';
          } else if (!/^e-[a-z0-9-]{1,77}$/.test(id)) throw 'class-reference';
        }
      }
      node.elements.forEach((child: any) => walkTree(child, depth + 1));
    };
    walkTree(tree, 1);
    if (tree.id !== container.id) throw 'selection';
    // Validate the whole returned tree (media/font/custom CSS); it carries no variable to fetch.
    collectVariables(tree, false);

    const deadline = Date.now() + 8_000;
    const assertContext = (): void => {
      const currentSelection = el.selection.getElements();
      if (w.location.href !== originalHref || el.documents.getCurrent() !== doc || !belongs()
        || doc.editor.isChanged || !Array.isArray(currentSelection) || currentSelection.length !== 1
        || currentSelection[0] !== container || container.model !== model
        || boundedJson(model.toJSON({ remove: ['defaultEditSettings', 'editSettings', 'htmlCache'] }), 64 * 1024, 4_000, 40) !== treeJson) throw 'navigated';
    };
    const readGlobals = async (kind: 'classes' | 'variables'): Promise<any> => {
      assertContext();
      // Only these two fixed GETs exist; neither a path nor a command comes from the caller.
      const path = kind === 'classes'
        ? `/elementor/v1/global-classes/styles?ids=${[...globalIds].join(',')}&context=preview`
        : '/elementor/v1/variables/list';
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let response: any;
      try {
        const pending = Promise.resolve(w.wp.apiFetch({ path, method: 'GET', signal: controller.signal }));
        response = await Promise.race([pending, new Promise((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject('timeout'); }, Math.max(0, deadline - Date.now()));
        })]);
      } catch (error) {
        throw error === 'timeout' ? 'timeout' : 'readback';
      } finally { clearTimeout(timer); }
      assertContext();
      return response;
    };
    const items: Record<string, any> = {};
    let order: string[] = [];
    if (globalIds.size) {
      // IDs were validated before forming this fixed endpoint; never supplied JavaScript/URLs.
      const response = await readGlobals('classes');
      boundedJson(response, 80 * 1024, 6_000, 40);
      if (!record(response) || !record(response.data) || !record(response.meta) || !Array.isArray(response.meta.order)
        || response.meta.order.length !== globalIds.size) throw 'class-reference';
      order = response.meta.order;
      if (new Set(order).size !== globalIds.size || order.some(id => !globalIds.has(id))) throw 'class-reference';
      for (const id of order) {
        const item = response.data[id];
        if (!record(item) || item.id !== id || item.type !== 'class' || !Array.isArray(item.variants)) throw 'class-reference';
        items[id] = item;
        collectVariables(item);
      }
    }
    const data: Record<string, any> = {};
    let sourceWatermark: number | null = null;
    if (variableIds.size) {
      const response = await readGlobals('variables');
      // The native endpoint is a collection read. Never return unrelated entries.
      boundedJson(response, 1024 * 1024, 30_000, 40);
      if (!record(response) || response.success !== true || !record(response.data)
        || !record(response.data.variables) || Object.keys(response.data.variables).length > 1_000
        || !Number.isSafeInteger(response.data.watermark) || response.data.watermark < 0) throw 'variable-reference';
      sourceWatermark = response.data.watermark;
      for (const id of variableIds) {
        const variable = response.data.variables[id];
        if (!record(variable) || variable.type !== 'global-color-variable' || typeof variable.value !== 'string'
          || variable.deleted_at != null || variable.deleted === true) throw 'variable-reference';
        data[id] = variable;
      }
    }
    const globals = { global_classes: { items, order }, global_variables: { data, watermark: 0, version: 1 } };
    boundedJson(globals, 32 * 1024, 3_000, 40);
    const bundleJson = boundedJson({ tree, globals }, 80 * 1024, 5_000, 48);
    assertContext();
    return { ok: true, documentId: input.postId, sourceId: container.id, bundleJson, sourceWatermark };
  } catch (error) {
    return { ok: false, code: typeof error === 'string' && codes.has(error) ? error as CaptureGlobalsCode : 'exception' };
  }
}
