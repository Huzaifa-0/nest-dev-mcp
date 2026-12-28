import type { Section } from './index.js';

// Pages whose URL differs from their file name. The site keeps this list in its routes.
const RENAMED: Record<string, string> = {
  introduction: '',
  components: 'providers',
  middlewares: 'middleware',
  migration: 'migration-guide',
  'application-context': 'standalone-applications',
  'fundamentals/dependency-injection': 'fundamentals/custom-providers',
  'fundamentals/async-components': 'fundamentals/async-providers',
  'fundamentals/provider-scopes': 'fundamentals/injection-scopes',
  'fundamentals/module-reference': 'fundamentals/module-ref',
  'fundamentals/unit-testing': 'fundamentals/testing',
  'data/mongo': 'data/mongodb',
  'techniques/mongo': 'techniques/mongodb',
  'techniques/sql': 'techniques/database',
  'http/sessions': 'http/session',
  'techniques/sessions': 'techniques/session',
  'security/encryption-hashing': 'security/encryption-and-hashing',
  'graphql/resolvers-map': 'graphql/resolvers',
  'graphql/schema-generator': 'graphql/generating-sdl',
  'graphql/guards-interceptors': 'graphql/other-features',
  'cli/workspaces': 'cli/monorepo',
  'faq/errors': 'faq/common-errors',
  'devtools/ci-cd': 'devtools/ci-cd-integration',
};

/** Marketing pages, and one leftover that the site does not serve. */
const SKIPPED = new Set(['discover/who-uses', 'enterprise', 'support', 'graphql/migration']);

// Longer sections are split, so an answer can hold several of them.
const MAX_LENGTH = 3000;

const FENCE = /^ {0,3}(```|~~~)/;
const TAGS =
  /<\/?(?:a|app-[\w-]+|br|code|div|em|figure|h\d|iframe|img|li|p|script|span|strong|table|tbody|td|th|thead|tr|ul)(?:\s[^>]*)?\/?>/g;

/** Same anchors as the docs site, which uses the slugs of marked v2. */
function slugger() {
  const seen = new Map<string, number>();
  return (heading: string) => {
    const base = heading
      .toLowerCase()
      .trim()
      .replace(/<[!/a-z].*?>/gi, '')
      .replace(/[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&()*+,./:;<=>?@[\]^`{|}~]/g, '')
      .replace(/\s/g, '-');
    let slug = base;
    let count = seen.get(base) ?? 0;
    while (seen.has(slug)) slug = `${base}-${++count}`;
    seen.set(base, count);
    seen.set(slug, 0);
    return slug;
  };
}

function cleanProse(line: string): string {
  return line
    .replace(TAGS, ' ')
    .replace(/\[([^\]]+)\]\([/#][^)]*\)/g, '$1') // Links inside the site
    .replace(/^> (?:info|warning|error|note) /, '> ')
    .trimEnd();
}

/** Splits at blank lines outside code blocks. A single long code block stays whole. */
function splitLong(text: string): string[] {
  if (text.length <= MAX_LENGTH) return [text];
  const blocks: string[] = [];
  let isCode = false;
  let current = '';
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) isCode = !isCode;
    if (line === '' && !isCode) {
      blocks.push(current);
      current = '';
    } else current += (current && '\n') + line;
  }
  const parts: string[] = [];
  for (const block of [...blocks, current]) {
    const last = parts.at(-1);
    if (last !== undefined && last.length + block.length <= MAX_LENGTH) {
      parts[parts.length - 1] = `${last}\n\n${block}`;
    } else parts.push(block);
  }
  return parts;
}

/** Turns one page of the docs repo into searchable sections. */
export function chunkPage(file: string, markdown: string): Section[] {
  const page = file.replace(/\.md$/, '');
  if (SKIPPED.has(page)) return [];
  const path = `/${RENAMED[page] ?? page}`;
  const slug = slugger();
  const sections: Section[] = [];
  let title = page;
  let parent = '';
  let heading: string[] = [];
  let anchor = '';
  let lines: string[] = [];

  const flush = () => {
    const text = lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    lines = [];
    if (!text) return;
    const url = anchor ? `${path}#${anchor}` : path;
    for (const part of splitLong(text))
      sections.push({ title: [title, ...heading], url, text: part });
  };

  let isCode = false;
  let isJavaScript = false;
  for (const line of markdown.replaceAll('\r\n', '\n').split('\n')) {
    if (FENCE.test(line)) {
      isCode = !isCode;
      isJavaScript = false;
      lines.push(line.trimEnd());
    } else if (isCode) {
      // Samples hold a TypeScript version, then `@@switch` and the same in JavaScript.
      if (line.startsWith('@@switch')) isJavaScript = true;
      const name = /^@@filename\((.*)\)/.exec(line);
      if (name?.[1]) lines.push(`// ${name[1]}`);
      if (!isJavaScript && !line.startsWith('@@')) lines.push(line);
    } else {
      const match = /^(#{1,6}) +(.+?)\s*$/.exec(line);
      if (!match) {
        lines.push(cleanProse(line));
        continue;
      }
      flush();
      const raw = match[2]!;
      const text = cleanProse(raw).replace(/[`*]/g, '').trim();
      anchor = slug(raw);
      if (match[1]!.length <= 3) {
        title = text;
        parent = '';
        heading = [];
        anchor = '';
      } else if (match[1]!.length === 4) {
        parent = text;
        heading = [text];
      } else heading = parent ? [parent, text] : [text];
    }
  }
  flush();
  return sections;
}
