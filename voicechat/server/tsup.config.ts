import { defineConfig } from 'tsup';

// Bundle the server (and the shared workspace package, which ships as TypeScript source)
// into plain JavaScript. Real npm dependencies stay external and load from node_modules.
export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: ['@voicechat/shared'],
});
