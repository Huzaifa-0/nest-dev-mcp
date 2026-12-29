import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { call, connect, root } from './client.js';

const rule = { glob: 'src/**/*.service.ts', title: 'Transactions', note: 'Services open them.' };

it('records a rule and updates the index', async () => {
  await connect(root);
  const { text, isError } = await call('record_rule', rule);
  expect({ text, isError }).toEqual({
    text: 'Saved to .ai/rules/transactions.md.',
    isError: false,
  });
  expect(readFileSync(join(root, '.ai/rules/transactions.md'), 'utf8')).toContain(rule.note);
  expect(readFileSync(join(root, '.ai/rules/index.md'), 'utf8')).toContain(
    '`src/**/*.service.ts`: [Transactions](transactions.md)',
  );
  expect((await call('record_rule', { ...rule, glob: '../other/**' })).isError).toBe(true);
});

it('does not exist when rules are turned off', async () => {
  writeFileSync(join(root, 'nest-dev-mcp.json'), '{"agents":[],"rules":false}');
  const client = await connect(root);
  const names = (await client.listTools()).tools.map((t) => t.name);
  expect(names).toContain('list_routes');
  expect(names).not.toContain('record_rule');
});
