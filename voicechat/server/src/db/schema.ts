import type { Generated, Insertable, Selectable } from 'kysely';

// Timestamps are Unix milliseconds. Booleans are 0/1 integers (SQLite has no boolean type;
// Postgres would use real booleans, which only changes these declarations and the migrations).

export interface UsersTable {
  id: Generated<number>;
  username: string;
  display_name: string;
  /** Null for bots, which will authenticate another way. */
  password_hash: string | null;
  kind: 'human' | 'bot';
  is_admin: number;
  created_at: number;
}

export interface SessionsTable {
  id: Generated<number>;
  user_id: number;
  /** SHA-256 of the session token. The token itself only exists in the user's cookie. */
  token_hash: string;
  created_at: number;
  expires_at: number;
  last_seen_at: number;
}

export interface InvitesTable {
  id: Generated<number>;
  /** SHA-256 of the invite code. The code is shown once, when the invite is created. */
  code_hash: string;
  created_by: number | null;
  created_at: number;
  expires_at: number;
  max_uses: number;
  use_count: number;
  revoked_at: number | null;
  grants_admin: number;
}

export interface InviteRoomsTable {
  invite_id: number;
  room_id: number;
}

export interface RoomsTable {
  id: Generated<number>;
  name: string;
  created_by: number | null;
  created_at: number;
}

export interface RoomMembersTable {
  room_id: number;
  user_id: number;
  added_at: number;
}

export interface MessagesTable {
  id: Generated<number>;
  room_id: number;
  user_id: number | null;
  body: string;
  created_at: number;
}

export interface Database {
  users: UsersTable;
  sessions: SessionsTable;
  invites: InvitesTable;
  invite_rooms: InviteRoomsTable;
  rooms: RoomsTable;
  room_members: RoomMembersTable;
  messages: MessagesTable;
}

export type UserRow = Selectable<UsersTable>;
export type NewUser = Insertable<UsersTable>;
export type InviteRow = Selectable<InvitesTable>;
export type RoomRow = Selectable<RoomsTable>;
