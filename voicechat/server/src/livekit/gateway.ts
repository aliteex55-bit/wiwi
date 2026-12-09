import { RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import type { Config } from '../config';

/** What this app needs from LiveKit's server API. Tests replace it with a fake. */
export interface LiveKitGateway {
  listRoomNames(): Promise<string[]>;
  listParticipants(roomName: string): Promise<LiveKitParticipant[]>;
  removeParticipant(roomName: string, identity: string): Promise<void>;
  deleteRoom(roomName: string): Promise<void>;
}

export interface LiveKitParticipant {
  identity: string;
  screenShareTrackSids: string[];
}

export function createLiveKitGateway(config: Config): LiveKitGateway {
  const client = new RoomServiceClient(config.LIVEKIT_API_URL, config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET);
  return {
    async listRoomNames() {
      return (await client.listRooms()).map((r) => r.name);
    },
    async listParticipants(roomName) {
      return (await client.listParticipants(roomName)).map((p) => ({
        identity: p.identity,
        screenShareTrackSids: p.tracks.filter((t) => t.source === TrackSource.SCREEN_SHARE).map((t) => t.sid),
      }));
    },
    async removeParticipant(roomName, identity) {
      await client.removeParticipant(roomName, identity);
    },
    async deleteRoom(roomName) {
      await client.deleteRoom(roomName);
    },
  };
}
