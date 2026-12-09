// Development mode with hot reload: LiveKit in Docker, the server and the web app on this machine.
// Open http://localhost:5173. Stop with Ctrl+C.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(root, '.env'))) {
  console.error('No .env yet. Run: node scripts/init-env.mjs');
  process.exit(1);
}

const isWindows = process.platform === 'win32';
const children = [];

function run(name, command, args, extraEnv = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWindows,
  });
  const prefix = `[${name}] `;
  const forward = (stream, out) =>
    stream.on('data', (chunk) => {
      for (const line of chunk.toString().split(/\r?\n/)) if (line) out.write(prefix + line + '\n');
    });
  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (code && !stopping) console.error(`${prefix}exited with code ${code}`);
  });
  children.push(child);
}

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGINT');
  spawnSync('docker', ['compose', 'stop', 'livekit'], { cwd: root, stdio: 'inherit', shell: isWindows });
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

// LiveKit runs in Docker and reaches the server on this machine for room events.
run('livekit', 'docker', ['compose', 'up', 'livekit'], {
  LIVEKIT_WEBHOOK_URL: 'http://host.docker.internal:3000/api/livekit/webhook',
});
run('server', 'npm', ['run', 'dev', '-w', 'server'], { PUBLIC_URL: 'http://localhost:5173' });
run('web', 'npm', ['run', 'dev', '-w', 'web']);
