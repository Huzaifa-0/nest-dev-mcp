// The published package holds all workspace packages. tsup bundles their code, this copies their files.
import { cpSync, rmSync } from 'node:fs';
import { URL } from 'node:url';

const at = (path) => new URL(path, import.meta.url);
for (const path of ['dist', 'data', 'resources'])
  rmSync(at(path), { recursive: true, force: true });
for (const file of ['README.md', 'LICENSE']) cpSync(at(`../../${file}`), at(file));
cpSync(at('../docs-index/data'), at('data'), { recursive: true });
for (const path of ['guidelines', 'skills']) {
  cpSync(at(`../resources/${path}`), at(`resources/${path}`), { recursive: true });
}
