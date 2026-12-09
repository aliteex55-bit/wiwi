import type { ChatMessage, MessagePage } from '@voicechat/shared';
import type { Db } from './connection';

const baseQuery = (db: Db) =>
  db
    .selectFrom('messages')
    .leftJoin('users', 'users.id', 'messages.user_id')
    .select([
      'messages.id',
      'messages.room_id',
      'messages.body',
      'messages.created_at',
      'users.id as author_id',
      'users.display_name as author_name',
      'users.kind as author_kind',
    ]);

type Row = Awaited<ReturnType<ReturnType<typeof baseQuery>['executeTakeFirstOrThrow']>>;

function toChatMessage(r: Row): ChatMessage {
  return {
    id: r.id,
    roomId: r.room_id,
    body: r.body,
    createdAt: r.created_at,
    author:
      r.author_id === null
        ? null
        : { id: r.author_id, displayName: r.author_name ?? '', kind: r.author_kind ?? 'human' },
  };
}

export async function insertMessage(db: Db, roomId: number, userId: number, body: string, now = Date.now()) {
  const { id } = await db
    .insertInto('messages')
    .values({ room_id: roomId, user_id: userId, body, created_at: now })
    .returning('id')
    .executeTakeFirstOrThrow();
  return toChatMessage(await baseQuery(db).where('messages.id', '=', id).executeTakeFirstOrThrow());
}

/** Newest messages first from the database, returned oldest-first for display. */
export async function listMessages(
  db: Db,
  roomId: number,
  opts: { before?: number; limit: number },
): Promise<MessagePage> {
  let q = baseQuery(db).where('messages.room_id', '=', roomId);
  if (opts.before) q = q.where('messages.id', '<', opts.before);
  const rows = await q
    .orderBy('messages.id', 'desc')
    .limit(opts.limit + 1)
    .execute();
  const hasMore = rows.length > opts.limit;
  return { messages: rows.slice(0, opts.limit).reverse().map(toChatMessage), hasMore };
}
