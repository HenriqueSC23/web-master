import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { link, lstat, mkdir, open, realpath, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { checkAsset, type AssetCheck } from './assets.ts';
import { readBounded } from './bounded-read.ts';
import { convertSnapshot, type ConvertResult } from './convert.ts';
import { LIMITS, parseSnapshotBytes } from './snapshot.ts';

export class UsageError extends Error {}

export const COMPONENT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isComponentId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 80 && COMPONENT_ID.test(id);

const looksLikeUrl = (value: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(value) || value.startsWith('//') || value.startsWith('\\\\');

/**
 * Reads an explicitly provided local JSON snapshot through one file handle, stopping
 * at LIMITS.maxBytes + 1 bytes, then verifies its referenced local assets.
 */
export async function loadAndConvert(inputPath: string, componentId?: string): Promise<ConvertResult> {
  if (looksLikeUrl(inputPath)) throw new UsageError('Only local file paths are accepted; URLs and network shares are refused');
  if (path.extname(inputPath).toLowerCase() !== '.json') throw new UsageError('Input must be a .json file');
  const resolved = path.resolve(inputPath);
  const handle = await open(resolved, 'r').catch(() => undefined);
  if (!handle) throw new UsageError('Input file not found or not readable');
  let bytes: Uint8Array;
  try {
    if (!(await handle.stat()).isFile()) throw new UsageError('Input must be a regular file');
    bytes = await readBounded(handle, LIMITS.maxBytes);
  } finally {
    await handle.close();
  }
  const { snapshot, nodes, depth } = parseSnapshotBytes(bytes);
  const baseDir = path.dirname(resolved);
  const assetChecks: AssetCheck[] = [];
  for (const entry of snapshot.assets) assetChecks.push(await checkAsset(baseDir, entry));
  return convertSnapshot(snapshot, {
    componentId,
    assetChecks,
    input: { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength, nodes, depth },
  });
}

async function fileState(file: string): Promise<Stats | undefined> {
  try {
    return await lstat(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new UsageError(`Cannot inspect output path ${path.basename(file)}`);
  }
}

async function canonicalDirectory(dir: string): Promise<Stats> {
  const info = await fileState(dir);
  if (!info?.isDirectory() || info.isSymbolicLink() || await realpath(dir) !== dir) {
    throw new UsageError('Output directory must be a canonical local directory without symlinks or junctions');
  }
  return info;
}

async function prepareDirectory(dir: string): Promise<Stats> {
  // Check the nearest existing ancestor before mkdir, so aliases do not create directories elsewhere.
  let ancestor = dir;
  while (!(await fileState(ancestor))) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw new UsageError('Output directory has no readable ancestor');
    ancestor = parent;
  }
  await canonicalDirectory(ancestor);
  await mkdir(dir, { recursive: true });
  return canonicalDirectory(dir);
}

function sameFile(before: Stats | undefined, after: Stats | undefined): boolean {
  if (!before || !after) return before === after;
  return before.dev === after.dev && before.ino === after.ino && before.size === after.size &&
    before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs && before.nlink === after.nlink;
}

function assertSafeFile(file: string, info: Stats | undefined) {
  if (info && (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)) {
    throw new UsageError(`Refusing unsafe output ${path.basename(file)}; expected a regular file with one link`);
  }
}

/**
 * Preflights both output names before writing. Refusal with an existing component fails
 * without changing either file; --force never deletes the stale component. Existing outputs
 * must be regular, single-link files. Bytes go to exclusive temporary files, then each file
 * is published by rename (forced replacement) or an exclusive hard link (new output).
 * This is not a multi-file transaction or protection against hostile concurrent filesystem
 * changes. No existing destination inode is opened for truncation.
 */
export async function writeOutputs(outDir: string, result: ConvertResult, id: string, force: boolean) {
  if (!isComponentId(id)) throw new UsageError('Output id must be kebab-case [a-z0-9-], 1 to 80 characters');
  if (looksLikeUrl(outDir)) throw new UsageError('Output must be a local directory');
  const dir = path.resolve(outDir);
  const diagnosticFile = path.join(dir, `${id}.diagnostic.json`);
  const componentFile = path.join(dir, `${id}.component.json`);
  for (const file of [diagnosticFile, componentFile]) {
    if (path.dirname(file) !== dir) throw new UsageError('Output file would escape the output directory');
  }

  // Serialize everything before creating paths or publishing either artifact.
  const outputs = [
    ...(result.component ? [{ file: componentFile, text: `${JSON.stringify(result.component, null, 2)}\n` }] : []),
    { file: diagnosticFile, text: `${JSON.stringify(result.diagnostic, null, 2)}\n` },
  ];
  const dirIdentity = await prepareDirectory(dir);
  const originals = new Map<string, Stats | undefined>();
  for (const file of [diagnosticFile, componentFile]) {
    const info = await fileState(file);
    assertSafeFile(file, info);
    originals.set(file, info);
  }
  if (!result.component && originals.get(componentFile)) {
    throw new UsageError('Refused conversion has an existing component; choose another output id or directory');
  }
  for (const { file } of outputs) {
    if (!force && originals.get(file)) throw new UsageError(`Refusing to overwrite ${path.basename(file)}; use --force`);
  }

  const staged: Array<{ file: string; target: string; identity: Stats }> = [];
  try {
    for (const { file, text } of outputs) {
      const temp = path.join(dir, `.${path.basename(file)}.${randomUUID()}.tmp`);
      const handle = await open(temp, 'wx', 0o600);
      try {
        staged.push({ file: temp, target: file, identity: await handle.stat() });
        await handle.writeFile(text, 'utf8');
      } finally {
        await handle.close();
      }
    }
    const currentDir = await canonicalDirectory(dir);
    if (currentDir.dev !== dirIdentity.dev || currentDir.ino !== dirIdentity.ino) {
      throw new UsageError('Output directory changed while preparing files');
    }
    // Validate the complete pair again before replacing the first destination.
    for (const [file, original] of originals) {
      const current = await fileState(file);
      assertSafeFile(file, current);
      if (!sameFile(original, current)) throw new UsageError('Output changed while preparing files; retry with a fresh directory');
    }
    for (const item of staged) {
      const publishingDir = await canonicalDirectory(dir);
      if (publishingDir.dev !== dirIdentity.dev || publishingDir.ino !== dirIdentity.ino) {
        throw new UsageError('Output directory changed before publication');
      }
      const current = await fileState(item.target);
      assertSafeFile(item.target, current);
      if (!sameFile(originals.get(item.target), current)) throw new UsageError('Output changed before publication');
      if (!result.component && await fileState(componentFile)) throw new UsageError('Refused conversion has an existing component');
      if (current && force) {
        // Replace the directory entry; never truncate a possibly aliased destination inode.
        await rename(item.file, item.target);
      } else {
        // Unlike rename, link fails if a new destination appeared after the preflight.
        await link(item.file, item.target);
      }
    }
  } finally {
    // Remove only temporary entries that still refer to the inode this invocation created.
    for (const item of staged) {
      const current = await fileState(item.file);
      if (current?.isFile() && !current.isSymbolicLink() && current.dev === item.identity.dev && current.ino === item.identity.ino) {
        await unlink(item.file);
      }
    }
  }
  return { diagnosticFile, componentFile: result.component ? componentFile : undefined };
}
