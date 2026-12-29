// Rebuilds data/*.json.gz. Run `pnpm --filter @nest-dev-mcp/docs-index refresh`, then the tests.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chunkPage } from './chunk.js';

const REPO = 'https://github.com/nestjs/docs.nestjs.com.git';

// 10 and 11 are the last commits before the docs moved on to the next major.
// To update the docs of the current major, change its commit.
const COMMITS = {
  10: '4ba0026c88bcdf1eefdb5c9e861918464a4e9330',
  11: 'c3bd41dd3f57bbf93f8902890801ba94602391ff',
  12: '544533bd738f2ccc9aea3cba9b6a2f44551de2e7',
};

const data = fileURLToPath(new URL('../data/', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'nest-dev-mcp-docs-'));
const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });

try {
  git('init', '--quiet');
  git('config', 'core.autocrlf', 'false');
  git('remote', 'add', 'origin', REPO);
  git('sparse-checkout', 'set', '--no-cone', '/content/**/*.md', '/LICENSE');
  for (const [major, commit] of Object.entries(COMMITS)) {
    git('fetch', '--quiet', '--depth=1', '--filter=blob:none', 'origin', commit);
    git('checkout', '--quiet', '--force', commit);
    const content = join(dir, 'content');
    const sections = readdirSync(content, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => file.endsWith('.md'))
      .sort()
      .flatMap((file) => chunkPage(file, readFileSync(join(content, file), 'utf8')));
    const file = gzipSync(JSON.stringify({ commit, sections }), { level: 9 });
    writeFileSync(join(data, `nest-${major}.json.gz`), file);
    console.log(
      `NestJS ${major}: ${sections.length} sections, ${Math.round(file.length / 1024)} kB`,
    );
  }
  // The docs are MIT licensed. Their notice must travel with the text.
  writeFileSync(join(data, 'LICENSE'), readFileSync(join(dir, 'LICENSE')));
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
