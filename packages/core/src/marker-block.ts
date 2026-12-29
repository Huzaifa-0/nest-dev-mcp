import { toLf } from './files.js';

export const BLOCK_START = '<nest-dev-mcp-guidelines>';
export const BLOCK_END = '</nest-dev-mcp-guidelines>';

// Markers count only when alone on a line, so prose that mentions them is left alone.
const MARKER_LINE = /^[ \t]*(<\/?nest-dev-mcp-guidelines>)[ \t]*\r?$/gm;

/**
 * Creates or replaces the managed block, leaving every byte outside it untouched.
 * Throws when the markers are malformed instead of guessing what the user owns.
 */
export function upsertBlock(existing: string | undefined, content: string): string {
  const body = toLf(content).trim();
  if (body.match(MARKER_LINE)) {
    throw new Error('Generated guidelines must not contain nest-dev-mcp marker lines');
  }
  const block = `${BLOCK_START}\n${body}\n${BLOCK_END}`;
  if (existing === undefined || existing.trim() === '') return `${block}\n`;

  const eol = existing.includes('\r\n') ? '\r\n' : '\n';
  const nativeBlock = block.replaceAll('\n', eol);
  const markers = [...existing.matchAll(MARKER_LINE)];

  if (markers.length === 0) {
    const gap = existing.endsWith('\n') ? eol : eol + eol;
    return existing + gap + nativeBlock + eol;
  }

  const [start, end] = markers;
  if (markers.length !== 2 || start?.[1] !== BLOCK_START || end?.[1] !== BLOCK_END) {
    throw new Error(
      `Expected exactly one ${BLOCK_START} ... ${BLOCK_END} pair, found malformed or duplicate markers`,
    );
  }
  const after = existing.slice(end.index + end[0].length);
  // MARKER_LINE swallows the \r of a CRLF line ending; put it back.
  const cr = end[0].endsWith('\r') ? '\r' : '';
  return existing.slice(0, start.index) + nativeBlock + cr + after;
}
