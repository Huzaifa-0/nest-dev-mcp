#!/usr/bin/env node
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { install, update } from './install.js';

const HELP = `Usage: nest-boost <command>

  install [--yes]   Choose agents and features, then write their files
  update            Refresh generated files from nest-boost.json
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
    const { serve } = await import('@nest-boost/mcp');
    serve(resolve(folder ?? root));
    return;
  }

  let result;
  if (command === 'install') result = await install(root, { yes: values.yes });
  else if (command === 'update') result = await update(root);
  else throw new Error(`Unknown command "${command}"\n\n${HELP}`);

  for (const file of result.changed) console.log(`updated ${file}`);
  if (result.changed.length === 0) console.log('Already up to date.');
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
}

main().catch((error: unknown) => {
  console.error(`nest-boost: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
