import { link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convertSnapshot, type ConvertResult } from './convert.ts';
import { loadAndConvert, UsageError, writeOutputs } from './run.ts';
import { snapshotSchema } from './snapshot.ts';

const FIXTURE = fileURLToPath(new URL('./fixtures/synthetic-hero.snapshot.json', import.meta.url));
const ID = 'safe-hero';
const SENTINEL = 'SYNTHETIC test-owned file: preserve these bytes';
let parent: string;
let dir: string;
let result: ConvertResult;
let refused: ConvertResult;
const names = ['component', 'diagnostic'] as const;
const outputPath = (out: string, kind: typeof names[number]) => path.join(out, `${ID}.${kind}.json`);

beforeEach(async () => {
  parent = await realpath(tmpdir());
  dir = await mkdtemp(path.join(parent, 'wm-figma-outputs-'));
  result = await loadAndConvert(FIXTURE);
  const input = JSON.parse(await readFile(FIXTURE, 'utf8'));
  input.mobile = { kind: 'frame', nodeId: '2:1' };
  refused = convertSnapshot(snapshotSchema.parse(input));
  if (!result.component || refused.component) throw new Error('Invalid synthetic test setup');
});

afterEach(async () => {
  // Resolve and constrain the absolute Windows cleanup target before recursive removal.
  if (!path.isAbsolute(dir) || path.dirname(dir) !== parent || !/^wm-figma-outputs-[A-Za-z0-9]{6}$/.test(path.basename(dir)) ||
      (await lstat(dir)).isSymbolicLink() || await realpath(dir) !== dir) {
    throw new Error('Refusing to remove a directory not created by this suite');
  }
  await rm(dir, { recursive: true, force: true });
});

describe('forced output preserves aliased files and preflights the complete pair', () => {
  it.each(names)('rejects a hard-linked %s without changing either existing output or its alias', async kind => {
    const out = path.join(dir, 'out');
    await mkdir(out);
    const outside = path.join(dir, 'outside-sentinel.txt');
    await writeFile(outside, SENTINEL);
    await link(outside, outputPath(out, kind));
    const other = kind === 'component' ? 'diagnostic' : 'component';
    await writeFile(outputPath(out, other), 'existing regular output');
    const before = await Promise.all(names.map(name => readFile(outputPath(out, name))));

    await expect(writeOutputs(out, result, ID, true)).rejects.toBeInstanceOf(UsageError);
    expect(await readFile(outside, 'utf8')).toBe(SENTINEL);
    expect(await Promise.all(names.map(name => readFile(outputPath(out, name))))).toEqual(before);
    expect((await lstat(outside)).nlink).toBe(2);
    expect((await readdir(out)).sort()).toEqual(names.map(name => `${ID}.${name}.json`).sort());
  });

  it('replaces regular single-link outputs and leaves no temporary entries', async () => {
    const out = path.join(dir, 'out');
    await writeOutputs(out, result, ID, false);
    const replacement = structuredClone(result);
    replacement.component!.name = 'Updated synthetic section';
    replacement.diagnostic.issues.push({ code: 'synthetic-note', severity: 'info', message: 'New run' });
    const files = await writeOutputs(out, replacement, ID, true);
    expect(JSON.parse(await readFile(files.componentFile!, 'utf8'))).toEqual(replacement.component);
    expect(JSON.parse(await readFile(files.diagnosticFile, 'utf8'))).toEqual(replacement.diagnostic);
    for (const name of names) expect((await lstat(outputPath(out, name))).nlink).toBe(1);
    expect((await readdir(out)).sort()).toEqual(names.map(name => `${ID}.${name}.json`).sort());
  });

  it('rejects a directory at the component output name before touching the diagnostic', async () => {
    const out = path.join(dir, 'out');
    await mkdir(outputPath(out, 'component'), { recursive: true });
    await writeFile(outputPath(out, 'diagnostic'), SENTINEL);
    await expect(writeOutputs(out, result, ID, true)).rejects.toBeInstanceOf(UsageError);
    expect(await readFile(outputPath(out, 'diagnostic'), 'utf8')).toBe(SENTINEL);
  });

  it('rejects a file symlink without following or replacing it', async ctx => {
    const out = path.join(dir, 'out');
    await mkdir(out);
    const outside = path.join(dir, 'outside-sentinel.txt');
    await writeFile(outside, SENTINEL);
    try {
      await symlink(outside, outputPath(out, 'component'), 'file');
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOTSUP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      ctx.skip(); // Reported as skipped when Windows file-symlink privilege is unavailable.
      return;
    }
    await expect(writeOutputs(out, result, ID, true)).rejects.toBeInstanceOf(UsageError);
    expect(await readFile(outside, 'utf8')).toBe(SENTINEL);
    expect((await lstat(outputPath(out, 'component'))).isSymbolicLink()).toBe(true);
    await expect(lstat(outputPath(out, 'diagnostic'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('a refused conversion cannot publish a new diagnostic beside a stale component', () => {
  it.each([
    { force: false, diagnosticExists: false },
    { force: true, diagnosticExists: false },
    { force: false, diagnosticExists: true },
    { force: true, diagnosticExists: true },
  ])('preserves outputs with $force force and diagnosticExists=$diagnosticExists', async ({ force, diagnosticExists }) => {
    const out = path.join(dir, 'out');
    await mkdir(out);
    const componentText = `${JSON.stringify(result.component)}\n`;
    await writeFile(outputPath(out, 'component'), componentText);
    const diagnosticText = `${JSON.stringify(result.diagnostic)}\n`;
    if (diagnosticExists) await writeFile(outputPath(out, 'diagnostic'), diagnosticText);

    await expect(writeOutputs(out, refused, ID, force)).rejects.toThrow('existing component');
    expect(await readFile(outputPath(out, 'component'), 'utf8')).toBe(componentText);
    if (diagnosticExists) expect(await readFile(outputPath(out, 'diagnostic'), 'utf8')).toBe(diagnosticText);
    else await expect(lstat(outputPath(out, 'diagnostic'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('can force a new refusal diagnostic when no old component exists', async () => {
    const out = path.join(dir, 'out');
    await writeOutputs(out, refused, ID, false);
    const files = await writeOutputs(out, refused, ID, true);
    expect(JSON.parse(await readFile(files.diagnosticFile, 'utf8')).status).toBe('refused');
    expect(files.componentFile).toBeUndefined();
    await expect(lstat(outputPath(out, 'component'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('output directory aliases are refused before creating files or descendants', () => {
  it.each(['', 'new-child'])('rejects a directory junction/symlink with suffix %j', async suffix => {
    const outside = path.join(dir, 'outside');
    const alias = path.join(dir, 'alias');
    await mkdir(outside);
    await writeFile(path.join(outside, 'sentinel.txt'), SENTINEL);
    await symlink(outside, alias, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(writeOutputs(path.join(alias, suffix), result, ID, true)).rejects.toBeInstanceOf(UsageError);
    expect(await readdir(outside)).toEqual(['sentinel.txt']);
    expect(await readFile(path.join(outside, 'sentinel.txt'), 'utf8')).toBe(SENTINEL);
  });
});
