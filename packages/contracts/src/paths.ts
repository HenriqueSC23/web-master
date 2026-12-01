/**
 * Canonical relative asset paths (Q01).
 *
 * One spelling per file: lowercase ASCII segments `[a-z0-9._-]`, starting and
 * ending with a letter or digit, joined by `/`. Consequences of the allowlist:
 * no NUL/control characters, no `%` (nothing for a consumer to decode later),
 * no `\`, `:` (drive letters, URL schemes, NTFS streams), spaces, trailing dots,
 * Unicode normalization variants or case-only collisions. Windows device names
 * are rejected as the stem of any segment. The path is a package-internal
 * identifier, never a filesystem path to join blindly: consumers still resolve
 * it under their own staging root and verify containment, without decoding.
 */

export const ASSET_PATH_MAX_LENGTH = 256;
export const ASSET_PATH_MAX_SEGMENTS = 8;

const SEGMENT = /^[a-z0-9](?:[a-z0-9._-]{0,98}[a-z0-9])?$/;
const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/;

export function isCanonicalAssetPath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > ASSET_PATH_MAX_LENGTH) return false;
  const segments = value.split('/');
  if (segments.length > ASSET_PATH_MAX_SEGMENTS) return false;
  return segments.every(segment =>
    SEGMENT.test(segment) && !WINDOWS_DEVICE.test(segment.split('.')[0]!));
}

const EXTENSION_MIME: Readonly<Record<string, string>> = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
});

/** MIME implied by the canonical file extension, or undefined. Still a declaration: bytes must be sniffed. */
export function mimeTypeForAssetPath(path: string): string | undefined {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return undefined;
  return Object.hasOwn(EXTENSION_MIME, name.slice(dot + 1)) ? EXTENSION_MIME[name.slice(dot + 1)] : undefined;
}

/** First pair where one path is also used as a directory of the other (`a.png` vs `a.png/b.png`). */
export function findPathPrefixConflict(paths: readonly string[]): [string, string] | undefined {
  const files = new Set(paths);
  for (const path of paths) {
    let slash = path.indexOf('/');
    while (slash !== -1) {
      const directory = path.slice(0, slash);
      if (files.has(directory)) return [directory, path];
      slash = path.indexOf('/', slash + 1);
    }
  }
  return undefined;
}
