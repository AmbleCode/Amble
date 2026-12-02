import { defineConfig } from '../../app/node_modules/vitest/dist/config.js';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../app/packages/app/src', import.meta.url)),
      vitest: fileURLToPath(
        new URL('../../app/node_modules/vitest/dist/index.js', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    include: ['examples/file-readers/validate.test.ts'],
    pool: 'forks',
    maxWorkers: 1,
    fileParallelism: false,
  },
});
