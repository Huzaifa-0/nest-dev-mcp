import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      // Started as child processes, so they need their own files.
      introspect: '../mcp/src/introspect.ts',
      'query-worker': '../mcp/src/query-worker.ts',
    },
    format: 'esm',
  },
  { entry: ['src/api.ts'], format: 'esm', dts: true },
  // Imported by user applications, which are often CommonJS.
  { entry: ['src/logger.ts'], format: ['esm', 'cjs'], dts: true },
]);
