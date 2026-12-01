import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile, copyFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parsePocComponent } from '@webmaster/contracts';
import { checkAsset, sniffImage } from './assets.ts';

const run = promisify(execFile);
const CLI = fileURLToPath(new URL('./cli.ts', import.meta.url));
const FIXTURE = fileURLToPath(new URL('./fixtures/synthetic-hero.snapshot.json', import.meta.url));
// 1x1 PNG generated for tests (synthetic, no third-party content).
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

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'wm-figma-import-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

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
});

describe('local asset verification', () => {
  it('derives MIME and hash from bytes, yet still refuses e-image without WordPress media', async () => {
    await writeFile(path.join(dir, 'foto.jpg'), PNG);
    const r = await cli(['diagnose', '--input', await snapshotWithImage({ path: 'foto.jpg' })]);
    expect(r.code).toBe(2);
    const d = JSON.parse(r.stdout);
    expect(d.missing.images).toEqual([{ nodeId: '1:9', name: 'Foto', asset: 'verified-not-transported' }]);
    const verified = d.issues.find((i: { code: string }) => i.code === 'asset-verified');
    expect(verified.message).toContain('image/png');
    expect(d.issues.map((i: { code: string }) => i.code)).toContain('image-media-unresolved');
  });

  it.each([
    ['../escape.png', 'unsafe-path'],
    ['C:/abs.png', 'unsafe-path'],
    ['missing.png', 'not-found'],
  ])('rejects asset path %s', async (assetPath, reason) => {
    const r = await checkAsset(dir, { nodeId: '1:9', path: assetPath, origin: 'manual' });
    expect(r).toMatchObject({ ok: false, reason });
  });

  it('rejects SVG/unknown bytes and directories', async () => {
    await writeFile(path.join(dir, 'icon.png'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect(await checkAsset(dir, { nodeId: '1:9', path: 'icon.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'unsupported-format' });
    expect(await checkAsset(path.dirname(dir), { nodeId: '1:9', path: path.basename(dir), origin: 'manual' })).toMatchObject({ ok: false, reason: 'not-a-regular-file' });
  });

  it('rejects symlinks that escape the snapshot directory', async ctx => {
    const outside = await mkdtemp(path.join(tmpdir(), 'wm-figma-outside-'));
    try {
      await writeFile(path.join(outside, 'secret.png'), PNG);
      try {
        await symlink(path.join(outside, 'secret.png'), path.join(dir, 'link.png'));
      } catch {
        ctx.skip(); // Symlink creation needs privileges on some Windows setups: reported as skipped, not passed.
        return;
      }
      expect(await checkAsset(dir, { nodeId: '1:9', path: 'link.png', origin: 'manual' })).toMatchObject({ ok: false, reason: 'outside-base-directory' });
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('marks an asset that does not belong to an image node as an error', async () => {
    await copyFile(FIXTURE, path.join(dir, 'unused.json'));
    await writeFile(path.join(dir, 'a.png'), PNG);
    const r = await cli(['diagnose', '--input', await snapshotWithImage({ path: 'a.png' }, '1:3')]);
    expect(JSON.parse(r.stdout).issues.map((i: { code: string }) => i.code)).toContain('asset-unreferenced');
  });

  it('sniffs only PNG, JPEG and WebP signatures', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(Buffer.from('ffd8ffe0', 'hex'))).toBe('image/jpeg');
    expect(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('image/webp');
    expect(sniffImage(Buffer.from('GIF89a'))).toBeUndefined();
  });
});
