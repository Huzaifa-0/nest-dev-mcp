import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NestBoostLogger } from '../src/logger.js';
import { lastError } from '../src/logs.js';
import { redact } from '../src/redact.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nest-boost-log-'));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

it('records message, context and stack the way Nest passes them', () => {
  Logger.overrideLogger(new NestBoostLogger());
  const logger = new Logger('Cats');
  const error = new Error('boom');

  logger.error('plain');
  expect(lastError(root)).toMatchObject({ level: 'error', message: 'plain', context: 'Cats' });
  logger.error(error);
  expect(lastError(root)).toMatchObject({ message: 'boom', stack: error.stack, context: 'Cats' });
  logger.error('failed', error.stack);
  expect(lastError(root)).toMatchObject({ message: 'failed', stack: error.stack, context: 'Cats' });
  logger.log('later');
  expect(lastError(root)?.message).toBe('failed');
  expect(readFileSync(join(root, '.nest-boost/.gitignore'), 'utf8')).toBe('*\n');
});

it('rotates and still finds an error in the older file', () => {
  const logger = new NestBoostLogger();
  logger.error('before rotation');
  const file = join(root, '.nest-boost/logs.ndjson');
  writeFileSync(file, readFileSync(file, 'utf8') + ' '.repeat(1024 * 1024));
  logger.log('after rotation');
  expect(readFileSync(file, 'utf8')).not.toContain('before rotation');
  expect(lastError(root)?.message).toBe('before rotation');
});

it('never throws, even when the entry cannot be written', () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  expect(() => new NestBoostLogger().error(circular)).not.toThrow();
});

it.each([
  ['Authorization: Bearer abc.def', 'Authorization: Bearer [redacted]'],
  ['postgres://user:pw@host/db', 'postgres://user:[redacted]@host/db'],
  ['{"apiKey":"abc","id":1}', '{"apiKey":[redacted],"id":1}'],
  ['DB_PASSWORD=hunter2 PORT=1', 'DB_PASSWORD=[redacted] PORT=1'],
  ['GET http://localhost:3000/cats', 'GET http://localhost:3000/cats'],
])('redacts %s', (input, output) => expect(redact(input)).toBe(output));

it('stays fast on long messages', () => {
  const start = performance.now();
  for (const text of ['a', 'a-', 'a://', '://a', 'Bearer ', 'token ', 'token=']) {
    redact(text.repeat(50_000));
    redact(`a://b${text.repeat(50_000)}`);
  }
  expect(performance.now() - start).toBeLessThan(2000);
});
