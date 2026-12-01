import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkAsset, type AssetCheck } from './assets.ts';
import { convertSnapshot, type ConvertResult } from './convert.ts';
import { LIMITS, parseSnapshotBytes, SnapshotInputError } from './snapshot.ts';

export class UsageError extends Error {}

const looksLikeUrl = (value: string) => /^[a-z][a-z0-9+.-]*:\/\//i.test(value) || value.startsWith('//') || value.startsWith('\\\\');

/** Reads an explicitly provided local JSON snapshot and verifies its referenced local assets. */
export async function loadAndConvert(inputPath: string, componentId?: string): Promise<ConvertResult> {
  if (looksLikeUrl(inputPath)) throw new UsageError('Only local file paths are accepted; URLs and network shares are refused');
  if (path.extname(inputPath).toLowerCase() !== '.json') throw new UsageError('Input must be a .json file');
  const resolved = path.resolve(inputPath);
  const info = await stat(resolved).catch(() => undefined);
  if (!info?.isFile()) throw new UsageError(`Input file not found: ${inputPath}`);
  if (info.size > LIMITS.maxBytes) throw new SnapshotInputError(`Snapshot exceeds ${LIMITS.maxBytes} bytes`);
  const bytes = await readFile(resolved);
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

/** Writes outputs without overwriting unless forced. A refused conversion never writes a component. */
export async function writeOutputs(outDir: string, result: ConvertResult, id: string, force: boolean) {
  if (looksLikeUrl(outDir)) throw new UsageError('Output must be a local directory');
  const dir = path.resolve(outDir);
  await mkdir(dir, { recursive: true });
  const diagnosticFile = path.join(dir, `${id}.diagnostic.json`);
  const componentFile = path.join(dir, `${id}.component.json`);
  const targets = result.component ? [diagnosticFile, componentFile] : [diagnosticFile];
  if (!force) {
    for (const file of targets) if (await exists(file)) throw new UsageError(`Refusing to overwrite ${file}; use --force`);
  }
  const flag = force ? 'w' : 'wx';
  await writeFile(diagnosticFile, `${JSON.stringify(result.diagnostic, null, 2)}\n`, { flag });
  if (result.component) await writeFile(componentFile, `${JSON.stringify(result.component, null, 2)}\n`, { flag });
  return { diagnosticFile, componentFile: result.component ? componentFile : undefined };
}
