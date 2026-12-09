/**
 * Runs the Voicechat server inside the desktop app when hosting, as an Electron utility process
 * (a separate Node process). Its settings arrive as environment variables, as in Docker.
 */
import type {} from 'electron';
import { loadConfig } from '../../../server/src/config';
import { startServer } from '../../../server/src/start';

const parent = process.parentPort;

async function main() {
  const server = await startServer(loadConfig(process.env), { logger: true });
  parent.postMessage({ type: 'ready', firstRunInvite: server.firstRunInvite });
  parent.on('message', (event) => {
    if ((event.data as { type?: string } | undefined)?.type === 'stop') {
      void server.close().finally(() => process.exit(0));
    }
  });
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  parent.postMessage({ type: 'error', message });
  setTimeout(() => process.exit(1), 100);
});
