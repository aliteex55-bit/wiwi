import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { createFirstRunInvite, type FirstRunInvite } from './bootstrap';
import type { Config } from './config';
import { openDatabase } from './db/connection';
import { deleteExpiredSessions } from './db/sessions';

export interface RunningServer {
  app: FastifyInstance;
  /** Set when nobody has an account yet: the one-time link for creating the admin account. */
  firstRunInvite: FirstRunInvite | null;
  close(): Promise<void>;
}

/** Opens the database, starts listening and prepares the first-run invite. Used by the CLI entry and the desktop app. */
export async function startServer(config: Config, options: { logger?: boolean } = {}): Promise<RunningServer> {
  const db = await openDatabase(config.DATABASE_PATH);
  let app: FastifyInstance | undefined;
  try {
    app = await buildApp({ config, db, logger: options.logger ?? true, syncVoicePresence: true });
    await app.listen({ host: config.HOST, port: config.PORT });
  } catch (error) {
    await app?.close();
    await db.destroy();
    throw error;
  }
  const firstRunInvite = await createFirstRunInvite(db, config);
  const cleanup = setInterval(() => void deleteExpiredSessions(db), 60 * 60 * 1000);
  const running = app;
  return {
    app: running,
    firstRunInvite,
    async close() {
      clearInterval(cleanup);
      await running.close();
      await db.destroy();
    },
  };
}
