/**
 * Função MAIN-world AUTOCONTIDA do import de globals (F1), para `chrome.scripting.executeScript`
 * com `documentId` do remetente. DESLIGADA: nenhum entrypoint a usa nesta unidade.
 *
 * Um passo fechado por chamada (`read` | `process` | `finalize` | `import`); o service worker
 * valida o resultado de cada passo antes de pedir o seguinte. Operações fixas no corpo:
 * - GET `/elementor/v1/global-classes?context=preview|frontend`, `/global-classes/styles?ids=…`
 *   (IDs validados por regex antes de formar o caminho) e `/elementor/v1/variables/list`;
 * - AJAX nativo `process_global_styles` com `import_mode: 'keep_create'` FIXO, pelo helper de sessão
 *   `elementorCommon.ajax.addRequest` (a página encapsula nonce/cookie; esta função não os lê);
 * - PUT `/elementor/v1/variables/update` same-value, só para IDs que o worker atestou como novos;
 * - `$e.run('document/elements/import')` na raiz do documento.
 * Nada de save/autosave/publicação, `_elementor_data`, DOM, SQL, URL/código/comando recebidos.
 *
 * Toda saída é observação do realm da página (forjável). O worker revalida tudo e não trata
 * capacidades como prova de provider, versão, licença ou autorização.
 */

export type GlobalsStep = 'read' | 'process' | 'finalize' | 'import';

export interface GlobalsPageInput {
  postId: number;
  step: GlobalsStep;
  /** IDs dos filhos da raiz lidos no passo `read`; obrigatório nos passos que escrevem. */
  expectedRoot: string[] | null;
  /** IDs preexistentes (classes em qualquer contexto / variáveis) para separar os novos no readback. */
  knownClassIds: string[] | null;
  knownVariableIds: string[] | null;
  /** process: `{content, global_classes, global_variables}` em texto; finalize: `[{id,label,value}]`; import: árvore. */
  payloadJson: string | null;
}

export interface ClassContextState {
  ids: string[];
  labels: string[];
  digests: string[];
}
export interface VariableEntryState {
  id: string;
  label: string;
  deleted: boolean;
  digest: string;
}
export interface GlobalsPageState {
  classes: { preview: ClassContextState; frontend: ClassContextState };
  variables: { watermark: number; entries: VariableEntryState[] };
  /** Itens completos só de IDs fora dos conhecidos (classes: contexto frontend). No máximo 10 de cada. */
  fresh: { classes: Record<string, unknown>; variables: Record<string, unknown>; overflow: boolean };
}

export type GlobalsPageCode =
  | 'input' | 'location' | 'frame' | 'capability' | 'document' | 'dirty' | 'target' | 'too-large'
  | 'unsupported' | 'readback' | 'timeout' | 'navigated' | 'process' | 'permission' | 'finalize'
  | 'style-hook' | 'no-change' | 'exception';

export type GlobalsPageOutput =
  | { ok: true; step: 'read'; documentId: number; root: string[]; state: GlobalsPageState }
  | {
      ok: true;
      step: 'process';
      documentId: number;
      process: { contentJson: string; addedClassOrder: string[] | null; flattenedClasses: number; flattenedVariables: number };
      state: GlobalsPageState;
    }
  | { ok: true; step: 'finalize'; documentId: number; finalized: string[]; state: GlobalsPageState }
  | {
      ok: true;
      step: 'import';
      documentId: number;
      index: number;
      before: string[];
      after: string[];
      idsBefore: string[];
      stylesBefore: string[];
      returned: string[];
      insertedJson: string | null;
    }
  | { ok: false; code: GlobalsPageCode; ran: boolean; state: GlobalsPageState | null; finalized?: string[] };

/** Passe ESTA função ao executeScript. Sem imports, closures de módulo ou estado deixado na página. */
export async function globalsImportStepInPage(input: GlobalsPageInput): Promise<GlobalsPageOutput> {
  const codes = [
    'input', 'location', 'frame', 'capability', 'document', 'dirty', 'target', 'too-large', 'unsupported',
    'readback', 'timeout', 'navigated', 'process', 'permission', 'finalize', 'style-hook', 'no-change', 'exception',
  ];
  let ran = false;
  const finalized: string[] = [];
  let readAfterFailure: null | (() => Promise<GlobalsPageState | null>) = null;
  try {
    const w = window as unknown as Record<string, any>;
    const CLASS_ID = /^g-[a-z0-9]{1,16}$/;
    const VARIABLE_ID = /^e-gv-[a-z0-9]{1,16}$/;
    const ELEMENT_ID = /^[a-z0-9]{1,16}$/;
    const MAX_CLASSES = 80;
    const MAX_VARIABLES = 140;
    const MAX_FRESH = 10;
    const record = (value: any): value is Record<string, any> => value !== null && typeof value === 'object' && !Array.isArray(value)
      && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
    const ownData = (value: any, keys: string[]): boolean => record(value) && Reflect.ownKeys(value).length === keys.length
      && keys.every(key => {
        const d = Object.getOwnPropertyDescriptor(value, key);
        return !!d && d.enumerable === true && Object.hasOwn(d, 'value');
      });
    const idList = (value: any, pattern: RegExp, max: number): value is string[] => Array.isArray(value) && value.length <= max
      && value.every(v => typeof v === 'string' && pattern.test(v)) && new Set(value).size === value.length;

    // ---- Entrada fechada (dados já validados pelo worker; conferidos de novo aqui) ----
    if (!ownData(input, ['postId', 'step', 'expectedRoot', 'knownClassIds', 'knownVariableIds', 'payloadJson'])) throw 'input';
    if (input.postId !== 135 || !['read', 'process', 'finalize', 'import'].includes(input.step)) throw 'input';
    const writes = input.step !== 'read';
    if (writes ? !idList(input.expectedRoot, ELEMENT_ID, 256) : input.expectedRoot !== null) throw 'input';
    const knownClasses = input.knownClassIds === null ? null : new Set<string>();
    const knownVariables = input.knownVariableIds === null ? null : new Set<string>();
    if (knownClasses) {
      if (!idList(input.knownClassIds, CLASS_ID, MAX_CLASSES * 2)) throw 'input';
      input.knownClassIds!.forEach(id => knownClasses.add(id));
    }
    if (knownVariables) {
      if (!idList(input.knownVariableIds, VARIABLE_ID, MAX_VARIABLES)) throw 'input';
      input.knownVariableIds!.forEach(id => knownVariables.add(id));
    }
    if (writes !== (knownClasses !== null && knownVariables !== null)) throw 'input';
    if (writes ? typeof input.payloadJson !== 'string' || input.payloadJson.length > 96 * 1024 : input.payloadJson !== null) throw 'input';

    // ---- Local exato: B135 por 127.0.0.1:8087, frame de topo, editor do mesmo documento ----
    const originalHref = w.location.href;
    const url = new URL(originalHref);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.port !== '8087' || url.username || url.password || url.hash
      || url.pathname !== '/wp-admin/post.php' || [...url.searchParams.keys()].some(k => k !== 'post' && k !== 'action')
      || url.searchParams.getAll('post').length !== 1 || url.searchParams.get('post') !== String(input.postId)
      || url.searchParams.getAll('action').length !== 1 || url.searchParams.get('action') !== 'elementor') throw 'location';
    if (w.top !== w) throw 'frame';
    const el = w.elementor;
    const $e = w.$e;
    if (typeof el?.documents?.getCurrent !== 'function' || typeof el?.getContainer !== 'function' || typeof w.wp?.apiFetch !== 'function'
      || typeof AbortController !== 'function' || typeof crypto?.subtle?.digest !== 'function') throw 'capability';
    if (input.step === 'process' && typeof w.elementorCommon?.ajax?.addRequest !== 'function') throw 'capability';
    if (input.step === 'import' && (typeof $e?.run !== 'function' || typeof w.Backbone?.Model !== 'function')) throw 'capability';
    const doc = el.documents.getCurrent();
    if (!doc || doc.id !== input.postId || !doc.container?.model) throw 'document';
    if (!doc.editor || typeof doc.editor.isChanged !== 'boolean') throw 'capability';

    const rootIds = (): string[] => {
      const models = doc.container.model.get('elements')?.models;
      if (!Array.isArray(models) || models.length > 256) throw 'too-large';
      return models.map((m: any) => {
        const id = m?.get?.('id');
        if (typeof id !== 'string' || id.length > 64) throw 'unsupported';
        return id;
      });
    };
    const sameList = (a: string[], b: string[]): boolean => a.length === b.length && a.every((v, i) => b[i] === v);
    const assertContext = (): void => {
      if (w.location.href !== originalHref || el.documents.getCurrent() !== doc || doc.id !== input.postId) throw 'navigated';
    };
    const assertWritable = (): void => {
      assertContext();
      if (doc.editor.isChanged) throw 'dirty';
      if (!sameList(rootIds(), input.expectedRoot!)) throw 'target';
    };

    // ---- JSON limitado, sem accessors/protótipos/ciclos; forma canônica para digest ----
    const checkJson = (value: any, maxChars: number, maxValues: number, maxDepth: number): void => {
      let count = 0;
      let chars = 0;
      const ancestors = new Set<any>();
      const visit = (v: any, depth: number): void => {
        if (++count > maxValues || depth > maxDepth) throw 'too-large';
        if (v === null || typeof v === 'boolean') return;
        if (typeof v === 'number') { if (!Number.isFinite(v)) throw 'unsupported'; return; }
        if (typeof v === 'string') { chars += v.length; if (chars > maxChars) throw 'too-large'; return; }
        if (typeof v !== 'object' || ancestors.has(v)) throw 'unsupported';
        const isArray = Array.isArray(v);
        if (isArray ? Object.getPrototypeOf(v) !== Array.prototype : !record(v)) throw 'unsupported';
        const keys = Reflect.ownKeys(v);
        if (keys.length > maxValues) throw 'too-large';
        if (isArray && keys.length !== v.length + 1) throw 'unsupported';
        ancestors.add(v);
        for (const key of keys) {
          if (isArray && key === 'length') continue;
          if (typeof key !== 'string' || key === '__proto__') throw 'unsupported';
          if (isArray && !/^(0|[1-9][0-9]*)$/.test(key)) throw 'unsupported';
          const d = Object.getOwnPropertyDescriptor(v, key)!;
          if (!d.enumerable || !Object.hasOwn(d, 'value')) throw 'unsupported';
          chars += key.length;
          if (chars > maxChars) throw 'too-large';
          visit(d.value, depth + 1);
        }
        ancestors.delete(v);
      };
      visit(value, 0);
    };
    const canonical = (v: any): string => {
      if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
      if (v !== null && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
      return JSON.stringify(v);
    };
    const digest = async (v: any): Promise<string> => {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(v))));
      return Array.from(hash.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('');
    };

    // ---- REST pela sessão existente (wp.apiFetch), com prazo e caminhos fixos ----
    const deadline = Date.now() + (input.step === 'read' ? 12_000 : 20_000);
    const withDeadline = async <T>(start: (signal: AbortSignal | undefined) => Promise<T>, abortable: boolean): Promise<T> => {
      const controller = abortable ? new AbortController() : null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          Promise.resolve().then(() => start(controller?.signal)),
          new Promise<T>((_, reject) => {
            timer = setTimeout(() => { controller?.abort(); reject('timeout'); }, Math.max(0, deadline - Date.now()));
          }),
        ]);
      } finally { clearTimeout(timer); }
    };
    const apiGet = async (path: string): Promise<any> => {
      assertContext();
      let response: any;
      try {
        response = await withDeadline(signal => w.wp.apiFetch({ path, method: 'GET', signal }), true);
      } catch (error) {
        throw error === 'timeout' ? 'timeout' : 'readback';
      }
      assertContext();
      return response;
    };

    const readClassContext = async (context: 'preview' | 'frontend', fresh: Record<string, unknown> | null, freshState: { overflow: boolean }): Promise<ClassContextState> => {
      const list = await apiGet(context === 'preview' ? '/elementor/v1/global-classes?context=preview' : '/elementor/v1/global-classes?context=frontend');
      checkJson(list, 256 * 1024, 20_000, 12);
      if (!record(list) || !Array.isArray(list.data)) throw 'readback';
      if (list.data.length > MAX_CLASSES) throw 'too-large';
      const ids: string[] = [];
      const labels: string[] = [];
      for (const item of list.data) {
        if (!record(item) || typeof item.id !== 'string' || !CLASS_ID.test(item.id) || typeof item.label !== 'string' || item.label.length > 100) throw 'unsupported';
        if (ids.includes(item.id)) throw 'readback';
        ids.push(item.id);
        labels.push(item.label);
      }
      const digests: string[] = [];
      if (ids.length) {
        // IDs validados por regex antes de formar este endpoint fixo.
        const styles = await apiGet(`/elementor/v1/global-classes/styles?ids=${ids.join(',')}&context=${context === 'preview' ? 'preview' : 'frontend'}`);
        checkJson(styles, 768 * 1024, 60_000, 40);
        if (!record(styles) || !record(styles.data)) throw 'readback';
        for (const id of ids) {
          const item = Object.hasOwn(styles.data, id) ? styles.data[id] : undefined;
          if (!record(item) || item.id !== id) throw 'readback';
          digests.push(await digest(item));
          if (fresh && knownClasses && !knownClasses.has(id)) {
            if (Object.keys(fresh).length >= MAX_FRESH) freshState.overflow = true;
            else fresh[id] = JSON.parse(JSON.stringify(item));
          }
        }
      }
      return { ids, labels, digests };
    };
    const readState = async (): Promise<GlobalsPageState> => {
      const freshClasses: Record<string, unknown> = {};
      const freshVariables: Record<string, unknown> = {};
      const freshState = { overflow: false };
      const preview = await readClassContext('preview', null, freshState);
      const frontend = await readClassContext('frontend', freshClasses, freshState);
      if (knownClasses) {
        // IDs novos só no preview também contam para o limite de novos.
        const previewOnly = preview.ids.filter(id => !knownClasses.has(id) && !frontend.ids.includes(id));
        if (previewOnly.length + Object.keys(freshClasses).length > MAX_FRESH) freshState.overflow = true;
      }
      const vars = await apiGet('/elementor/v1/variables/list');
      checkJson(vars, 1024 * 1024, 30_000, 40);
      if (!record(vars) || vars.success !== true || !record(vars.data) || !record(vars.data.variables)
        || !Number.isSafeInteger(vars.data.watermark) || vars.data.watermark < 0) throw 'readback';
      const ids = Object.keys(vars.data.variables);
      if (ids.length > MAX_VARIABLES) throw 'too-large';
      const entries: VariableEntryState[] = [];
      for (const id of ids) {
        const v = vars.data.variables[id];
        if (!VARIABLE_ID.test(id) || !record(v) || typeof v.label !== 'string' || v.label.length > 100) throw 'unsupported';
        entries.push({ id, label: v.label, deleted: v.deleted === true || (v.deleted_at !== undefined && v.deleted_at !== null), digest: await digest(v) });
        if (knownVariables && !knownVariables.has(id)) {
          if (Object.keys(freshVariables).length >= MAX_FRESH) freshState.overflow = true;
          else freshVariables[id] = JSON.parse(JSON.stringify(v));
        }
      }
      const state = {
        classes: { preview, frontend },
        variables: { watermark: vars.data.watermark, entries },
        fresh: { classes: freshClasses, variables: freshVariables, overflow: freshState.overflow },
      };
      assertContext();
      return state;
    };
    readAfterFailure = async () => {
      try { return await readState(); } catch { return null; }
    };
    const finish = <T extends object>(output: T): T => {
      if (new TextEncoder().encode(JSON.stringify(output)).byteLength > 96 * 1024) throw 'too-large';
      return output;
    };

    if (input.step === 'read') {
      if (doc.editor.isChanged) throw 'dirty';
      const root = rootIds();
      const state = await readState();
      return finish({ ok: true as const, step: 'read' as const, documentId: doc.id, root, state });
    }

    const payload = JSON.parse(input.payloadJson!);

    if (input.step === 'process') {
      if (!ownData(payload, ['content', 'global_classes', 'global_variables']) || typeof payload.content !== 'string'
        || typeof payload.global_classes !== 'string' || (payload.global_variables !== null && typeof payload.global_variables !== 'string')
        || payload.content.length > 64 * 1024 || payload.global_classes.length > 32 * 1024
        || (payload.global_variables?.length ?? 0) > 32 * 1024) throw 'input';
      assertWritable();
      ran = true;
      let response: any;
      try {
        // Helper AJAX da sessão do editor; nome de operação e modo FIXOS. `immediately` evita lote
        // compartilhado/substituição por outro pedido pendente. Sem retry.
        response = await withDeadline(() => new Promise((resolve, reject) => {
          w.elementorCommon.ajax.addRequest('process_global_styles', {
            data: {
              content: payload.content,
              import_mode: 'keep_create',
              global_classes: payload.global_classes,
              global_variables: payload.global_variables,
            },
            success: resolve,
            error: () => reject('process'),
          }, true);
        }), false);
      } catch (error) {
        if (error === 'timeout') throw 'timeout';
        assertContext();
        return { ok: false, code: 'process', ran, state: await readAfterFailure() };
      }
      assertContext();
      checkJson(response, 512 * 1024, 40_000, 48);
      if (!record(response) || !Array.isArray(response.content)) return { ok: false, code: 'process', ran, state: await readAfterFailure() };
      const contentJson = JSON.stringify(response.content);
      if (contentJson.length > 64 * 1024) throw 'too-large';
      const order = response.updated_global_classes?.added_items_order;
      const addedClassOrder = idList(order, CLASS_ID, MAX_FRESH) ? [...order] : null;
      const count = (v: any): number => (v === undefined ? 0 : Number.isSafeInteger(v) && v >= 0 ? v : 1);
      // Mesmo evento que o fluxo nativo da biblioteca emite após o AJAX: atualiza os stores do editor.
      if (response.updated_global_classes || response.updated_global_variables) {
        const Custom = w.CustomEvent ?? CustomEvent;
        w.dispatchEvent(new Custom('elementor/global-styles/imported', {
          detail: { global_classes: response.updated_global_classes, global_variables: response.updated_global_variables },
        }));
      }
      const state = await readState();
      if (!sameList(rootIds(), input.expectedRoot!)) throw 'target';
      return finish({
        ok: true as const,
        step: 'process' as const,
        documentId: doc.id,
        process: { contentJson, addedClassOrder, flattenedClasses: count(response.flattened_classes_count), flattenedVariables: count(response.flattened_variables_count) },
        state,
      });
    }

    if (input.step === 'finalize') {
      const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
      if (!Array.isArray(payload) || payload.length < 1 || payload.length > MAX_FRESH) throw 'input';
      for (const item of payload) {
        if (!ownData(item, ['id', 'label', 'value']) || typeof item.id !== 'string' || !/^e-gv-[0-9a-f]{1,12}$/.test(item.id)
          || knownVariables!.has(item.id) || typeof item.label !== 'string' || !/^[A-Za-z0-9_-]{1,50}$/.test(item.label)
          || typeof item.value !== 'string' || !HEX.test(item.value)) throw 'input';
      }
      if (new Set(payload.map((p: any) => p.id)).size !== payload.length) throw 'input';
      assertWritable();
      // Conferir de novo, antes de qualquer PUT, que cada alvo é exatamente a variável nova esperada.
      const current = await apiGet('/elementor/v1/variables/list');
      checkJson(current, 1024 * 1024, 30_000, 40);
      if (!record(current) || current.success !== true || !record(current.data) || !record(current.data.variables)) throw 'readback';
      for (const item of payload) {
        const v = Object.hasOwn(current.data.variables, item.id) ? current.data.variables[item.id] : undefined;
        if (!record(v) || v.label !== item.label || v.value !== item.value || v.type !== 'global-color-variable'
          || v.deleted === true || (v.deleted_at !== undefined && v.deleted_at !== null)) throw 'readback';
      }
      for (const item of payload) {
        assertWritable();
        ran = true;
        let response: any;
        try {
          response = await withDeadline(signal => w.wp.apiFetch({
            path: '/elementor/v1/variables/update',
            method: 'PUT',
            data: { id: item.id, label: item.label, value: item.value, type: 'global-color-variable' },
            signal,
          }), true);
        } catch (error: any) {
          if (error === 'timeout') throw 'timeout';
          const status = error?.data?.status;
          const code = error?.code === 'rest_forbidden' || status === 401 || status === 403 ? 'permission' : 'finalize';
          return { ok: false, code, ran, state: await readAfterFailure(), finalized: [...finalized] };
        }
        assertContext();
        const variable = response?.data?.variable;
        if (!record(response) || response.success !== true || !record(variable) || variable.id !== item.id
          || variable.label !== item.label || variable.value !== item.value) {
          return { ok: false, code: 'finalize', ran, state: await readAfterFailure(), finalized: [...finalized] };
        }
        finalized.push(item.id);
      }
      const state = await readState();
      return finish({ ok: true as const, step: 'finalize' as const, documentId: doc.id, finalized: [...finalized], state });
    }

    // ---- step === 'import' ----
    if (!record(payload) || typeof payload.id !== 'string' || (payload.elType !== 'e-flexbox' && payload.elType !== 'e-div-block')
      || input.payloadJson!.length > 64 * 1024) throw 'input';
    const afterHooks = $e.hooks?.data?.callbacks?.after?.['document/elements/import'];
    const entries: any[] = [];
    if (afterHooks && typeof afterHooks === 'object') for (const group of Object.values(afterHooks)) if (Array.isArray(group)) entries.push(...group);
    const hookActive = entries.some(h => {
      try {
        if (h?.id !== 'regenerate-local-style-ids--document/elements/import') return false;
        return typeof h.isActive === 'function' ? h.isActive() === true : h.isActive !== false;
      } catch { return false; }
    });
    if (!hookActive) throw 'style-hook';
    assertWritable();
    const before = rootIds();
    const idsBefore: string[] = [];
    const stylesBefore: string[] = [];
    const stack = [...doc.container.model.get('elements').models];
    while (stack.length) {
      const m = stack.pop();
      const id = String(m.get('id'));
      if (id.length > 64 || idsBefore.length >= 256) throw 'too-large';
      idsBefore.push(id);
      const styles = m.get('styles') ?? {};
      for (const key in styles) {
        if (!Object.hasOwn(styles, key)) continue;
        if (key.length > 64 || stylesBefore.length >= 1024) throw 'too-large';
        stylesBefore.push(key);
      }
      stack.push(...(m.get('elements')?.models ?? []));
    }
    const index = before.length;
    ran = true;
    const raw = $e.run('document/elements/import', {
      container: doc.container,
      model: new w.Backbone.Model({ title: 'WebMaster' }),
      data: { content: [payload] },
      options: { at: index, clone: true, edit: false },
    });
    const result = await Promise.resolve(raw);
    assertContext();
    const after = rootIds();
    if (sameList(after, before)) return { ok: false, code: 'no-change', ran, state: null };
    const returned = (Array.isArray(result) ? result : [result])
      .map((c: any) => (c && typeof c.id === 'string' ? c.id : null))
      .filter((id: string | null): id is string => id !== null)
      .slice(0, 10);
    const newId = after[index];
    const inserted = newId ? el.getContainer(newId)?.model?.toJSON?.({ remove: ['defaultEditSettings', 'editSettings', 'htmlCache'] }) : undefined;
    const insertedJson = inserted === undefined ? null : JSON.stringify(inserted);
    if (insertedJson !== null && insertedJson.length > 64 * 1024) throw 'too-large';
    return finish({ ok: true as const, step: 'import' as const, documentId: doc.id, index, before, after, idsBefore, stylesBefore, returned, insertedJson });
  } catch (error) {
    const code = (typeof error === 'string' && codes.includes(error) ? error : 'exception') as GlobalsPageCode;
    // Falha depois de uma escrita: tentar só um readback (GET) para o manifesto; nunca repetir a escrita.
    const state = ran && code !== 'timeout' && code !== 'navigated' && readAfterFailure ? await readAfterFailure() : null;
    return finalized.length ? { ok: false, code, ran, state, finalized: [...finalized] } : { ok: false, code, ran, state };
  }
}
