/**
 * Journal DURÁVEL e mínimo do import de globals (F1), em IndexedDB da origem da extensão.
 *
 * Objetivo único: impedir repetição/retomada de escrita depois de hibernação ou recriação do
 * service worker. Guarda só metadados validados:
 * - `targets[alvo]`: `{v:1, target, state, operationId}` — último estado do alvo fixo B135;
 * - `operations[operationId]`: `{v:1, target, state}` — todo requestId já reivindicado.
 * Não guarda bundle, árvore, labels, IDs de classe/variável, digests de conteúdo, URLs livres ou
 * segredos. `operationId` é um hash (SHA-256 truncado) de alvo+requestId.
 *
 * Regras: claim atômico por transação `readwrite` com `durability:'strict'` conferida em
 * `tx.durability` antes de qualquer leitura/gravação (sem fallback relaxado) (IndexedDB serializa transações com escopo
 * sobreposto, inclusive entre instâncias do worker); `pending`/`uncertain` bloqueiam o alvo; não há
 * expiração, eviction, clear, delete, unlock ou retry. Toda falha de abrir/ler/validar/commit é
 * relatada como recusa (falha fechada); o chamador não pode escrever sem claim confirmado.
 *
 * O banco é privado da origem `chrome-extension://<id>` mas NÃO é segredo nem fronteira de
 * segurança contra quem controla o perfil do navegador (DevTools da extensão pode lê-lo/alterá-lo).
 */

import { GLOBAL_IMPORT_TARGET } from './protocol';

export const JOURNAL_DB_NAME = 'webmaster-globals-import-journal';
export const JOURNAL_DB_VERSION = 1;
const TARGETS = 'targets';
const OPERATIONS = 'operations';
/** Sem eviction: acima deste total de operações registradas, novos claims são recusados. */
export const MAX_JOURNAL_OPERATIONS = 4096;

/** Único alvo aceito: origem normalizada + postId do piloto. */
export const JOURNAL_TARGET = `${GLOBAL_IMPORT_TARGET.origin}#${GLOBAL_IMPORT_TARGET.postId}`;

export type JournalState = 'pending' | 'uncertain' | 'complete' | 'aborted';
/** Estados que permitem nova operação: concluída e confirmada, ou recusada antes de qualquer escrita. */
const RELEASED: ReadonlySet<JournalState> = new Set(['complete', 'aborted']);
const STATES: ReadonlySet<string> = new Set(['pending', 'uncertain', 'complete', 'aborted']);
const OPERATION_ID = /^[0-9a-f]{32}$/;

export type ClaimResult =
  | { ok: true }
  | { ok: false; reason: 'blocked' | 'request-used' | 'full' | 'corrupt' | 'unavailable' };

export interface ImportJournal {
  /** Registra a intenção `pending` do alvo. Só `{ok:true}` depois do commit permite escrita MAIN. */
  claim(target: string, operationId: string): Promise<ClaimResult>;
  /**
   * `pending` → estado final da MESMA operação. `aborted` só para recusa ANTES de qualquer escrita;
   * `complete` só para sucesso confirmado; qualquer outra coisa é `uncertain`. `false` = não gravado.
   */
  settle(target: string, operationId: string, state: Exclude<JournalState, 'pending'>): Promise<boolean>;
}

type Plain = Record<string, unknown>;
const plain = (v: unknown): v is Plain => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const exactKeys = (v: Plain, keys: string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));

function parseTargetRecord(value: unknown, target: string): { state: JournalState; operationId: string } | null {
  if (!plain(value) || !exactKeys(value, ['v', 'target', 'state', 'operationId'])) return null;
  if (value.v !== 1 || value.target !== target || typeof value.state !== 'string' || !STATES.has(value.state)) return null;
  if (typeof value.operationId !== 'string' || !OPERATION_ID.test(value.operationId)) return null;
  return { state: value.state as JournalState, operationId: value.operationId };
}

function parseOperationRecord(value: unknown, target: string): { state: JournalState } | null {
  if (!plain(value) || !exactKeys(value, ['v', 'target', 'state'])) return null;
  if (value.v !== 1 || value.target !== target || typeof value.state !== 'string' || !STATES.has(value.state)) return null;
  return { state: value.state as JournalState };
}

/** `factory` é o `indexedDB` do worker; injetável só para testes. */
export function createIdbImportJournal(factory: IDBFactory): ImportJournal {
  let connection: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = factory.open(JOURNAL_DB_NAME, JOURNAL_DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = event => {
        // Versão 1 apenas: cria os stores do zero; qualquer outra origem de upgrade é recusada.
        const db = request.result;
        if ((event as IDBVersionChangeEvent).oldVersion !== 0) {
          request.transaction?.abort();
          return;
        }
        db.createObjectStore(TARGETS);
        db.createObjectStore(OPERATIONS);
      };
      request.onblocked = () => reject(new Error('blocked'));
      request.onerror = () => reject(request.error ?? new Error('open'));
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(TARGETS) || !db.objectStoreNames.contains(OPERATIONS)) {
          db.close();
          reject(new Error('schema'));
          return;
        }
        db.onversionchange = () => {
          db.close();
          connection = null;
        };
        db.onclose = () => {
          connection = null;
        };
        resolve(db);
      };
    }).catch(error => {
      connection = null;
      throw error;
    });
    return connection;
  };

  /** Uma transação readwrite; o resultado só vale depois de `complete`. Abort/erro → `null`. */
  const transact = async <T>(body: (targets: IDBObjectStore, operations: IDBObjectStore, done: (value: T, abort: boolean) => void) => void): Promise<T | null> => {
    let db: IDBDatabase;
    try {
      db = await open();
    } catch {
      return null;
    }
    return new Promise<T | null>(resolve => {
      let outcome: { value: T; abort: boolean } | null = null;
      let tx: IDBTransaction;
      try {
        // Durabilidade estrita exigida: sem fallback `relaxed`/`default`. Se a API não puder
        // atender (opção ignorada ou recusada), a transação é abortada antes de qualquer get/put.
        tx = db.transaction([TARGETS, OPERATIONS], 'readwrite', { durability: 'strict' });
      } catch {
        resolve(null);
        return;
      }
      if ((tx as { durability?: unknown }).durability !== 'strict') {
        try {
          tx.abort();
        } catch {
          /* ignore */
        }
        resolve(null);
        return;
      }
      const done = (value: T, abort: boolean) => {
        outcome = { value, abort };
        if (abort) {
          try {
            tx.abort();
          } catch {
            /* já finalizada: o oncomplete decide */
          }
        }
      };
      // Recusas não gravam nada (só leituras antes do abort); sucesso só depois do commit.
      tx.oncomplete = () => resolve(outcome ? outcome.value : null);
      // Abort pedido por nós devolve a recusa registrada; qualquer outro abort/erro devolve null.
      tx.onabort = () => resolve(outcome?.abort ? outcome.value : null);
      try {
        body(tx.objectStore(TARGETS), tx.objectStore(OPERATIONS), done);
      } catch {
        try {
          tx.abort();
        } catch {
          /* ignore */
        }
      }
    });
  };

  return Object.freeze({
    async claim(target: string, operationId: string): Promise<ClaimResult> {
      if (target !== JOURNAL_TARGET || !OPERATION_ID.test(operationId)) return { ok: false, reason: 'corrupt' };
      const result = await transact<ClaimResult>((targets, operations, done) => {
        const current = targets.get(target);
        current.onsuccess = () => {
          if (current.result !== undefined) {
            const record = parseTargetRecord(current.result, target);
            if (!record) return done({ ok: false, reason: 'corrupt' }, true);
            if (!RELEASED.has(record.state)) return done({ ok: false, reason: 'blocked' }, true);
          }
          const used = operations.get(operationId);
          used.onsuccess = () => {
            if (used.result !== undefined) {
              return done({ ok: false, reason: parseOperationRecord(used.result, target) ? 'request-used' : 'corrupt' }, true);
            }
            const count = operations.count();
            count.onsuccess = () => {
              if (typeof count.result !== 'number' || count.result >= MAX_JOURNAL_OPERATIONS) return done({ ok: false, reason: 'full' }, true);
              targets.put({ v: 1, target, state: 'pending', operationId }, target);
              operations.put({ v: 1, target, state: 'pending' }, operationId);
              done({ ok: true }, false);
            };
          };
        };
      });
      return result ?? { ok: false, reason: 'unavailable' };
    },

    async settle(target: string, operationId: string, state: Exclude<JournalState, 'pending'>): Promise<boolean> {
      if (target !== JOURNAL_TARGET || !OPERATION_ID.test(operationId) || !STATES.has(state) || state === ('pending' as string)) return false;
      const result = await transact<boolean>((targets, operations, done) => {
        const current = targets.get(target);
        current.onsuccess = () => {
          const record = parseTargetRecord(current.result, target);
          // Só a operação que reivindicou, e só a partir de `pending`.
          if (!record || record.state !== 'pending' || record.operationId !== operationId) return done(false, true);
          const op = operations.get(operationId);
          op.onsuccess = () => {
            const opRecord = parseOperationRecord(op.result, target);
            if (!opRecord || opRecord.state !== 'pending') return done(false, true);
            targets.put({ v: 1, target, state, operationId }, target);
            operations.put({ v: 1, target, state }, operationId);
            done(true, false);
          };
        };
      });
      return result === true;
    },
  });
}
