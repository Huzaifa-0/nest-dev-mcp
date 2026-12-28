import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export interface Section {
  /** Page title, then the headings that lead to this section. */
  title: string[];
  /** Path on the docs site. */
  url: string;
  text: string;
}

export const MAJORS = [10, 11, 12] as const;
export type Major = (typeof MAJORS)[number];
const LATEST = 12;

interface Entry {
  section: Section;
  /** How often each word occurs, headings counted more. */
  counts: Map<string, number>;
  length: number;
}

// Keeps one page with many similar sections from filling the answer.
const MAX_PER_PAGE = 2;
const TITLE_WEIGHT = 4;
const K1 = 1.2;
const B = 0.6;

const STOP_WORDS = new Set(
  (
    'a about an and any are as at be been but by can could do does for from get had has have how i if in into is it its ' +
    'me my need nest nestjs no not of on or our should so than that the their them then there these they this to use ' +
    'using want was we what when where which who why will with without would you your'
  ).split(' '),
);

/** Good enough for docs: `validating`, `validated` and `validates` must meet, real words need not come out. */
function stem(word: string): string {
  if (word.length < 5 || /\d/.test(word)) return word.replace(/(?<=[a-z]{3})s$/, '');
  return word
    .replace(/(?:ies|y)$/, 'i')
    .replace(/(?:sses)$/, 'ss')
    .replace(/(?<!s)s$/, '')
    .replace(/(?:ations?|ating|ators?|ated|ate|ing|ion|ors?|ers?|ed|e)$/, '');
}

/** `ValidationPipe` gives `validationpip`, `valid` and `pip`, so a part of a name matches too. */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const word of text.match(/[\p{L}\p{N}]+/gu) ?? []) {
    const parts = word.split(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
    for (const part of parts.length > 1 ? [word, ...parts] : parts) {
      const lower = part.toLowerCase();
      if (!STOP_WORDS.has(lower)) tokens.push(stem(lower));
    }
  }
  return tokens;
}

function toEntry(section: Section): Entry {
  const counts = new Map<string, number>();
  let length = 0;
  const add = (text: string, weight: number) => {
    for (const token of tokenize(text)) {
      counts.set(token, (counts.get(token) ?? 0) + weight);
      length += weight;
    }
  };
  add(section.title.join(' '), TITLE_WEIGHT);
  add(section.text, 1);
  return { section, counts, length };
}

const loaded = new Map<Major, Entry[]>();
function load(major: Major): Entry[] {
  let entries = loaded.get(major);
  if (!entries) {
    const file = new URL(`../data/nest-${major}.json.gz`, import.meta.url);
    const { sections } = JSON.parse(gunzipSync(readFileSync(file)).toString()) as {
      sections: Section[];
    };
    entries = sections.map(toEntry);
    loaded.set(major, entries);
  }
  return entries;
}

/** The sections that match best, by BM25. Works offline. */
export function searchDocs(query: string, major: Major, limit = 5): Section[] {
  const entries = load(major);
  const words = [...new Set(tokenize(query))];
  const average = entries.reduce((sum, e) => sum + e.length, 0) / entries.length;
  const scores = new Map<Entry, number>();
  for (const word of words) {
    const matches = entries.filter((e) => e.counts.has(word));
    const idf = Math.log(1 + (entries.length - matches.length + 0.5) / (matches.length + 0.5));
    for (const entry of matches) {
      const count = entry.counts.get(word)!;
      const score = (count * (K1 + 1)) / (count + K1 * (1 - B + (B * entry.length) / average));
      scores.set(entry, (scores.get(entry) ?? 0) + idf * score);
    }
  }
  const site = `https://docs.nestjs.com${major === LATEST ? '' : `/v${major}`}`;
  const perPage = new Map<string, number>();
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .filter(([{ section }]) => {
      const page = section.url.split('#')[0]!;
      const count = (perPage.get(page) ?? 0) + 1;
      perPage.set(page, count);
      return count <= MAX_PER_PAGE;
    })
    .slice(0, limit)
    .map(([{ section }]) => ({ ...section, url: site + section.url }));
}
