import { createHash } from 'node:crypto';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';

export const ASSET_LIMITS = { maxBytes: 10 * 1024 * 1024 } as const;

export type AssetCheck =
  | { nodeId: string; path: string; origin: string; ok: true; sha256: string; bytes: number; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }
  | { nodeId: string; path: string; origin: string; ok: false; reason: string };

/** Same rule as the shared contract: relative, forward slashes, no dot segments or schemes. */
export function isSafeRelativePath(value: string): boolean {
  return value.length > 0 && value.length <= 256 && !value.startsWith('/') && !value.includes('\\') &&
    !value.includes('\0') && !value.split('/').some(part => part === '..' || part === '.' || part === '') &&
    !/^[a-z][a-z0-9+.-]*:/i.test(value);
}

/** MIME is derived from the bytes only; extensions and declared types are ignored. */
export function sniffImage(head: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | undefined {
  const b = head;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return undefined;
}

/**
 * Reads a local asset referenced by the snapshot, relative to the snapshot's directory.
 * No network access. Symlinks escaping the base directory, non-files, oversize files and
 * unrecognised formats (including SVG, which needs sanitisation not implemented here) are refused.
 */
export async function checkAsset(baseDir: string, entry: { nodeId: string; path: string; origin: string }): Promise<AssetCheck> {
  const fail = (reason: string): AssetCheck => ({ ...entry, ok: false, reason });
  if (!isSafeRelativePath(entry.path)) return fail('unsafe-path');
  let base: string;
  let target: string;
  try {
    base = await realpath(baseDir);
    target = await realpath(path.join(base, ...entry.path.split('/')));
  } catch {
    return fail('not-found');
  }
  const rel = path.relative(base, target);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return fail('outside-base-directory');
  const info = await lstat(target);
  if (!info.isFile()) return fail('not-a-regular-file');
  if (info.size > ASSET_LIMITS.maxBytes) return fail('too-large');
  if (info.size === 0) return fail('empty');
  const handle = await open(target, 'r');
  try {
    const buffer = Buffer.alloc(info.size);
    const { bytesRead } = await handle.read(buffer, 0, info.size, 0);
    if (bytesRead !== info.size) return fail('changed-while-reading');
    const mimeType = sniffImage(buffer);
    if (!mimeType) return fail('unsupported-format');
    return { ...entry, ok: true, sha256: createHash('sha256').update(buffer).digest('hex'), bytes: bytesRead, mimeType };
  } finally {
    await handle.close();
  }
}
