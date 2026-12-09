import type { InviteSummary } from '@voicechat/shared';
import { randomToken, sha256 } from '../auth/tokens';
import type { Db } from './connection';
import type { InviteRow } from './schema';

const HOUR = 60 * 60 * 1000;

export interface NewInvite {
  createdBy: number | null;
  expiresInHours: number;
  maxUses: number;
  grantsAdmin?: boolean;
}

export async function createInvite(db: Db, input: NewInvite, now = Date.now()) {
  const code = randomToken(16);
  const row = await db
    .insertInto('invites')
    .values({
      code_hash: sha256(code),
      created_by: input.createdBy,
      created_at: now,
      expires_at: now + input.expiresInHours * HOUR,
      max_uses: input.maxUses,
      use_count: 0,
      revoked_at: null,
      grants_admin: input.grantsAdmin ? 1 : 0,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  return { code, row };
}

/** The invite behind a code, if it can still be used. */
export async function findUsableInvite(db: Db, code: string, now = Date.now()): Promise<InviteRow | undefined> {
  const row = await db.selectFrom('invites').selectAll().where('code_hash', '=', sha256(code)).executeTakeFirst();
  if (!row || row.revoked_at !== null || row.expires_at <= now || row.use_count >= row.max_uses) return undefined;
  return row;
}

/**
 * Uses up one slot of an invite. The conditions live in the UPDATE itself, so two people
 * redeeming the same code at the same moment cannot both succeed.
 */
export async function consumeInvite(db: Db, inviteId: number, now = Date.now()): Promise<boolean> {
  const result = await db
    .updateTable('invites')
    .set((eb) => ({ use_count: eb('use_count', '+', 1) }))
    .where('id', '=', inviteId)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', now)
    .whereRef('use_count', '<', 'max_uses')
    .executeTakeFirst();
  return Number(result.numUpdatedRows) === 1;
}

export async function revokeInvite(db: Db, inviteId: number, now = Date.now()): Promise<boolean> {
  const result = await db
    .updateTable('invites')
    .set({ revoked_at: now })
    .where('id', '=', inviteId)
    .where('revoked_at', 'is', null)
    .executeTakeFirst();
  return Number(result.numUpdatedRows) === 1;
}

/** Stops every unused admin invite, used when the server prints a fresh one on first start. */
export async function revokeUnusedAdminInvites(db: Db, now = Date.now()): Promise<void> {
  await db
    .updateTable('invites')
    .set({ revoked_at: now })
    .where('grants_admin', '=', 1)
    .where('revoked_at', 'is', null)
    .whereRef('use_count', '<', 'max_uses')
    .execute();
}

export async function listInvites(db: Db): Promise<InviteSummary[]> {
  const rows = await db
    .selectFrom('invites')
    .leftJoin('users', 'users.id', 'invites.created_by')
    .selectAll('invites')
    .select('users.display_name as creator')
    .orderBy('invites.created_at', 'desc')
    .limit(200)
    .execute();
  return rows.map((r) => toInviteSummary(r, r.creator ?? 'server'));
}

export function toInviteSummary(r: InviteRow, createdBy: string): InviteSummary {
  return {
    id: r.id,
    createdBy,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    maxUses: r.max_uses,
    useCount: r.use_count,
    revoked: r.revoked_at !== null,
    grantsAdmin: r.grants_admin === 1,
  };
}
