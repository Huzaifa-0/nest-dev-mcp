import { defineConfig } from 'tsup';

export default defineConfig([
  { entry: ['src/index.ts'], format: 'esm' },
  { entry: ['src/logger.ts'], format: ['esm', 'cjs'], dts: true },
]);
