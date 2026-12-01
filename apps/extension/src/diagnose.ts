import {
  OBSERVED_GLOBALS,
  OBSERVED_MEMBERS,
  OBSERVED_VERSIONS,
  type Observation,
  type ObservedVersion,
  type Probe,
} from './protocol';

const VERSION = /^[0-9A-Za-z.+-]{1,32}$/;

type Read = { ok: true; value: unknown } | { ok: false };

/** Lê um caminho fixo da lista fechada. Getters da página podem lançar; isso vira `unreadable`. */
function readPath(root: object, path: string): Read {
  try {
    let current: unknown = root;
    for (const key of path.split('.')) {
      if (current === null || current === undefined) return { ok: true, value: undefined };
      if (typeof current !== 'object' && typeof current !== 'function') return { ok: true, value: undefined };
      current = Reflect.get(current as object, key);
    }
    return { ok: true, value: current };
  } catch {
    return { ok: false };
  }
}

export function probe(root: object, path: string): Probe {
  const read = readPath(root, path);
  if (!read.ok) return 'unreadable';
  const value = read.value;
  if (value === undefined || value === null) return 'absent';
  switch (typeof value) {
    case 'object':
      return 'object';
    case 'function':
      return 'function';
    case 'string':
      return 'string';
    default:
      return 'other';
  }
}

export function observeVersion(root: object, path: string): ObservedVersion {
  const read = readPath(root, path);
  if (!read.ok) return { state: 'invalid' };
  if (read.value === undefined || read.value === null) return { state: 'absent' };
  if (typeof read.value === 'string' && VERSION.test(read.value)) return { state: 'present', value: read.value };
  return { state: 'invalid' };
}

/**
 * Executado no contexto MAIN sob ação do usuário. Observação de superfície: não chama funções do
 * editor, não lê documento/clipboard/storage e não prova compatibilidade, provider ou Atomic.
 */
export function collectObservation(root: object): Observation {
  const map = <K extends string, V>(keys: readonly K[], fn: (k: K) => V) =>
    Object.fromEntries(keys.map(k => [k, fn(k)])) as Record<K, V>;
  return {
    globals: map(OBSERVED_GLOBALS, k => probe(root, k)),
    members: map(OBSERVED_MEMBERS, k => probe(root, k)),
    versions: map(OBSERVED_VERSIONS, k => observeVersion(root, k)),
  };
}
