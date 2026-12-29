import { resolveVersion } from '@nest-dev-mcp/core';
import { type Major, MAJORS, searchDocs } from '@nest-dev-mcp/docs-index';

// A few code samples are much longer. The link leads to the rest.
const MAX_SECTION = 5000;

/** Searches the docs of the installed NestJS major, or of `version` when given. */
export function searchNestDocs(
  root: string,
  { query, version, limit }: { query: string; version?: Major; limit: number },
): string {
  const installed = Number(resolveVersion(root, '@nestjs/core')?.split('.')[0]);
  const major = version ?? MAJORS.find((m) => m === installed) ?? 12;
  const isGuess = !version && major !== installed;
  const intro = isGuess
    ? `Showing NestJS ${major} docs. ${installed ? `There are none for version ${installed}.` : 'The installed version is unknown.'}`
    : `NestJS ${major} docs.`;

  const sections = searchDocs(query, major, limit);
  if (sections.length === 0) {
    return `${intro} Nothing matches. This is a keyword search, so try the names of classes, decorators or packages.`;
  }
  const texts = sections.map(({ title, url, text }) => {
    const isLong = text.length > MAX_SECTION;
    return `# ${title.join(' > ')}\n${url}\n\n${isLong ? `${text.slice(0, MAX_SECTION)}\n[cut, see the link]` : text}`;
  });
  return [intro, ...texts].join('\n\n');
}
