import { searchDocs } from '@nest-dev-mcp/docs-index';
import { describe, expect, it } from 'vitest';
import { chunkPage } from '../src/chunk.js';
import { heldOut, type Question, tuning } from './questions.js';

// Runs the built package against the shipped data.
describe('search quality', () => {
  const isFound = ([major, question, ...pages]: Question) => {
    const site = `https://docs.nestjs.com${major === 12 ? '' : `/v${major}`}`;
    const urls = searchDocs(question, major).map((s) => s.url.split('#')[0]!);
    return pages.some((page) => urls.includes(site + page));
  };

  for (const [name, questions] of Object.entries({ tuning, heldOut })) {
    it(`finds the right page in 5 results for 90% of the questions: ${name}`, () => {
      const missed = questions.filter((q) => !isFound(q)).map((q) => q[1]);
      expect(missed.length, missed.join('\n')).toBeLessThanOrEqual(questions.length * 0.1);
    });
  }

  it('returns nothing for words the docs do not have', () => {
    expect(searchDocs('xyzzyqwert', 11)).toEqual([]);
    expect(searchDocs('how do I', 11)).toEqual([]);
  });
});

describe('chunkPage', () => {
  it('splits at headings, keeps the TypeScript sample and links to the right anchor', () => {
    const page = `### Providers

Intro to [modules](/modules), see [Node](https://nodejs.org).

<figure><img src="/a.png" /></figure>

> info **Hint** Use \`Promise<T>\`.

#### Custom \`useClass\`

\`\`\`typescript
@@filename(app.module)
# not a heading
const a: Map<string, a> = 1;
@@switch
const js = 1;
\`\`\`

##### Usage

One.

#### Usage

Two.
`;
    expect(chunkPage('components.md', page)).toEqual([
      {
        title: ['Providers'],
        url: '/providers',
        text: 'Intro to modules, see [Node](https://nodejs.org).\n\n> **Hint** Use `Promise<T>`.',
      },
      {
        title: ['Providers', 'Custom useClass'],
        url: '/providers#custom-useclass',
        text: '```typescript\n// app.module\n# not a heading\nconst a: Map<string, a> = 1;\n```',
      },
      { title: ['Providers', 'Custom useClass', 'Usage'], url: '/providers#usage', text: 'One.' },
      { title: ['Providers', 'Usage'], url: '/providers#usage-1', text: 'Two.' },
    ]);
  });

  it('splits long sections without losing text or cutting code', () => {
    const code = `\`\`\`ts\n${'a();\n\n'.repeat(400)}\`\`\``;
    const prose = Array.from({ length: 80 }, (_, i) => `Paragraph ${i} ${'x'.repeat(60)}`);
    const parts = chunkPage('a.md', `### A\n\n${prose.join('\n\n')}\n\n${code}`).map((s) => s.text);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.join('\n\n')).toBe(`${prose.join('\n\n')}\n\n${code.replace(/\n{3,}/g, '\n\n')}`);
    for (const part of parts) expect((part.match(/```/g) ?? []).length % 2).toBe(0);
  });
});
