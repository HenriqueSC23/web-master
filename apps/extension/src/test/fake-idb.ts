/**
 * IndexedDB FALSO mínimo para testes do journal de globals. Reproduz só o subconjunto usado:
 * `open` com upgrade, stores sem keyPath, `get/put/count`, transações readwrite SERIALIZADAS
 * (uma por vez, como o IDB faz com escopos sobrepostos) e commit tudo-ou-nada. Injeção de falhas
 * de abertura/commit. NÃO prova o comportamento do IndexedDB real do Chrome/Edge.
 */
type Store = Map<string, unknown>;
interface DbRecord {
  version: number;
  stores: Map<string, Store>;
}

export interface FakeIdbControls {
  failOpen: boolean;
  /** Próximos N commits falham (transação abortada pelo "navegador"). */
  failCommits: number;
  hangOpen: boolean;
  /**
   * Perfil da opção `durability`: `honor` (expõe o pedido em `tx.durability`), `ignore` (navegador
   * sem suporte: sempre `'default'`) ou `throw` (opção recusada ao criar a transação).
   */
  durability: 'honor' | 'ignore' | 'throw';
  /** Durabilidade pedida em cada transação criada (para asserções). */
  requested: unknown[];
}

export function createFakeIdb() {
  const databases = new Map<string, DbRecord>();
  const controls: FakeIdbControls = { failOpen: false, failCommits: 0, hangOpen: false, durability: 'honor', requested: [] };
  let queue: Promise<void> = Promise.resolve();
  const later = (fn: () => void) => setTimeout(fn, 0);

  function makeDb(record: DbRecord): any {
    const db: any = {
      objectStoreNames: { contains: (name: string) => record.stores.has(name) },
      createObjectStore(name: string) {
        record.stores.set(name, new Map());
      },
      close() {},
      onversionchange: null,
      onclose: null,
      transaction(names: string[], mode: string, options?: { durability?: string }) {
        if (mode !== 'readwrite' || names.some(n => !record.stores.has(n))) throw new Error('NotFoundError');
        controls.requested.push(options?.durability);
        if (controls.durability === 'throw' && options?.durability !== undefined) throw new TypeError('durability');
        const durability = controls.durability === 'honor' ? options?.durability ?? 'default' : 'default';
        const tx: any = { oncomplete: null, onabort: null, onerror: null, durability };
        let state: 'waiting' | 'active' | 'finished' = 'waiting';
        let pending = 0;
        let staged: Map<string, Store> = new Map();
        const waiting: Array<() => void> = [];
        let release!: () => void;
        const turn = new Promise<void>(resolve => { release = resolve; });
        const previous = queue;
        queue = previous.then(() => turn);
        const finish = (ok: boolean) => {
          if (state === 'finished') return;
          state = 'finished';
          if (ok && controls.failCommits > 0) {
            controls.failCommits--;
            ok = false;
          }
          if (ok) for (const [name, store] of staged) record.stores.set(name, store);
          later(() => {
            (ok ? tx.oncomplete : tx.onabort)?.({ target: tx });
            release();
          });
        };
        const maybeFinish = () => later(() => { if (state === 'active' && pending === 0) finish(true); });
        const request = (fn: () => unknown) => {
          const req: any = { onsuccess: null, onerror: null, result: undefined };
          pending++;
          const run = () => later(() => {
            if (state !== 'active') return;
            req.result = fn();
            pending--;
            req.onsuccess?.({ target: req });
            maybeFinish();
          });
          if (state === 'active') run();
          else waiting.push(run);
          return req;
        };
        previous.then(() => {
          state = 'active';
          staged = new Map(names.map(n => [n, new Map([...record.stores.get(n)!].map(([k, v]) => [k, structuredClone(v)]))]));
          waiting.splice(0).forEach(run => run());
          maybeFinish();
        });
        tx.objectStore = (name: string) => ({
          get: (key: string) => request(() => {
            const value = staged.get(name)!.get(key);
            return value === undefined ? undefined : structuredClone(value);
          }),
          put: (value: unknown, key: string) => request(() => {
            staged.get(name)!.set(key, structuredClone(value));
            return key;
          }),
          count: () => request(() => staged.get(name)!.size),
        });
        tx.abort = () => {
          if (state === 'finished') throw new Error('InvalidStateError');
          if (state === 'waiting') {
            state = 'finished';
            previous.then(() => later(() => { tx.onabort?.({ target: tx }); release(); }));
            return;
          }
          finish(false);
        };
        return tx;
      },
    };
    return db;
  }

  const factory = {
    open(name: string, version: number) {
      const req: any = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null, result: undefined, error: null, transaction: null };
      later(() => {
        if (controls.hangOpen) return;
        if (controls.failOpen) {
          req.error = new Error('UnknownError');
          req.onerror?.({ target: req });
          return;
        }
        let record = databases.get(name);
        const oldVersion = record?.version ?? 0;
        if (oldVersion > version) {
          req.error = new Error('VersionError');
          req.onerror?.({ target: req });
          return;
        }
        if (!record) {
          record = { version: 0, stores: new Map() };
          databases.set(name, record);
        }
        req.result = makeDb(record);
        if (oldVersion < version) {
          record.version = version;
          req.transaction = { abort() {} };
          req.onupgradeneeded?.({ oldVersion, newVersion: version, target: req });
        }
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };

  return { factory: factory as unknown as IDBFactory, databases, controls };
}
