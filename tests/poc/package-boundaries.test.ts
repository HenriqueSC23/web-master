import { link, lstat, mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readBounded } from '../../packages/figma-import/src/bounded-read.ts';
import { loadAndConvert, UsageError, writeOutputs } from '../../packages/figma-import/src/run.ts';
import type { ConvertResult } from '../../packages/figma-import/src/convert.ts';

const FIXTURE = fileURLToPath(new URL('../../packages/figma-import/src/fixtures/synthetic-hero.snapshot.json', import.meta.url));
const MARKER = 'owned synthetic QA sentinel; never a client file';
let dir: string;
let tempParent: string;
let result: ConvertResult;
let refused: ConvertResult;

beforeEach(async () => {
  tempParent = await realpath(tmpdir());
  dir = await mkdtemp(path.join(tempParent, 'wm-poc-qa-'));
  result = await loadAndConvert(FIXTURE);
  if (!result.component) throw new Error('The existing synthetic fixture must generate a component');
  const unsupported = JSON.parse(await readFile(FIXTURE, 'utf8'));
  unsupported.mobile = { kind: 'frame', nodeId: unsupported.root.id };
  const refusedInput = path.join(dir, 'unsupported.snapshot.json');
  await writeFile(refusedInput, JSON.stringify(unsupported));
  refused = await loadAndConvert(refusedInput);
  if (refused.component || refused.diagnostic.status !== 'refused') throw new Error('Expected the concrete converter to refuse mobile frame conversion');
});

afterEach(async () => {
  if (!dir) return;
  // Validate the absolute target before recursive Windows cleanup. Remove only our own root.
  if (!path.isAbsolute(dir) || path.dirname(dir) !== tempParent || !/^wm-poc-qa-[A-Za-z0-9]{6}$/.test(path.basename(dir)) ||
      (await lstat(dir)).isSymbolicLink() || await realpath(dir) !== dir) {
    throw new Error('Refusing cleanup outside the owned QA temporary directory');
  }
  await rm(dir, { recursive: true, force: true });
});

describe('concrete local package I/O', () => {
  it('stops the real file handle at maxBytes + 1 instead of reading the remainder', async () => {
    const limit = 64 * 1024;
    const input = path.join(dir, 'oversize.bin');
    const bytes = Buffer.alloc(limit + 3, 0);
    bytes[limit + 1] = 73;
    await writeFile(input, bytes);
    const handle = await open(input, 'r');
    try {
      await expect(readBounded(handle, limit)).rejects.toMatchObject({ code: 'payload-too-large' });
      const next = Buffer.alloc(1);
      expect((await handle.read(next, 0, 1, null)).bytesRead).toBe(1);
      expect(next[0]).toBe(73);
    } finally {
      await handle.close();
    }
  });

  it('rejects a directory named .json through the real input API', async () => {
    const input = path.join(dir, 'directory.json');
    await mkdir(input);
    await expect(loadAndConvert(input)).rejects.toBeInstanceOf(UsageError);
  });

  it('preserves both existing files when a non-forced attempt is refused', async () => {
    const out = path.join(dir, 'out');
    const files = await writeOutputs(out, result, 'qa-hero', false);
    const before = await Promise.all([readFile(files.diagnosticFile), readFile(files.componentFile!)]);
    await expect(writeOutputs(out, refused, 'qa-hero', false)).rejects.toBeInstanceOf(UsageError);
    expect(await Promise.all([readFile(files.diagnosticFile), readFile(files.componentFile!)])).toEqual(before);
  });
});

describe('Q07: forced output must preserve files reached by an alias', () => {
  let observed: string;
  beforeEach(async () => {
    const out = path.join(dir, 'out');
    await mkdir(out);
    const outside = path.join(dir, 'outside-output.txt');
    await writeFile(outside, MARKER);
    // Hard links work without symlink privilege on this Windows. Both paths are test-owned.
    await link(outside, path.join(out, 'qa-hero.component.json'));
    await writeOutputs(out, result, 'qa-hero', true).catch(() => undefined);
    observed = await readFile(outside, 'utf8');
  });

  // Expected failure = a reproduced open issue, NOT an approved safety property.
  // Setup/reproduction happens in beforeEach so an unrelated setup error cannot count as expected.
  it.fails('does not truncate an unrelated hard-linked file with --force', () => {
    expect(observed).toBe(MARKER);
  });
});

describe('Q08: refusal must not leave a stale component beside its new diagnostic', () => {
  let mixedPair: boolean;
  beforeEach(async () => {
    const out = path.join(dir, 'out');
    const files = await writeOutputs(out, result, 'qa-hero', false);
    await writeOutputs(out, refused, 'qa-hero', true).catch(() => undefined);
    const diagnostic = JSON.parse(await readFile(files.diagnosticFile, 'utf8'));
    const hasComponent = await lstat(files.componentFile!).then(() => true, () => false);
    mixedPair = diagnostic.status === 'refused' && hasComponent;
  });

  it.fails('does not present an old successful component as output of a refused run', () => {
    expect(mixedPair).toBe(false);
  });
});
