import { appendFileSync, mkdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { redact } from './redact.js';

const MAX_BYTES = 1024 * 1024;

export interface LogEntry {
  time: string;
  level: LogLevel;
  message: string;
  context?: string;
  stack?: string;
  params?: unknown[];
}

/** Nest's console logger that also records to `.nest-dev-mcp/logs.ndjson`. For development only. */
export class DevMcpLogger extends ConsoleLogger {
  readonly #dir = join(process.cwd(), '.nest-dev-mcp');
  #ready = false;

  override log(message: unknown, ...rest: unknown[]): void {
    super.log(message, ...rest);
    this.#record('log', message, rest);
  }
  override warn(message: unknown, ...rest: unknown[]): void {
    super.warn(message, ...rest);
    this.#record('warn', message, rest);
  }
  override debug(message: unknown, ...rest: unknown[]): void {
    super.debug(message, ...rest);
    this.#record('debug', message, rest);
  }
  override verbose(message: unknown, ...rest: unknown[]): void {
    super.verbose(message, ...rest);
    this.#record('verbose', message, rest);
  }
  override error(message: unknown, ...rest: unknown[]): void {
    super.error(message, ...rest);
    this.#record('error', message, rest);
  }
  override fatal(message: unknown, ...rest: unknown[]): void {
    super.fatal(message, ...rest);
    this.#record('fatal', message, rest);
  }

  #record(level: LogLevel, message: unknown, rest: unknown[]): void {
    if (!this.isLevelEnabled(level)) return;
    // Logging must never break the application.
    try {
      const line = `${JSON.stringify(toEntry(level, message, rest, this.context))}\n`;
      // ponytail: sync writes are fine for a dev server; buffer them if logging gets hot.
      const file = join(this.#dir, 'logs.ndjson');
      if (!this.#ready) {
        mkdirSync(this.#dir, { recursive: true });
        writeFileSync(join(this.#dir, '.gitignore'), '*\n');
        this.#ready = true;
      }
      if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) {
        renameSync(file, join(this.#dir, 'logs.1.ndjson'));
      }
      appendFileSync(file, line);
    } catch {
      // Nowhere useful to report this.
    }
  }
}

const isStack = (value: unknown): value is string =>
  typeof value === 'string' && /\n\s+at /.test(value);

/** Follows Nest's calling convention: `(message, ...params, stack?, context?)`. */
function toEntry(
  level: LogLevel,
  message: unknown,
  rest: unknown[],
  defaultContext?: string,
): LogEntry {
  const params = [...rest];
  let context = defaultContext;
  const last = params.at(-1);
  if (typeof last === 'string' && !isStack(last)) {
    context = last;
    params.pop();
  }
  let stack = message instanceof Error ? message.stack : undefined;
  const stackIndex = params.findIndex(isStack);
  if (stackIndex >= 0) stack = params.splice(stackIndex, 1)[0] as string;

  const extra = params.filter((p) => p !== undefined);
  return {
    time: new Date().toISOString(),
    level,
    message: redact(toText(message)),
    ...(context && { context }),
    ...(stack && { stack: redact(stack) }),
    ...(extra.length > 0 && { params: extra.map((p) => redact(toText(p))) }),
  };
}

function toText(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  return JSON.stringify(value) ?? String(value);
}
