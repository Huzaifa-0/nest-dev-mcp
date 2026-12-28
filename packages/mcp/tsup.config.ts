import { defineConfig } from 'tsup';

export default defineConfig([
  { entry: ['src/index.ts', 'src/introspect.ts', 'src/query-worker.ts'], format: 'esm', dts: true },
  // Imported by user applications, which are often CommonJS.
  { entry: ['src/logger.ts'], format: ['esm', 'cjs'], dts: true },
]);
