// Builds an installer for one platform:
//   1. bundles the desktop app and builds the web app,
//   2. stages them in stage/ with the native modules and LiveKit for the target platform,
//   3. runs electron-builder, which writes the installer to release/.
//
//   node scripts/package.mjs --platform win|mac|linux --arch x64|arm64 [--livekit FILE] [--target dir] [--skip-build]
//
// Windows and Linux fetch LiveKit's own download; macOS needs --livekit (scripts/build-livekit-mac.sh).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const desktop = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(desktop, '..');
const { values: args } = parseArgs({
  options: {
    platform: { type: 'string' },
    arch: { type: 'string', default: 'x64' },
    livekit: { type: 'string' },
    target: { type: 'string' },
    'skip-build': { type: 'boolean', default: false },
    /** Passed through to electron-builder, e.g. --builder-arg=-c.win.signAndEditExecutable=false */
    'builder-arg': { type: 'string', multiple: true, default: [] },
  },
});
const nodePlatform = { win: 'win32', mac: 'darwin', linux: 'linux' }[args.platform];
if (!nodePlatform || !['x64', 'arm64'].includes(args.arch)) {
  console.error('Usage: node scripts/package.mjs --platform win|mac|linux --arch x64|arm64 [--livekit FILE]');
  process.exit(1);
}
const exe = nodePlatform === 'win32' ? 'livekit-server.exe' : 'livekit-server';
// npm is a .cmd script on Windows, which only starts through the shell. Node itself starts directly,
// so paths with spaces in them reach it intact.
const npm = (argv, cwd) => execFileSync('npm', argv, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
const node = (argv, cwd) => execFileSync(process.execPath, argv, { cwd, stdio: 'inherit' });

// 1. Build.
if (!args['skip-build']) {
  npm(['run', 'build', '-w', 'web'], repo);
  npm(['run', 'build', '-w', 'desktop'], repo);
}

// 2. Stage.
const stage = join(desktop, 'stage');
rmSync(stage, { recursive: true, force: true });
const app = join(stage, 'app');
mkdirSync(app, { recursive: true });
cpSync(join(desktop, 'dist'), join(app, 'dist'), { recursive: true, filter: (f) => !f.endsWith('.map') });

const pkg = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8'));
writeFileSync(
  join(app, 'package.json'),
  JSON.stringify(
    {
      name: 'voicechat-desktop',
      productName: pkg.productName,
      version: pkg.version,
      description: pkg.description,
      author: 'Voicechat',
      main: pkg.main,
      dependencies: pkg.dependencies,
    },
    null,
    2,
  ),
);
// Only the native modules stay outside the bundle; install the target platform's builds of them.
npm(
  [
    'install',
    '--omit=dev',
    '--no-package-lock',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    `--os=${nodePlatform}`,
    `--cpu=${args.arch}`,
  ],
  app,
);
// better-sqlite3 ships every platform's prebuilt binary plus its C sources; keep just the one needed.
const sqlite = join(app, 'node_modules', 'better-sqlite3');
for (const extra of ['src', 'deps', 'binding.gyp']) rmSync(join(sqlite, extra), { recursive: true, force: true });
for (const f of readdirSync(join(sqlite, 'prebuilds'))) {
  if (f !== `${nodePlatform}-${args.arch}.node`) rmSync(join(sqlite, 'prebuilds', f));
}

cpSync(join(repo, 'web', 'dist'), join(stage, 'web'), { recursive: true });

const livekitDir = join(stage, 'livekit');
if (args.livekit) {
  mkdirSync(livekitDir, { recursive: true });
  cpSync(resolve(args.livekit), join(livekitDir, exe));
} else if (nodePlatform !== 'darwin') {
  node(
    [
      join(desktop, 'scripts', 'fetch-livekit.mjs'),
      `--platform=${nodePlatform}`,
      `--arch=${args.arch}`,
      `--out=${livekitDir}`,
    ],
    desktop,
  );
} else {
  console.error('macOS: build LiveKit with scripts/build-livekit-mac.sh and pass --livekit FILE');
  process.exit(1);
}
if (!existsSync(join(livekitDir, exe))) throw new Error(`LiveKit missing: ${join(livekitDir, exe)}`);

// 3. Package.
const builder = createRequire(join(desktop, 'package.json')).resolve('electron-builder/cli.js');
node(
  [
    builder,
    '--projectDir',
    desktop,
    '--config',
    'electron-builder.yml',
    `--${args.platform}`,
    ...(args.target ? [args.target] : []),
    `--${args.arch}`,
    '--publish',
    'never',
    ...args['builder-arg'],
  ],
  desktop,
);
