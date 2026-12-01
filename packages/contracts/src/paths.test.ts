import { describe, expect, it } from 'vitest';
import { findPathPrefixConflict, isCanonicalAssetPath, mimeTypeForAssetPath } from './paths.ts';

describe('canonical asset paths (string checks only; nothing touches the filesystem)', () => {
  it.each(['hero.png', 'assets/hero-1.png', 'assets/v1.2/hero_a.webp', 'a/b/c/d/e/f/g/h.svg', 'assets/console.png', 'assets/com10.png'])('accepts %s', path => {
    expect(isCanonicalAssetPath(path)).toBe(true);
  });
  it.each([
    ['NUL', 'assets/a\u0000.png'],
    ['newline', 'assets/a\n.png'],
    ['DEL', 'assets/a\u007f.png'],
    ['percent-encoded dot segment', 'assets/%2e%2e/secret.png'],
    ['percent-encoded slash', 'assets%2f..%2fsecret.png'],
    ['NTFS stream', 'assets/a.png:stream'],
    ['drive-relative', 'C:a.png'],
    ['drive absolute', 'c:/a.png'],
    ['UNC', '\\\\server\\share\\a.png'],
    ['backslash', 'assets\\a.png'],
    ['URL scheme', 'file:a.png'],
    ['absolute', '/a.png'],
    ['parent', '../a.png'],
    ['nested parent', 'assets/../../a.png'],
    ['current dir', './a.png'],
    ['empty segment', 'assets//a.png'],
    ['trailing slash', 'assets/'],
    ['trailing dot', 'assets/a.png.'],
    ['trailing space', 'assets/a.png '],
    ['space in segment', 'assets/a b.png'],
    ['leading hyphen (option-like)', '-rf.png'],
    ['leading dot (hidden file)', '.htaccess'],
    ['uppercase (case collision)', 'assets/Hero.png'],
    ['Windows device', 'assets/con.png'],
    ['Windows device as directory', 'nul/a.png'],
    ['Windows device with double extension', 'assets/com1.backup.png'],
    ['Windows device lpt0', 'lpt0.png'],
    ['NFC accent', 'assets/caf\u00e9.png'],
    ['NFD accent', 'assets/cafe\u0301.png'],
    ['fullwidth dots', 'assets/\uff0e\uff0e/a.png'],
    ['too many segments', 'a/b/c/d/e/f/g/h/i.png'],
    ['too long', `${'a'.repeat(253)}.png`],
    ['segment over 100', `${'a'.repeat(97)}.png/b.png`],
    ['empty', ''],
  ])('rejects %s', (_label, path) => {
    expect(isCanonicalAssetPath(path)).toBe(false);
  });
  it('rejects non-strings', () => {
    expect(isCanonicalAssetPath(['a.png'])).toBe(false);
    expect(isCanonicalAssetPath(undefined)).toBe(false);
  });
  it('maps only known extensions to MIME types', () => {
    expect(mimeTypeForAssetPath('a/b.jpeg')).toBe('image/jpeg');
    expect(mimeTypeForAssetPath('a/b.svg')).toBe('image/svg+xml');
    expect(mimeTypeForAssetPath('a/constructor')).toBeUndefined();
    expect(mimeTypeForAssetPath('a.png/b')).toBeUndefined();
    expect(mimeTypeForAssetPath('a/b.toString')).toBeUndefined();
  });
  it('detects a path used as file and directory even when sorting would separate them', () => {
    expect(findPathPrefixConflict(['assets/a.png', 'assets/a.png-x.png', 'assets/a.png/b.png'])).toEqual(['assets/a.png', 'assets/a.png/b.png']);
    expect(findPathPrefixConflict(['assets/a.png', 'assets/a.png-x.png', 'assets/ab.png'])).toBeUndefined();
  });
});
