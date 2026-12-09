import type { Config } from './config';
import type { Db } from './db/connection';
import { createInvite, revokeUnusedAdminInvites } from './db/invites';
import { countUsers } from './db/users';

export function inviteLink(config: Config, code: string): string {
  return `${config.PUBLIC_URL.replace(/\/$/, '')}/invite/${code}`;
}

export interface FirstRunInvite {
  code: string;
  link: string;
}

/**
 * On a fresh install there is nobody to create invites, so the server makes a single-use admin
 * invite. Each restart before it is used replaces it (only its hash is stored, so an old one
 * could not be shown again). Returns null once someone has an account.
 */
export async function createFirstRunInvite(db: Db, config: Config): Promise<FirstRunInvite | null> {
  if ((await countUsers(db)) > 0) return null;
  await revokeUnusedAdminInvites(db);
  const { code } = await createInvite(db, { createdBy: null, expiresInHours: 24, maxUses: 1, grantsAdmin: true });
  return { code, link: inviteLink(config, code) };
}

export function printFirstRunInvite(link: string): void {
  const line = '='.repeat(72);
  console.log(
    `\n${line}\n  No accounts yet. Open this link to create the admin account (valid 24 hours, one use):\n\n  ${link}\n\n  Opening it from another device? Replace "localhost" with this computer's address.\n${line}\n`,
  );
}
