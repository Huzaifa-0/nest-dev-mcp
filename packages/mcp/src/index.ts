import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { createInspector } from './app.js';
import { lastError } from './logs.js';
import { redact } from './redact.js';

const NO_LOG =
  'No log found. Errors are recorded once the app runs with NestBoostLogger from ' +
  '"@nest-boost/cli/logger" passed to NestFactory.create(AppModule, { logger }).';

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

/** Serves the nest-boost tools for the project at `root` over stdio. */
export function serve(root: string): void {
  const inspect = createInspector(root);

  serveStdio(() => {
    const server = new McpServer({ name: 'nest-boost', version: '0.0.0' });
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
