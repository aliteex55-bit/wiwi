import { buildApp } from './app';
import { printFirstRunInvite } from './bootstrap';
import { loadConfig } from './config';
import { openDatabase } from './db/connection';
import { deleteExpiredSessions } from './db/sessions';

async function main() {
  const config = loadConfig();
  const db = await openDatabase(config.DATABASE_PATH);
  const app = await buildApp({ config, db, logger: true, syncVoicePresence: true });

  await app.listen({ host: config.HOST, port: config.PORT });
  await printFirstRunInvite(db, config);

  const cleanup = setInterval(() => void deleteExpiredSessions(db), 60 * 60 * 1000);

  const shutdown = async () => {
    clearInterval(cleanup);
    await app.close();
    await db.destroy();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
