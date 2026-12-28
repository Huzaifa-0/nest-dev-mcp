import { describe, expect, it } from 'vitest';
import { BLOCK_END, BLOCK_START, upsertBlock } from '../src/index.js';

const block = (body: string) => `${BLOCK_START}\n${body}\n${BLOCK_END}`;

describe('upsertBlock', () => {
  it('creates the file when missing or blank', () => {
    expect(upsertBlock(undefined, 'hi')).toBe(`${block('hi')}\n`);
    expect(upsertBlock('\n', 'hi')).toBe(`${block('hi')}\n`);
  });

  it('appends after existing content, with or without a trailing newline', () => {
    expect(upsertBlock('# Mine\n', 'hi')).toBe(`# Mine\n\n${block('hi')}\n`);
    expect(upsertBlock('# Mine', 'hi')).toBe(`# Mine\n\n${block('hi')}\n`);
  });

  it('replaces only the block', () => {
    const before = `  # Mine\n\n${block('old\nlines')}\n\ntail  \n\n`;
    expect(upsertBlock(before, 'new')).toBe(`  # Mine\n\n${block('new')}\n\ntail  \n\n`);
  });

  it.each([undefined, '# Mine', '# Mine\r\ntext\r\n', `a\r\n${block('x')}\r\nb`])(
    'is idempotent for %j',
    (existing) => {
      const once = upsertBlock(existing, 'one\ntwo');
      expect(upsertBlock(once, 'one\ntwo')).toBe(once);
    },
  );

  it('keeps CRLF files CRLF', () => {
    const result = upsertBlock(upsertBlock('# Mine\r\n', 'a\nb'), 'c\nd');
    expect(result).toBe(`# Mine\r\n\r\n${block('c\nd').replaceAll('\n', '\r\n')}\r\n`);
  });

  it('does not expand $ patterns in content', () => {
    expect(upsertBlock(block('old'), "$& $1 $'")).toBe(block("$& $1 $'"));
  });

  it('ignores markers mentioned in prose', () => {
    const prose = `Do not edit \`${BLOCK_START}\` or ${BLOCK_END} by hand.\n`;
    expect(upsertBlock(prose, 'hi')).toBe(`${prose}\n${block('hi')}\n`);
  });

  it.each([
    ['unclosed', `${BLOCK_START}\nuser text`],
    ['reversed', `${BLOCK_END}\n${BLOCK_START}`],
    ['duplicated', `${block('a')}\n${block('b')}`],
  ])('refuses %s markers', (_name, existing) => {
    expect(() => upsertBlock(existing, 'hi')).toThrow(/malformed or duplicate/);
  });

  it('refuses content that contains a marker line', () => {
    expect(() => upsertBlock(undefined, `a\n${BLOCK_END}\nb`)).toThrow(/must not contain/);
  });
});
