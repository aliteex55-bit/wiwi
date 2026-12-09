import { defineConfig } from 'tsup';

// Native modules and Electron itself load at run time; everything else is bundled.
const external = ['electron', 'better-sqlite3', '@node-rs/argon2', 'bufferutil', 'utf-8-validate', 'pino-pretty'];

export default defineConfig([
  {
    // Main process, preload and the server worker: CommonJS for Electron and its sandboxed preload.
    entry: {
      main: 'src/main/index.ts',
      preload: 'src/preload/index.ts',
      'server-worker': 'src/worker/server.ts',
    },
    format: ['cjs'],
    outExtension: () => ({ js: '.cjs' }),
    platform: 'node',
    target: 'node22',
    outDir: 'dist',
    clean: true,
    sourcemap: true,
    shims: true,
    external,
    noExternal: [/^(?!electron$|better-sqlite3$|@node-rs\/argon2$|bufferutil$|utf-8-validate$|pino-pretty$).*/],
  },
  {
    // The app's own screens (start screen, hosting status, screen picker).
    entry: { launcher: 'src/renderer/launcher.ts', picker: 'src/renderer/picker.ts' },
    format: ['iife'],
    platform: 'browser',
    target: 'chrome140',
    outDir: 'dist/renderer',
    sourcemap: true,
    onSuccess: 'node scripts/copy-static.mjs',
  },
]);
