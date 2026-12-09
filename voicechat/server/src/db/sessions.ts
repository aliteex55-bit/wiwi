import { randomToken, sha256 } from '../auth/tokens';
import type { Db } from './connection';

const DAY = 24 * 60 * 60 * 1000;

export async function createSession(db: Db, userId: number, ttlDays: number, now = Date.now()): Promise<string> {
  const token = randomToken(32);
  await db
    .insertInto('sessions')
    .values({
      user_id: userId,
      token_hash: sha256(token),
      created_at: now,
      expires_at: now + ttlDays * DAY,
      last_seen_at: now,
    })
    .execute();
  return token;
}

/**
 * Looks up the user behind a session token. Sessions slide: each day of use pushes the
 * expiry forward, so active people stay logged in and abandoned sessions die.
 */
export async function findSessionUser(db: Db, token: string, ttlDays: number, now = Date.now()) {
  const row = await db
    .selectFrom('sessions')
    .innerJoin('users', 'users.id', 'sessions.user_id')
    .selectAll('users')
    .select(['sessions.id as session_id', 'sessions.expires_at', 'sessions.last_seen_at'])
    .where('sessions.token_hash', '=', sha256(token))
    .executeTakeFirst();
  if (!row) return undefined;
  if (row.expires_at <= now) {
    await db.deleteFrom('sessions').where('id', '=', row.session_id).execute();
    return undefined;
  }
  if (now - row.last_seen_at > DAY) {
    await db
      .updateTable('sessions')
      .set({ last_seen_at: now, expires_at: now + ttlDays * DAY })
      .where('id', '=', row.session_id)
      .execute();
  }
  const { session_id, expires_at, last_seen_at, ...user } = row;
  return { sessionId: session_id, user };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.deleteFrom('sessions').where('token_hash', '=', sha256(token)).execute();
}

export async function deleteExpiredSessions(db: Db, now = Date.now()): Promise<void> {
  await db.deleteFrom('sessions').where('expires_at', '<=', now).execute();
}
