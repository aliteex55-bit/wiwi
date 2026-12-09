import { printFirstRunInvite } from './bootstrap';
import { loadConfig } from './config';
import { startServer } from './start';

async function main() {
  const config = loadConfig();
  const server = await startServer(config);
  if (server.firstRunInvite) printFirstRunInvite(server.firstRunInvite.link);

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
