import { createHash } from 'node:crypto';
import { lstat, mkdir, open, writeFile } from 'node:fs/promises';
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

async function exists(file: string) {
  return lstat(file).then(() => true, () => false);
}

/**
 * Writes outputs without overwriting unless forced. A refused conversion never writes a
 * component. The id is validated here, before any directory or file is created, so callers
 * other than the CLI cannot turn it into a path.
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
  await mkdir(dir, { recursive: true });
  const targets = result.component ? [diagnosticFile, componentFile] : [diagnosticFile];
  if (!force) {
    for (const file of targets) if (await exists(file)) throw new UsageError(`Refusing to overwrite ${path.basename(file)}; use --force`);
  }
  const flag = force ? 'w' : 'wx';
  await writeFile(diagnosticFile, `${JSON.stringify(result.diagnostic, null, 2)}\n`, { flag });
  if (result.component) await writeFile(componentFile, `${JSON.stringify(result.component, null, 2)}\n`, { flag });
  return { diagnosticFile, componentFile: result.component ? componentFile : undefined };
}
