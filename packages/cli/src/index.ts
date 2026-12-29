#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { install, update } from './install.js';

const HELP = `Usage: nest-dev-mcp <command>

  install [--yes]   Choose agents and features, then write their files
  update            Refresh generated files from nest-dev-mcp.json
  doctor            Check the setup and explain what is wrong
  mcp [folder]      Start the MCP server on stdio (agents run this)
`;

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      yes: { type: 'boolean', short: 'y', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [command, folder] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return;
  }

  const root = process.cwd();
  if (command === 'mcp') {
    const { serve } = await import('@nest-dev-mcp/mcp');
    serve(resolve(folder ?? root));
    return;
  }

  if (command === 'doctor') {
    const { doctor } = await import('./doctor.js');
    for await (const { status, text } of doctor(root)) {
      console.log(`${{ ok: 'ok   ', warn: 'warn ', fail: 'FAIL ' }[status]} ${text}`);
      if (status === 'fail') process.exitCode = 1;
    }
    return;
  }

  let result: Awaited<ReturnType<typeof install>>;
  if (command === 'install') result = await install(root, { yes: values.yes });
  else if (command === 'update') result = await update(root);
  else throw new Error(`Unknown command "${command}"\n\n${HELP}`);

  for (const file of result.changed) console.log(`updated ${file}`);
  if (result.changed.length === 0) console.log('Already up to date.');
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  if (result.tip) console.log(`tip: ${result.tip}`);
}

main().catch((error: unknown) => {
  console.error(`nest-dev-mcp: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
