import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { call, connect, root } from './client.js';

const install = (version: string) =>
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ dependencies: { '@nestjs/core': version } }),
  );

it.each([
  ['^10.0.0', 'NestJS 10 docs.', 'https://docs.nestjs.com/v10/techniques/configuration'],
  ['^11.0.0', 'NestJS 11 docs.', 'https://docs.nestjs.com/v11/techniques/configuration'],
  ['^12.0.0', 'NestJS 12 docs.', 'https://docs.nestjs.com/application/configuration'],
  ['^9.0.0', 'There are none for version 9.', 'https://docs.nestjs.com/application/'],
  ['latest', 'The installed version is unknown.', 'https://docs.nestjs.com/application/'],
])('searches the docs that fit @nestjs/core %s', async (range, intro, url) => {
  install(range);
  await connect(root);
  const { text } = await call('search_docs', { query: 'ConfigModule envFilePath' });
  expect(text.split('\n')[0]).toContain(intro);
  expect(text).toContain(url);
});

it('can look at another version, and explains an empty result', async () => {
  install('^11.0.0');
  await connect(root);
  const upgrade = await call('search_docs', { query: 'migration guide', version: 12, limit: 1 });
  expect(upgrade.text).toMatch(/^NestJS 12 docs/);
  expect(upgrade.text.match(/^https:/gm)).toHaveLength(1);
  expect((await call('search_docs', { query: 'xyzzyqwert' })).text).toContain('Nothing matches');
});
