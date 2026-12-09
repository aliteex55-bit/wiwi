import type { Db } from './db/connection';
import { isMember } from './db/rooms';
import type { UserRow } from './db/schema';
import { notFound } from './http';

/**
 * The single permission check for room actions: reading history, posting, receiving live
 * messages, seeing the member list and getting a voice token all go through here.
 * Non-members get "not found" so room ids they do not belong to reveal nothing.
 */
export async function assertMember(db: Db, user: UserRow, roomId: number): Promise<void> {
  if (!(await isMember(db, roomId, user.id))) throw notFound('Room not found.');
}
