// Downloads LiveKit's server program for the desktop app to ship, into vendor/livekit/.
// LiveKit publishes Windows and Linux builds; macOS builds are compiled from source instead
// (scripts/build-livekit-mac.sh), because LiveKit does not publish them.
//
//   node scripts/fetch-livekit.mjs [--platform win32|linux] [--arch x64|arm64] [--out dir]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const desktop = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIVEKIT_VERSION = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8')).config.livekitVersion;

const { values } = parseArgs({
  options: {
    platform: { type: 'string', default: process.platform },
    arch: { type: 'string', default: process.arch },
    out: { type: 'string', default: join(desktop, 'vendor', 'livekit') },
  },
});
const os = { win32: 'windows', linux: 'linux' }[values.platform];
const arch = { x64: 'amd64', arm64: 'arm64' }[values.arch];
if (!os || !arch) {
  console.error(
    `No LiveKit download for ${values.platform}-${values.arch}. On macOS use scripts/build-livekit-mac.sh.`,
  );
  process.exit(1);
}

const name = `livekit_${LIVEKIT_VERSION}_${os}_${arch}.${os === 'windows' ? 'zip' : 'tar.gz'}`;
const base = `https://github.com/livekit/livekit/releases/download/v${LIVEKIT_VERSION}`;

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

const archive = await download(`${base}/${name}`);
const sums = (await download(`${base}/checksums.txt`)).toString();
const expected = sums
  .split('\n')
  .find((line) => line.trim().endsWith(`  ${name}`))
  ?.split(/\s+/)[0];
const actual = createHash('sha256').update(archive).digest('hex');
if (!expected || expected !== actual) throw new Error(`Checksum mismatch for ${name}`);

const work = mkdtempSync(join(tmpdir(), 'livekit-'));
const file = join(work, name);
writeFileSync(file, archive);
if (name.endsWith('.zip') && process.platform === 'linux') {
  execFileSync('unzip', ['-q', file, '-d', work]);
} else {
  // bsdtar, which macOS and Windows ship, also reads zip files. On Windows, name it by path:
  // under Git Bash, plain "tar" is GNU tar, which takes C:\... for a remote host and cannot read zip.
  const tar =
    process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-xf', file, '-C', work]);
}

const exe = os === 'windows' ? 'livekit-server.exe' : 'livekit-server';
const found = readdirSync(work, { recursive: true }).find((f) => String(f).endsWith(exe));
if (!found) throw new Error(`${exe} not found in ${name}`);
const out = resolve(values.out);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(work, String(found)), join(out, exe));
if (os !== 'windows') chmodSync(join(out, exe), 0o755);
rmSync(work, { recursive: true, force: true });
console.log(`LiveKit ${LIVEKIT_VERSION} (${os}-${arch}) -> ${join(out, exe)}`);
