import { describe, expect, it } from 'vitest';
import { createFakeIdb } from '../test/fake-idb';
import { createIdbImportJournal, JOURNAL_DB_NAME, JOURNAL_TARGET } from './journal';

/** Invariantes do journal sobre um IndexedDB FALSO. Não prova o IndexedDB real do navegador. */

const OP1 = 'a'.repeat(32);
const OP2 = 'b'.repeat(32);
const OP3 = 'c'.repeat(32);
const stores = (fake: ReturnType<typeof createFakeIdb>) => fake.databases.get(JOURNAL_DB_NAME)?.stores;

describe('journal de import (IndexedDB falso)', () => {
  it('claim registra intenção; pending/uncertain bloqueiam qualquer nova operação, inclusive de outra instância', async () => {
    const fake = createFakeIdb();
    const first = createIdbImportJournal(fake.factory);
    expect(await first.claim(JOURNAL_TARGET, OP1)).toEqual({ ok: true });
    // "Worker recriado": nova instância sobre o mesmo banco.
    const second = createIdbImportJournal(fake.factory);
    expect(await second.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: false, reason: 'blocked' });
    expect(await second.settle(JOURNAL_TARGET, OP1, 'uncertain')).toBe(true);
    expect(await createIdbImportJournal(fake.factory).claim(JOURNAL_TARGET, OP2)).toEqual({ ok: false, reason: 'blocked' });
    // Incerto é terminal neste piloto: nem a própria operação o libera.
    expect(await second.settle(JOURNAL_TARGET, OP1, 'complete')).toBe(false);
  });

  it('claims concorrentes de duas instâncias: exatamente um vence', async () => {
    const fake = createFakeIdb();
    const results = await Promise.all([
      createIdbImportJournal(fake.factory).claim(JOURNAL_TARGET, OP1),
      createIdbImportJournal(fake.factory).claim(JOURNAL_TARGET, OP2),
    ]);
    expect(results.filter(r => r.ok)).toHaveLength(1);
    expect(results.filter(r => !r.ok)).toEqual([{ ok: false, reason: 'blocked' }]);
  });

  it('complete/aborted liberam só para operação NOVA; operationId usado nunca reivindica de novo', async () => {
    const fake = createFakeIdb();
    const journal = createIdbImportJournal(fake.factory);
    expect(await journal.claim(JOURNAL_TARGET, OP1)).toEqual({ ok: true });
    expect(await journal.settle(JOURNAL_TARGET, OP2, 'complete')).toBe(false);
    expect(await journal.settle(JOURNAL_TARGET, OP1, 'complete')).toBe(true);
    expect(await journal.settle(JOURNAL_TARGET, OP1, 'complete')).toBe(false);
    expect(await createIdbImportJournal(fake.factory).claim(JOURNAL_TARGET, OP1)).toEqual({ ok: false, reason: 'request-used' });
    expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: true });
    expect(await journal.settle(JOURNAL_TARGET, OP2, 'aborted')).toBe(true);
    expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: false, reason: 'request-used' });
    expect(await journal.claim(JOURNAL_TARGET, OP3)).toEqual({ ok: true });
  });

  it('persiste só metadados mínimos e não expõe clear/delete/unlock', async () => {
    const fake = createFakeIdb();
    const journal = createIdbImportJournal(fake.factory);
    expect(Object.keys(journal).sort()).toEqual(['claim', 'settle']);
    await journal.claim(JOURNAL_TARGET, OP1);
    const s = stores(fake)!;
    expect([...s.keys()].sort()).toEqual(['operations', 'targets']);
    expect([...s.get('targets')!]).toEqual([[JOURNAL_TARGET, { v: 1, target: JOURNAL_TARGET, state: 'pending', operationId: OP1 }]]);
    expect([...s.get('operations')!]).toEqual([[OP1, { v: 1, target: JOURNAL_TARGET, state: 'pending' }]]);
    expect(JOURNAL_TARGET).toBe('http://127.0.0.1:8087#135');
  });

  it('recusa alvo diferente do fixo e operationId fora do formato, sem gravar', async () => {
    const fake = createFakeIdb();
    const journal = createIdbImportJournal(fake.factory);
    expect(await journal.claim('http://127.0.0.1:8087#134', OP1)).toMatchObject({ ok: false });
    expect(await journal.claim(JOURNAL_TARGET, 'x')).toMatchObject({ ok: false });
    expect(stores(fake)).toBeUndefined();
  });

  it.each([
    ['registro com chave extra', { v: 1, target: JOURNAL_TARGET, state: 'complete', operationId: OP1, bundle: '{}' }],
    ['estado desconhecido', { v: 1, target: JOURNAL_TARGET, state: 'unlocked', operationId: OP1 }],
    ['versão desconhecida', { v: 2, target: JOURNAL_TARGET, state: 'complete', operationId: OP1 }],
    ['valor não objeto', 'complete'],
  ])('registro corrompido (%s) falha fechado', async (_name, value) => {
    const fake = createFakeIdb();
    const journal = createIdbImportJournal(fake.factory);
    await journal.claim(JOURNAL_TARGET, OP1);
    stores(fake)!.get('targets')!.set(JOURNAL_TARGET, value);
    expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: false, reason: 'corrupt' });
    expect(await journal.settle(JOURNAL_TARGET, OP1, 'complete')).toBe(false);
  });

  it('exige durability strict em toda transação; perfil que ignora ou recusa a opção falha fechado sem gravar', async () => {
    const fake = createFakeIdb();
    const journal = createIdbImportJournal(fake.factory);
    expect(await journal.claim(JOURNAL_TARGET, OP1)).toEqual({ ok: true });
    expect(await journal.settle(JOURNAL_TARGET, OP1, 'complete')).toBe(true);
    expect(fake.controls.requested).toEqual(['strict', 'strict']);
    for (const profile of ['ignore', 'throw'] as const) {
      fake.controls.durability = profile;
      expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: false, reason: 'unavailable' });
    }
    expect([...stores(fake)!.get('operations')!.keys()]).toEqual([OP1]);
    // Com claim pendente, settle também não grava sob perfil incompatível (sem fallback relaxed).
    fake.controls.durability = 'honor';
    expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: true });
    fake.controls.durability = 'ignore';
    expect(await journal.settle(JOURNAL_TARGET, OP2, 'complete')).toBe(false);
    expect(fake.controls.requested.every(d => d === 'strict')).toBe(true);
  });

  it('falha de abrir ou de commit: recusa, e nada fica gravado pelo claim que falhou', async () => {
    const fake = createFakeIdb();
    fake.controls.failOpen = true;
    expect(await createIdbImportJournal(fake.factory).claim(JOURNAL_TARGET, OP1)).toEqual({ ok: false, reason: 'unavailable' });
    fake.controls.failOpen = false;
    const journal = createIdbImportJournal(fake.factory);
    fake.controls.failCommits = 1;
    expect(await journal.claim(JOURNAL_TARGET, OP1)).toEqual({ ok: false, reason: 'unavailable' });
    expect(stores(fake)!.get('targets')!.size).toBe(0);
    expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: true });
    // settle que não comita: continua pending (bloqueio pessimista).
    fake.controls.failCommits = 1;
    expect(await journal.settle(JOURNAL_TARGET, OP2, 'complete')).toBe(false);
    expect(await journal.claim(JOURNAL_TARGET, OP3)).toEqual({ ok: false, reason: 'blocked' });
  });

  it('esgotado o teto de operações (sem eviction): recusa novos claims', async () => {
    const fake = createFakeIdb();
    const journal = createIdbImportJournal(fake.factory);
    await journal.claim(JOURNAL_TARGET, OP1);
    await journal.settle(JOURNAL_TARGET, OP1, 'complete');
    const ops = stores(fake)!.get('operations')!;
    for (let i = 0; i < 4095; i++) ops.set(i.toString(16).padStart(32, '0'), { v: 1, target: JOURNAL_TARGET, state: 'complete' });
    expect(await journal.claim(JOURNAL_TARGET, OP2)).toEqual({ ok: false, reason: 'full' });
  });
});
