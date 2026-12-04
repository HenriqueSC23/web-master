#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { PayloadBoundaryError } from '@webmaster/contracts';
import { isComponentId, loadAndConvert, UsageError, writeOutputs } from './run.ts';
import { SnapshotInputError } from './snapshot.ts';

const USAGE = `Usage:
  node src/cli.ts diagnose --input <snapshot.json> [--id <kebab-id>]
  node src/cli.ts convert  --input <snapshot.json> --out <dir> [--id <kebab-id>] [--force]

Reads only the local JSON file given and the local assets it references.
--force replaces only regular single-link outputs. A refused run with an existing component needs a new output id/directory.
Exit codes: 0 generated (unverified) / diagnosis without errors; 2 refused with diagnostic; 1 invalid usage or input.`;

export async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        input: { type: 'string' },
        out: { type: 'string' },
        id: { type: 'string' },
        force: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n${USAGE}\n`);
    return 1;
  }
  const { values, positionals } = parsed;
  const command = positionals[0];
  if (values.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (positionals.length !== 1 || (command !== 'diagnose' && command !== 'convert') || !values.input || (command === 'convert' && !values.out)) {
    process.stderr.write(`${USAGE}\n`);
    return 1;
  }
  try {
    const result = await loadAndConvert(values.input, values.id);
    const { counts, status } = result.diagnostic;
    if (command === 'diagnose') {
      process.stdout.write(`${JSON.stringify(result.diagnostic, null, 2)}\n`);
      return counts.errors > 0 ? 2 : 0;
    }
    const id = result.diagnostic.componentId;
    const files = await writeOutputs(values.out!, result, isComponentId(id) ? id : 'figma-import', values.force);
    process.stdout.write(`${status}: ${counts.errors} errors, ${counts.warnings} warnings, ${counts.info} info\n`);
    process.stdout.write(`diagnostic: ${files.diagnosticFile}\n`);
    if (files.componentFile) process.stdout.write(`component (evidence unverified; not executed in Elementor): ${files.componentFile}\n`);
    for (const issue of result.diagnostic.issues.filter(i => i.severity === 'error')) {
      process.stderr.write(`error ${issue.code}${issue.nodeId ? ` [${issue.nodeId}]` : ''}: ${issue.message}\n`);
    }
    return files.componentFile ? 0 : 2;
  } catch (error) {
    if (error instanceof PayloadBoundaryError) {
      // Fixed message and code only; the JSON pointer may contain payload keys and is not echoed.
      process.stderr.write(`invalid input (${error.code}): ${error.message}\n`);
      return 1;
    }
    if (error instanceof SnapshotInputError) {
      process.stderr.write(`invalid input: ${error.message}\n${error.issues.map(i => `  - ${i}`).join('\n')}\n`);
      return 1;
    }
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

const invoked = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === invoked) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; });
}
