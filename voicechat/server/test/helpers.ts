import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp, type AppDeps } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase, type Db } from '../src/db/connection';
import { createInvite } from '../src/db/invites';

export const testConfig = () =>
  loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    LIVEKIT_API_KEY: 'testkey',
    LIVEKIT_API_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    LIVEKIT_API_URL: 'http://livekit.invalid:7880',
  });

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  close(): Promise<void>;
}

export async function createTestApp(overrides: Partial<AppDeps> = {}): Promise<TestApp> {
  const db = await openDatabase(':memory:');
  const app = await buildApp({ config: testConfig(), db, authRateLimit: { max: 1000, timeWindow: 60_000 }, ...overrides });
  return {
    app,
    db,
    async close() {
      await app.close();
      await db.destroy();
    },
  };
}

export function sessionCookie(res: LightMyRequestResponse): string {
  const cookie = res.cookies.find((c) => c.name === 'vc_session');
  if (!cookie) throw new Error(`No session cookie in response (${res.statusCode}: ${res.body})`);
  return `vc_session=${cookie.value}`;
}

let counter = 0;

/** Creates a user through the real signup flow and returns their session cookie. */
export async function signUp(t: TestApp, opts: { admin?: boolean; username?: string } = {}) {
  const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1, grantsAdmin: opts.admin });
  const username = opts.username ?? `user${++counter}`;
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/auth/signup',
    payload: { inviteCode: code, username, displayName: username, password: 'correct horse battery' },
  });
  if (res.statusCode !== 201) throw new Error(`signup failed: ${res.statusCode} ${res.body}`);
  return { cookie: sessionCookie(res), user: res.json().user as { id: number; username: string; isAdmin: boolean } };
}
