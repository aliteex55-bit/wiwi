import { z } from 'zod';
import type { PublicUser } from './api';
import { messageBodySchema, type ChatMessage } from './rooms';
import type { VoiceRoomState } from './voice';

/** Messages the browser sends over the WebSocket. */
export const clientMessage = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('chat.send'),
    roomId: z.number().int().positive(),
    body: messageBodySchema,
    /** Chosen by the sender to match the echo to its pending message. */
    nonce: z.string().min(1).max(64),
  }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

/** Messages the server pushes over the WebSocket. */
export type ServerMessage =
  | { type: 'hello'; user: PublicUser; online: number[]; voice: VoiceRoomState[] }
  | { type: 'chat.message'; message: ChatMessage; nonce?: string }
  | { type: 'chat.error'; nonce: string; message: string }
  | { type: 'presence'; userId: number; online: boolean }
  /** Your room list or a room's members changed: fetch them again. */
  | { type: 'rooms.changed' }
  /** Who is in a room's voice channel now. Sent to the room's members whenever it changes. */
  | ({ type: 'voice.state' } & VoiceRoomState)
  | { type: 'error'; message: string };

/** WebSocket close codes the client acts on. */
export const WS_CLOSE = {
  unauthenticated: 4401,
  badOrigin: 4403,
} as const;
