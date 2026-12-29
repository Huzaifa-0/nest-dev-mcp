import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// The workspace packages are private, so the published files must not need them.
it('ships everything in one package', () => {
  const dist = new URL('../dist/', import.meta.url);
  for (const file of readdirSync(dist)) {
    expect(readFileSync(new URL(file, dist), 'utf8'), file).not.toMatch(/['"]@nest-dev-mcp\//);
  }
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  expect(Object.keys(pkg.dependencies).join()).not.toContain('@nest-dev-mcp');
});
