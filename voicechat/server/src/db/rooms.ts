import type { AdminRoom, Room } from '@voicechat/shared';
import type { Db } from './connection';

export async function createRoom(db: Db, name: string, createdBy: number, memberIds: number[], now = Date.now()) {
  return db.transaction().execute(async (trx) => {
    const room = await trx
      .insertInto('rooms')
      .values({ name, created_by: createdBy, created_at: now })
      .returningAll()
      .executeTakeFirstOrThrow();
    // The creator is always a member; unknown user ids are skipped.
    const ids = [...new Set([createdBy, ...memberIds])];
    const existing = await trx.selectFrom('users').select('id').where('id', 'in', ids).execute();
    if (existing.length) {
      await trx
        .insertInto('room_members')
        .values(existing.map((u) => ({ room_id: room.id, user_id: u.id, added_at: now })))
        .execute();
    }
    return room;
  });
}

export function findRoom(db: Db, roomId: number) {
  return db.selectFrom('rooms').selectAll().where('id', '=', roomId).executeTakeFirst();
}

export async function renameRoom(db: Db, roomId: number, name: string): Promise<boolean> {
  const r = await db.updateTable('rooms').set({ name }).where('id', '=', roomId).executeTakeFirst();
  return Number(r.numUpdatedRows) === 1;
}

export async function deleteRoom(db: Db, roomId: number): Promise<boolean> {
  const r = await db.deleteFrom('rooms').where('id', '=', roomId).executeTakeFirst();
  return Number(r.numDeletedRows) === 1;
}

/** The rooms a user belongs to. This is the only list of rooms a normal user ever sees. */
export function listRoomsForUser(db: Db, userId: number): Promise<Room[]> {
  return db
    .selectFrom('rooms')
    .innerJoin('room_members', 'room_members.room_id', 'rooms.id')
    .select(['rooms.id', 'rooms.name'])
    .where('room_members.user_id', '=', userId)
    .orderBy('rooms.name')
    .execute();
}

export async function listAllRooms(db: Db): Promise<AdminRoom[]> {
  const rooms = await db.selectFrom('rooms').select(['id', 'name']).orderBy('name').execute();
  const members = await db.selectFrom('room_members').select(['room_id', 'user_id']).execute();
  return rooms.map((r) => ({ ...r, memberIds: members.filter((m) => m.room_id === r.id).map((m) => m.user_id) }));
}

export async function isMember(db: Db, roomId: number, userId: number): Promise<boolean> {
  const row = await db
    .selectFrom('room_members')
    .select('room_id')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .executeTakeFirst();
  return row !== undefined;
}

export async function memberIds(db: Db, roomId: number): Promise<number[]> {
  const rows = await db.selectFrom('room_members').select('user_id').where('room_id', '=', roomId).execute();
  return rows.map((r) => r.user_id);
}

export function listMembers(db: Db, roomId: number) {
  return db
    .selectFrom('room_members')
    .innerJoin('users', 'users.id', 'room_members.user_id')
    .select(['users.id', 'users.username', 'users.display_name', 'users.kind'])
    .where('room_members.room_id', '=', roomId)
    .orderBy('users.display_name')
    .execute();
}

export async function addMember(db: Db, roomId: number, userId: number, now = Date.now()): Promise<void> {
  await db
    .insertInto('room_members')
    .values({ room_id: roomId, user_id: userId, added_at: now })
    .onConflict((oc) => oc.doNothing())
    .execute();
}

export async function removeMember(db: Db, roomId: number, userId: number): Promise<boolean> {
  const r = await db
    .deleteFrom('room_members')
    .where('room_id', '=', roomId)
    .where('user_id', '=', userId)
    .executeTakeFirst();
  return Number(r.numDeletedRows) === 1;
}
