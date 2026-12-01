import { createHash } from 'node:crypto';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { isCanonicalAssetPath, PayloadBoundaryError } from '@webmaster/contracts';
import { readBounded } from './bounded-read.ts';

/** Architectural per-asset limit. */
export const ASSET_LIMITS = { maxBytes: 8 * 1024 * 1024 } as const;

export type ImageSignature = 'image/png' | 'image/jpeg' | 'image/webp';

/**
 * `ok: true` means only: canonical path, contained regular file within the size limit,
 * a recognised leading signature and a SHA-256 of the bytes read. The image is NOT decoded:
 * structure and pixels are not validated, and nothing is transported to WordPress.
 */
export type AssetCheck =
  | { nodeId: string; path: string; origin: string; ok: true; inspection: 'signature-and-hash-only'; signature: ImageSignature; sha256: string; bytes: number; structureValidated: false; pixelsValidated: false }
  | { nodeId: string; path: string; origin: string; ok: false; reason: string };

/** Leading magic bytes only; extensions and declared types are ignored. Not a decoder. */
export function sniffImage(head: Uint8Array): ImageSignature | undefined {
  const b = head;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return undefined;
}

/**
 * Inspects a local asset referenced by the snapshot, relative to the snapshot's directory.
 * No network access, no decoding or rendering. The path must be canonical (shared contract);
 * symlinks or any alias whose real path differs from the canonical spelling are refused, as are
 * non-files, oversize files (read stops at maxBytes + 1) and unrecognised signatures (SVG
 * included: sanitisation is not implemented). Checks are sequential filesystem calls; this does
 * not claim protection against concurrent local modification.
 */
export async function checkAsset(baseDir: string, entry: { nodeId: string; path: string; origin: string }): Promise<AssetCheck> {
  const fail = (reason: string): AssetCheck => ({ ...entry, ok: false, reason });
  if (!isCanonicalAssetPath(entry.path)) return fail('non-canonical-path');
  let base: string;
  try {
    base = await realpath(baseDir);
  } catch {
    return fail('base-not-found');
  }
  const expected = path.join(base, ...entry.path.split('/'));
  const link = await lstat(expected).catch(() => undefined);
  if (!link) return fail('not-found');
  if (link.isSymbolicLink()) return fail('symlink-refused');
  const real = await realpath(expected).catch(() => undefined);
  if (real === undefined) return fail('not-found');
  const rel = path.relative(base, real);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return fail('outside-base-directory');
  if (real !== expected) return fail('path-alias-refused');
  if (!link.isFile()) return fail('not-a-regular-file');
  const handle = await open(real, 'r').catch(() => undefined);
  if (!handle) return fail('not-readable');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.ino !== link.ino || info.dev !== link.dev) return fail('changed-while-checking');
    let bytes: Uint8Array;
    try {
      bytes = await readBounded(handle, ASSET_LIMITS.maxBytes);
    } catch (error) {
      if (error instanceof PayloadBoundaryError) return fail('too-large');
      throw error;
    }
    if (bytes.byteLength === 0) return fail('empty');
    const signature = sniffImage(bytes);
    if (!signature) return fail('unrecognised-signature');
    return {
      ...entry, ok: true, inspection: 'signature-and-hash-only', signature,
      sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength,
      structureValidated: false, pixelsValidated: false,
    };
  } finally {
    await handle.close();
  }
}
