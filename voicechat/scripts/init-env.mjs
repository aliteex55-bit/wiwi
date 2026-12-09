// Creates .env from .env.example with freshly generated LiveKit credentials.
// Usage: node scripts/init-env.mjs [--force]
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, '.env');

if (existsSync(target) && !process.argv.includes('--force')) {
  console.log('.env already exists; leaving it alone (use --force to replace it).');
  process.exit(0);
}

const key = `API${randomBytes(6).toString('hex').toUpperCase()}`;
const secret = randomBytes(32).toString('hex');
const env = readFileSync(join(root, '.env.example'), 'utf8')
  .replace(/^LIVEKIT_API_KEY=.*$/m, `LIVEKIT_API_KEY=${key}`)
  .replace(/^LIVEKIT_API_SECRET=.*$/m, `LIVEKIT_API_SECRET=${secret}`);

writeFileSync(target, env, { mode: 0o600 });
console.log('Created .env with new LiveKit credentials.');
