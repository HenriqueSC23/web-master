import { execFile } from 'node:child_process';
import { mkdtemp, open, readdir, readFile, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parsePocComponent, PayloadBoundaryError } from '@webmaster/contracts';
import { ASSET_LIMITS, checkAsset, sniffImage } from './assets.ts';
import { readBounded } from './bounded-read.ts';
import { convertSnapshot } from './convert.ts';
import { UsageError, writeOutputs } from './run.ts';
import { snapshotSchema } from './snapshot.ts';

const run = promisify(execFile);
const CLI = fileURLToPath(new URL('./cli.ts', import.meta.url));
const FIXTURE = fileURLToPath(new URL('./fixtures/synthetic-hero.snapshot.json', import.meta.url));
// 1x1 PNG generated for tests (synthetic, no third-party content). Never decoded or rendered here.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

async function cli(args: string[]) {
  try {
    const { stdout, stderr } = await run(process.execPath, [CLI, ...args]);
    return { code: 0, stdout, stderr };
  } catch (error) {
    const e = error as { code: number; stdout: string; stderr: string };
    return { code: e.code, stdout: e.stdout, stderr: e.stderr };
  }
}

const TEMP_NAME = /^wm-figma-(?:import|outside)-[A-Za-z0-9]{6}$/;
const makeTemp = (kind: 'import' | 'outside') => mkdtemp(path.join(tmpdir(), `wm-figma-${kind}-`));
/** Recursive removal only of this suite's own unique temp directories. */
async function removeOwnTemp(target: string) {
  if (!path.isAbsolute(target) || path.dirname(target) !== path.resolve(tmpdir()) || !TEMP_NAME.test(path.basename(target))) {
    throw new Error('Refusing to remove a path that is not an own temp directory');
  }
  await rm(target, { recursive: true, force: true });
}

let dir: string;
beforeEach(async () => { dir = await makeTemp('import'); });
afterEach(async () => { await removeOwnTemp(dir); });

async function snapshotWithImage(asset?: { path: string; origin?: string }, nodeId = '1:9') {
  const s = JSON.parse(await readFile(FIXTURE, 'utf8'));
  s.root.children.push({ id: '1:9', name: 'Foto', type: 'RECTANGLE', styles: { fills: [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: 'h' }] } });
  if (asset) s.assets = [{ nodeId, path: asset.path, origin: asset.origin ?? 'derived-export' }];
  const file = path.join(dir, 'in.snapshot.json');
  await writeFile(file, JSON.stringify(s));
  return file;
}

describe('CLI (real process, Node type stripping)', () => {
  it('converts the synthetic fixture into package + diagnostic', async () => {
    const out = path.join(dir, 'out');
    const r = await cli(['convert', '--input', FIXTURE, '--out', out]);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('generated-unverified');
    const component = JSON.parse(await readFile(path.join(out, 'hero-sintetico.component.json'), 'utf8'));
    expect(parsePocComponent(component).evidence.status).toBe('unverified');
    const diagnostic = JSON.parse(await readFile(path.join(out, 'hero-sintetico.diagnostic.json'), 'utf8'));
    expect(diagnostic.input.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(diagnostic.input.provenance.kind).toBe('synthetic');
    expect(diagnostic.sources).toMatchObject({ elementorTarget: '4.4.2', elementorCommit: 'a4bf8aaca49ab55efa90791063d06ebfb86d33ae' });
  });

  it('refuses to overwrite outputs without --force', async () => {
    const out = path.join(dir, 'out');
    expect((await cli(['convert', '--input', FIXTURE, '--out', out])).code).toBe(0);
    const again = await cli(['convert', '--input', FIXTURE, '--out', out]);
    expect(again.code).toBe(1);
    expect(again.stderr).toMatch(/overwrite/);
    expect((await cli(['convert', '--input', FIXTURE, '--out', out, '--force'])).code).toBe(0);
  });

  it('writes only the diagnostic when conversion is refused', async () => {
    const out = path.join(dir, 'out');
    const r = await cli(['convert', '--input', await snapshotWithImage(), '--out', out]);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('image-media-unresolved');
    await expect(stat(path.join(out, 'hero-sintetico.component.json'))).rejects.toThrow();
    const diagnostic = JSON.parse(await readFile(path.join(out, 'hero-sintetico.diagnostic.json'), 'utf8'));
    expect(diagnostic.status).toBe('refused');
  });

  it('never uses an invalid --id as an output file name', async () => {
    const out = path.join(dir, 'out');
    const r = await cli(['convert', '--input', FIXTURE, '--out', out, '--id', '../evil']);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('invalid-component-id');
    await expect(stat(path.join(dir, 'evil.diagnostic.json'))).rejects.toThrow();
    expect(JSON.parse(await readFile(path.join(out, 'figma-import.diagnostic.json'), 'utf8')).status).toBe('refused');
  });

  it('diagnose prints JSON to stdout and writes nothing', async () => {
    const r = await cli(['diagnose', '--input', FIXTURE]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout).status).toBe('generated-unverified');
  });

  it.each([
    [['diagnose', '--input', 'https://example.test/s.json']],
    [['diagnose', '--input', 'snapshot.txt']],
    [['convert', '--input', 'missing.json']],
    [['diagnose']],
    [['diagnose', '--input', 'x.json', '--unknown']],
  ])('rejects invalid usage %j', async args => {
    expect((await cli(args)).code).toBe(1);
  });

  it('rejects an invalid envelope with exit 1 and field paths', async () => {
    const file = path.join(dir, 'bad.json');
    await writeFile(file, JSON.stringify({ format: 'other' }));
    const r = await cli(['diagnose', '--input', file]);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/format/);
  });

  it('stops reading an oversize snapshot and reports only a fixed boundary message', async () => {
    const file = path.join(dir, 'big.json');
    const text = JSON.stringify({ format: 'SECRET-MARKER' });
    await writeFile(file, text + ' '.repeat(2 * 1024 * 1024));
    const r = await cli(['diagnose', '--input', file]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('invalid input (payload-too-large)');
    expect(r.stderr).not.toContain('SECRET-MARKER');
  });

  it('rejects a BOM-prefixed snapshot at the boundary', async () => {
    const file = path.join(dir, 'bom.json');
    await writeFile(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), await readFile(FIXTURE)]));
    const r = await cli(['diagnose', '--input', file]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('invalid input (invalid-encoding)');
  });
});

describe('readBounded', () => {
  it('returns content up to the limit and throws one byte above it', async () => {
    const file = path.join(dir, 'ten.bin');
    await writeFile(file, Buffer.alloc(10, 1));
    const exact = await open(file, 'r');
    try {
      expect((await readBounded(exact, 10)).byteLength).toBe(10);
    } finally {
      await exact.close();
    }
    const over = await open(file, 'r');
    try {
      await expect(readBounded(over, 9)).rejects.toBeInstanceOf(PayloadBoundaryError);
    } finally {
      await over.close();
    }
  });
});

describe('writeOutputs validates the id before touching the filesystem', () => {
  let fixtureText = '';
  const result = () => convertSnapshot(snapshotSchema.parse(JSON.parse(fixtureText)));
  beforeEach(async () => { fixtureText = await readFile(FIXTURE, 'utf8'); });

  it.each([
    ['../escape'], ['a/b'], ['a\\b'], ['/abs'], ['C:\\abs'], ['C:'], [''], ['x'.repeat(81)], ['Upper'], ['a--b'], ['-a'], ['a.json'],
  ])('rejects id %j and creates nothing', async id => {
    const out = path.join(dir, 'out');
    await expect(writeOutputs(out, result(), id, false)).rejects.toBeInstanceOf(UsageError);
    await expect(stat(out)).rejects.toThrow();
    expect(await readdir(dir)).toEqual([]);
    expect(await readdir(path.dirname(dir))).not.toContain('escape.diagnostic.json');
  });

  it('accepts an 80-character kebab id inside the output directory', async () => {
    const id = `a${'-b'.repeat(39)}0`.slice(0, 80);
    const files = await writeOutputs(path.join(dir, 'out'), result(), id, false);
    expect(path.dirname(files.diagnosticFile)).toBe(path.join(dir, 'out'));
    expect(path.basename(files.componentFile!)).toBe(`${id}.component.json`);
  });
});

describe('local asset inspection (signature and hash only)', () => {
  it('derives the signature from bytes, never decodes, and still refuses e-image', async () => {
    await writeFile(path.join(dir, 'foto.jpg'), PNG);
    const r = await cli(['diagnose', '--input', await snapshotWithImage({ path: 'foto.jpg' })]);
    expect(r.code).toBe(2);
    const d = JSON.parse(r.stdout);
    expect(d.missing.images).toEqual([{ nodeId: '1:9', name: 'Foto', asset: 'signature-hash-inspected', structureValidated: false, pixelsValidated: false, transported: false }]);
    const inspected = d.issues.find((i: { code: string }) => i.code === 'asset-signature-hash-only');
    expect(inspected.severity).toBe('warning');
    expect(inspected.message).toContain('image/png');
    expect(inspected.message).toContain('NOT validated');
    expect(d.issues.map((i: { code: string }) => i.code)).toContain('image-media-unresolved');
    expect(JSON.stringify(d)).not.toMatch(/"verified/);
  });

  it('reports only the limited inspection fields on success', async () => {
    await writeFile(path.join(dir, 'a.png'), PNG);
    expect(await checkAsset(dir, { nodeId: '1:9', path: 'a.png', origin: 'manual' })).toMatchObject({
      ok: true, inspection: 'signature-and-hash-only', signature: 'image/png', bytes: PNG.length, structureValidated: false, pixelsValidated: false,
    });
  });

  it.each([
    ['../escape.png', 'non-canonical-path'],
    ['C:/abs.png', 'non-canonical-path'],
    ['/abs.png', 'non-canonical-path'],
    ['Foto.png', 'non-canonical-path'],
    ['a%2e.png', 'non-canonical-path'],
    ['nul.png', 'non-canonical-path'],
    ['dir/', 'non-canonical-path'],
    ['missing.png', 'not-found'],
  ])('rejects asset path %s', async (assetPath, reason) => {
    expect(await checkAsset(dir, { nodeId: '1:9', path: assetPath, origin: 'manual' })).toMatchObject({ ok: false, reason });
  });

  it('rejects unrecognised signatures (including SVG) and directories', async () => {
    await writeFile(path.join(dir, 'icon.png'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(await checkAsset(dir, { nodeId: '1:9', path: 'icon.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'unrecognised-signature' });
    await writeFile(path.join(dir, 'empty.png'), '');
    expect(await checkAsset(dir, { nodeId: '1:9', path: 'empty.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'empty' });
    expect(await checkAsset(path.dirname(dir), { nodeId: '1:9', path: path.basename(dir).toLowerCase(), origin: 'manual' })).toMatchObject({ ok: false });
  });

  it('rejects assets above 8 MiB during the bounded read', async () => {
    expect(ASSET_LIMITS.maxBytes).toBe(8 * 1024 * 1024);
    await writeFile(path.join(dir, 'big.png'), Buffer.concat([PNG, Buffer.alloc(ASSET_LIMITS.maxBytes + 1 - PNG.length)]));
    expect(await checkAsset(dir, { nodeId: '1:9', path: 'big.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('rejects a directory link (junction on Windows) that escapes the snapshot directory', async () => {
    const outside = await makeTemp('outside');
    const link = path.join(dir, 'sub');
    try {
      await writeFile(path.join(outside, 'secret.png'), PNG);
      await symlink(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
      expect(await checkAsset(dir, { nodeId: '1:9', path: 'sub/secret.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'outside-base-directory' });
    } finally {
      await unlink(link).catch(() => undefined);
      await removeOwnTemp(outside);
    }
  });

  it('rejects a file symlink even when it points inside the directory', async ctx => {
    await writeFile(path.join(dir, 'real.png'), PNG);
    try {
      await symlink(path.join(dir, 'real.png'), path.join(dir, 'link.png'), 'file');
    } catch {
      ctx.skip(); // File symlinks need privileges on this Windows setup: reported as skipped, not passed.
      return;
    }
    expect(await checkAsset(dir, { nodeId: '1:9', path: 'link.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'symlink-refused' });
  });

  it('marks an asset that does not belong to an image node as an error', async () => {
    await writeFile(path.join(dir, 'a.png'), PNG);
    const r = await cli(['diagnose', '--input', await snapshotWithImage({ path: 'a.png' }, '1:3')]);
    expect(JSON.parse(r.stdout).issues.map((i: { code: string }) => i.code)).toContain('asset-unreferenced');
  });

  it('sniffs only PNG, JPEG and WebP leading signatures', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(Buffer.from('ffd8ffe0', 'hex'))).toBe('image/jpeg');
    expect(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('image/webp');
    expect(sniffImage(Buffer.from('GIF89a'))).toBeUndefined();
  });
});
