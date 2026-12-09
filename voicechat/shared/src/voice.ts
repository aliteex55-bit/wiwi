import type { UserKind } from './api';

/** Someone in a room's voice channel, as the server sees it (also shown to people not in voice). */
export interface VoiceParticipant {
  identity: string;
  userId: number;
  name: string;
  kind: UserKind;
  screenSharing: boolean;
}

export interface VoiceRoomState {
  roomId: number;
  participants: VoiceParticipant[];
}

export interface VoiceTokenResponse {
  /** LiveKit server address for the browser to connect to. */
  url: string;
  token: string;
  identity: string;
}

// Participant identities are assigned by the server when it signs the token and cannot be changed
// by the participant, so they are the trustworthy way to know who someone in a call is.
export const voiceIdentity = (userId: number) => `user-${userId}`;

export function userIdFromIdentity(identity: string): number | null {
  const match = /^user-(\d+)$/.exec(identity);
  return match ? Number(match[1]) : null;
}

/** Keys participants may set on themselves through LiveKit attributes. Clients read only these. */
export const VOICE_ATTRIBUTES = {
  deafened: 'deafened',
} as const;
