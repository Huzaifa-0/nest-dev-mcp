import { existsSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type Document, isMap, parseDocument } from 'yaml';
import { type FileChange, readText, toLf } from './files.js';
import { upsertBlock } from './marker-block.js';

export const RULES_DIR = '.ai/rules';
const INDEX = 'index.md';

interface Rule {
  file: string;
  title: string;
  paths: string[];
}

function splitRule(text: string): { yaml: string; body: string } {
  const lf = toLf(text).replace(/^\uFEFF/, '');
  const match = /^---\n(?:([\s\S]*?)\n)?---(?:\n|$)/.exec(lf);
  return { yaml: match?.[1] ?? '', body: lf.slice(match?.[0].length ?? 0) };
}

/** `head` is the frontmatter, `body` everything after it. */
function parseRule(text: string): { head: Document; paths: string[]; body: string } {
  const { yaml, body } = splitRule(text);
  const head: Document = parseDocument(yaml);
  if (head.errors[0]) throw new Error(`invalid frontmatter: ${head.errors[0].message}`);
  if (head.contents !== null && !isMap(head.contents)) {
    throw new Error('invalid frontmatter: expected "key: value" lines');
  }
  const value = (head.toJS() as { paths?: unknown } | null)?.paths;
  const paths = (Array.isArray(value) ? value : [value]).filter((p) => typeof p === 'string');
  return { head, paths, body };
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Rules without `paths` apply to every file. Files that cannot be read are reported, not dropped. */
function readRules(root: string): { rules: Rule[]; warnings: string[] } {
  const dir = join(root, RULES_DIR);
  const warnings: string[] = [];
  const files = existsSync(dir)
    ? readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .map((file) => file.replaceAll('\\', '/'))
        .filter((file) => file.endsWith('.md') && file !== INDEX)
        .sort()
    : [];
  const rules = files.map((file) => {
    const text = readText(join(dir, file)) ?? '';
    const title = oneLine(
      /^#+ +(.+)$/m.exec(splitRule(text).body)?.[1] ?? file.replace(/\.md$/, ''),
    );
    try {
      const { paths } = parseRule(text);
      return { file, title, paths: paths.length > 0 ? paths : ['**'] };
    } catch (error) {
      warnings.push(`${RULES_DIR}/${file}: ${(error as Error).message}. Listed for all files.`);
      return { file, title, paths: ['**'] };
    }
  });
  return { rules, warnings };
}

/** Plans `index.md`, which maps globs to rule files. Text outside its managed block is kept. */
export function planRulesIndex(root: string): { changes: FileChange[]; warnings: string[] } {
  const { rules, warnings } = readRules(root);
  const path = join(root, RULES_DIR, INDEX);
  const existing = readText(path);
  if (rules.length === 0 && existing === undefined) return { changes: [], warnings };
  const lines = rules.map(
    ({ file, title, paths }) =>
      `- ${paths.map((p) => `\`${oneLine(p)}\``).join(', ')}: [${title.replace(/[[\]]/g, '\\$&')}](${encodeURI(file)})`,
  );
  const body = ['# Project rules', '', ...(lines.length > 0 ? lines : ['No rules yet.'])];
  return { changes: [{ path, content: upsertBlock(existing, body.join('\n')) }], warnings };
}

export interface NewRule {
  glob: string;
  title: string;
  note: string;
}

function checkGlob(glob: string): string {
  const clean = glob.trim().replaceAll('\\', '/').replace(/^\.\//, '');
  if (!clean || /[\r\n`]/.test(clean)) throw new Error('"glob" must be one non-empty line.');
  if (posix.isAbsolute(clean) || /^[a-z]:/i.test(clean) || clean.split('/').includes('..')) {
    throw new Error('"glob" must be relative to the project folder, such as "src/**/*.dto.ts".');
  }
  return clean;
}

/**
 * Plans the file for a team convention. A title that already has a file adds to it,
 * so nothing a person wrote is replaced.
 */
export function planRule(root: string, rule: NewRule): { file: string; change: FileChange } {
  const glob = checkGlob(rule.glob);
  const title = oneLine(rule.title);
  const note = toLf(rule.note).trim();
  const slug = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  if (!slug || !note) throw new Error('A rule needs a title with letters and a note.');
  // The suffix also avoids `index.md` and names Windows reserves, such as `con`.
  const name = /^(index|con|prn|aux|nul|com\d|lpt\d)$/.test(slug) ? `${slug}-rule` : slug;

  const file = `${RULES_DIR}/${name}.md`;
  const path = join(root, file);
  const existing = readText(path);
  let parsed;
  try {
    parsed = parseRule(existing ?? `\n# ${title}\n`);
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
  }
  const { head, paths, body } = parsed;
  // A rule without paths already covers every file, so adding one would narrow it.
  if (existing === undefined || (paths.length > 0 && !paths.includes(glob))) {
    head.set('paths', [...paths, glob]);
  }
  const isKnown = `\n${body}\n`.includes(`\n${note}\n`);
  const text = isKnown ? body : `${body.trimEnd()}\n\n${note}\n`;
  const front = head.contents === null ? '' : `---\n${head.toString()}---\n`;
  return { file, change: { path, content: front + text } };
}
