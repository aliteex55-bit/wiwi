import { voiceIdentity } from '@voicechat/shared';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import type { Config } from '../config';
import type { UserRow } from '../db/schema';

export const livekitRoomName = (roomId: number) => `room-${roomId}`;

export function roomIdFromLivekitName(name: string | undefined): number | null {
  const match = /^room-(\d+)$/.exec(name ?? '');
  return match ? Number(match[1]) : null;
}

/** Long enough to connect; LiveKit refreshes the token itself for as long as the participant stays connected. */
export const VOICE_TOKEN_TTL_SECONDS = 5 * 60;

/**
 * Signs a LiveKit access token for one room. People and bots go through this same function;
 * a bot is marked as LiveKit's "agent" kind so clients can tell (participant.isAgent).
 *
 * Permissions are the minimum for this app: microphone, screen share and its audio, data messages.
 * No camera, no admin rights, no other rooms.
 */
export function createVoiceToken(config: Config, user: UserRow, roomId: number): Promise<string> {
  const token = new AccessToken(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET, {
    identity: voiceIdentity(user.id),
    name: user.display_name,
    ttl: VOICE_TOKEN_TTL_SECONDS,
    attributes: { kind: user.kind },
  });
  if (user.kind === 'bot') token.kind = 'agent';
  token.addGrant({
    room: livekitRoomName(roomId),
    roomJoin: true,
    canSubscribe: true,
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
    canPublishData: true,
    // Lets a participant publish small status flags such as "deafened". Clients show names from the
    // server's member list (keyed by identity, which cannot be changed), not self-reported names.
    canUpdateOwnMetadata: true,
  });
  return token.toJwt();
}
