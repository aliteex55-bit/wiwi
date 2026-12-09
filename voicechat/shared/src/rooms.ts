import { z } from 'zod';
import type { UserKind } from './api';

export const roomNameSchema = z.string().trim().min(1, 'Room name is required').max(48, 'At most 48 characters');
export const messageBodySchema = z.string().trim().min(1, 'Message is empty').max(4000, 'At most 4000 characters');

export const createRoomRequest = z.object({
  name: roomNameSchema,
  memberIds: z.array(z.number().int().positive()).max(500).default([]),
});
export type CreateRoomRequest = z.input<typeof createRoomRequest>;

export const renameRoomRequest = z.object({ name: roomNameSchema });

export interface Room {
  id: number;
  name: string;
}

/** Admin view of a room: includes who is in it, for managing membership. */
export interface AdminRoom extends Room {
  memberIds: number[];
}

export interface RoomMember {
  id: number;
  username: string;
  displayName: string;
  kind: UserKind;
  online: boolean;
}

export interface ChatMessage {
  id: number;
  roomId: number;
  author: { id: number; displayName: string; kind: UserKind } | null;
  body: string;
  createdAt: number;
}

export interface MessagePage {
  messages: ChatMessage[];
  /** True when older messages exist; ask again with before = the oldest id. */
  hasMore: boolean;
}
