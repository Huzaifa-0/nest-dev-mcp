import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { applyChanges, loadConfig, planRule, planRulesIndex } from '@nest-boost/core';
import { createInspector } from './app.js';
import { databaseSchema } from './database.js';
import { searchNestDocs } from './docs.js';
import { getConfig } from './env.js';
import { lastError, readLogs } from './logs.js';
import { databaseQuery } from './query.js';
import { redact } from './redact.js';
import type { ProviderInfo } from './snapshot.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

const NO_LOG =
  'No log found. Errors are recorded once the app runs with NestBoostLogger from ' +
  '"@nest-boost/cli/logger" passed to NestFactory.create(AppModule, { logger }).';

const MAX_PROVIDERS = 10;

/** Exact matches win over partial ones. */
function findProviders(all: ProviderInfo[], name: string) {
  const wanted = name.toLowerCase();
  const exact = all.filter((p) => p.name.toLowerCase() === wanted);
  const found = exact.length > 0 ? exact : all.filter((p) => p.name.toLowerCase().includes(wanted));
  if (found.length === 0) throw new Error(`No provider or controller matches "${name}".`);
  if (found.length > MAX_PROVIDERS) {
    return { hint: 'Many matches. Use a full name.', names: found.map((p) => p.name) };
  }
  return {
    providers: found.map((provider) => ({
      ...provider,
      usedBy: all
        .filter((p) =>
          p.dependencies.some((d) => d.name === provider.name && d.from === provider.module),
        )
        .map((p) => `${p.module}: ${p.name}`),
    })),
  };
}

/** Tools that show real data exist only once the user turns them on. */
function isQueryEnabled(root: string): boolean {
  try {
    return Boolean(loadConfig(root)?.mcp?.database);
  } catch {
    return false; // The other tools report an invalid config.
  }
}

function areRulesEnabled(root: string): boolean {
  try {
    return loadConfig(root)?.rules ?? true;
  } catch {
    return false;
  }
}

async function reply(produce: () => unknown) {
  try {
    const value = await produce();
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 1);
    return { content: [{ type: 'text' as const, text }] };
  } catch (error) {
    const text = redact(error instanceof Error ? error.message : String(error));
    return { content: [{ type: 'text' as const, text }], isError: true };
  }
}

export { createInspector } from './app.js';
export { checkDatabase } from './query.js';

/** Serves the nest-boost tools for the project at `root` over stdio. */
export function serve(root: string): void {
  const inspect = createInspector(root);

  serveStdio(() => {
    const server = new McpServer({ name: 'nest-boost', version });
    const annotations = { readOnlyHint: true };

    server.registerTool(
      'list_routes',
      {
        description:
          'List the HTTP routes of this NestJS app with handler, guards, pipes, interceptors and parameters. ' +
          'Reads the compiled app. A global prefix or global guards set in main.ts are not included.',
        inputSchema: z.object({
          path: z.string().optional().describe('Only routes whose path contains this text'),
        }),
        annotations,
      },
      ({ path }) =>
        reply(async () => {
          const { snapshot, warning } = await inspect();
          const routes = snapshot.routes.filter((r) => !path || r.path.includes(path));
          return { warning, globalEnhancers: snapshot.globalEnhancers, routes };
        }),
    );

    server.registerTool(
      'list_modules',
      {
        description:
          'List the modules of this NestJS app with their imports, controllers, providers and exports. ' +
          'Use it to find where a provider lives or why it cannot be injected. Reads the compiled app.',
        inputSchema: z.object({}),
        annotations,
      },
      () =>
        reply(async () => {
          const { snapshot, warning } = await inspect();
          return { warning, nestVersion: snapshot.nestVersion, modules: snapshot.modules };
        }),
    );

    server.registerTool(
      'inspect_provider',
      {
        description:
          'Show how a provider or controller of this NestJS app is wired: module, scope, dependencies and what uses it. ' +
          'A dependency with "from": null cannot be resolved, which is the cause of "Nest can\'t resolve dependencies". ' +
          'Reads the compiled app.',
        inputSchema: z.object({
          name: z.string().min(1).describe('Class name or injection token, or part of one'),
        }),
        annotations,
      },
      ({ name }) =>
        reply(async () => {
          const { snapshot, warning } = await inspect();
          return { warning, ...findProviders(snapshot.providers, name) };
        }),
    );

    server.registerTool(
      'list_event_handlers',
      {
        description:
          'List what runs in this NestJS app besides HTTP routes: @OnEvent, message and event patterns, ' +
          'queue processors, cron jobs, WebSocket messages and CQRS handlers. Reads the compiled app.',
        inputSchema: z.object({
          contains: z.string().optional().describe('Only entries containing this text'),
        }),
        annotations,
      },
      ({ contains }) =>
        reply(async () => {
          const { snapshot, warning } = await inspect();
          const text = contains?.toLowerCase();
          const handlers = snapshot.handlers.filter(
            (h) => !text || JSON.stringify(h).toLowerCase().includes(text),
          );
          return { warning, handlers };
        }),
    );

    server.registerTool(
      'database_schema',
      {
        description:
          'Show the tables or collections this app defines with TypeORM, Mongoose or Prisma: columns, relations and indexes. ' +
          'Read from the code without connecting, so the real database can differ if migrations are pending.',
        inputSchema: z.object({
          table: z.string().optional().describe('Only tables or entities whose name contains this'),
        }),
        annotations,
      },
      ({ table }) => reply(() => databaseSchema(root, inspect, table)),
    );

    if (isQueryEnabled(root)) {
      server.registerTool(
        'database_query',
        {
          description:
            'Run one read-only query on the development database. Use "sql" for SQL databases, or "collection" with ' +
            '"filter" or "pipeline" for MongoDB (extended JSON, e.g. {"_id":{"$oid":"..."}}). ' +
            'Returns up to 100 rows. Use database_schema first to find names.',
          inputSchema: z.object({
            sql: z.string().optional(),
            collection: z.string().optional(),
            filter: z.record(z.string(), z.unknown()).optional(),
            pipeline: z.array(z.record(z.string(), z.unknown())).optional(),
          }),
          annotations,
        },
        (query) => reply(() => databaseQuery(root, query)),
      );
    }

    server.registerTool(
      'search_docs',
      {
        description:
          'Search the official NestJS documentation for the version this app has installed. Works offline. ' +
          'Use it before writing code against a NestJS API you are not sure about. Matches keywords, so include ' +
          'the names of classes, decorators or packages.',
        inputSchema: z.object({
          query: z.string().min(1).max(300),
          version: z
            .union([z.literal(10), z.literal(11), z.literal(12)])
            .optional()
            .describe('Another major version, for example when upgrading'),
          limit: z.number().int().min(1).max(10).default(5),
        }),
        annotations,
      },
      (search) => reply(() => searchNestDocs(root, search)),
    );

    if (areRulesEnabled(root)) {
      server.registerTool(
        'record_rule',
        {
          description:
            'Save a team convention to .ai/rules, where agents read it before editing matching files. ' +
            'Use it only for a lasting convention the user stated or confirmed. An existing title is added to, not replaced.',
          inputSchema: z.object({
            glob: z.string().describe('Files it applies to, such as "src/**/*.service.ts"'),
            title: z.string().max(100),
            note: z.string().max(4000).describe('What to do and why, in Markdown'),
          }),
          annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        },
        (rule) =>
          reply(() => {
            const { file, change } = planRule(root, rule);
            applyChanges([change]);
            const { changes, warnings } = planRulesIndex(root);
            applyChanges(changes);
            return [`Saved to ${file}.`, ...warnings].join('\n');
          }),
      );
    }

    server.registerTool(
      'get_config',
      {
        description:
          'List the variables in the .env files of this app, which are empty, and which ones an example file names but nothing sets. ' +
          'Values are shown only if the user allows it.',
        inputSchema: z.object({}),
        annotations,
      },
      () => reply(() => getConfig(root)),
    );

    server.registerTool(
      'read_logs',
      {
        description: 'Read what this NestJS app logged recently, newest first.',
        inputSchema: z.object({
          level: z.enum(['verbose', 'debug', 'log', 'warn', 'error', 'fatal']).optional(),
          contains: z.string().optional().describe('Only entries containing this text'),
          limit: z.number().int().min(1).max(200).default(50),
        }),
        annotations,
      },
      (filter) => reply(() => readLogs(root, filter) ?? NO_LOG),
    );

    server.registerTool(
      'last_error',
      {
        description: 'Get the most recent error this NestJS app logged, with its stack trace.',
        inputSchema: z.object({}),
        annotations,
      },
      () =>
        reply(() => {
          const entry = lastError(root);
          return entry === undefined ? NO_LOG : (entry ?? 'No errors logged.');
        }),
    );

    return server;
  });
}
