// Copies the app's HTML and CSS next to the bundled scripts.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'src/renderer');
const to = join(root, 'dist/renderer');
mkdirSync(to, { recursive: true });
for (const file of readdirSync(from)) {
  if (/\.(html|css|svg|png)$/.test(file)) cpSync(join(from, file), join(to, file));
}
