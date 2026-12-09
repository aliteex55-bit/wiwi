import { type VoiceParticipant, type VoiceRoomState, userIdFromIdentity } from '@voicechat/shared';
import type { Db } from '../db/connection';
import { isMember } from '../db/rooms';
import { findUserById } from '../db/users';
import { type LiveKitGateway, type LiveKitParticipant } from '../livekit/gateway';
import { livekitRoomName, roomIdFromLivekitName } from '../livekit/tokens';
import type { Hub } from './hub';

interface Entry {
  identity: string;
  userId: number;
  screenShares: Set<string>;
}

/**
 * Who is in each room's voice channel, so people can see it before joining.
 * LiveKit webhooks keep it current; a periodic sync with LiveKit's API repairs anything a lost
 * or reordered webhook got wrong (and rebuilds it after a server restart).
 */
export class VoicePresence {
  private readonly rooms = new Map<number, Map<string, Entry>>();
  private timer: NodeJS.Timeout | undefined;
  private syncFailing = false;

  constructor(
    private readonly db: Db,
    private readonly hub: Hub,
    private readonly livekit: LiveKitGateway,
  ) {}

  start(intervalMs = 30_000) {
    void this.sync();
    this.timer = setInterval(() => void this.sync(), intervalMs);
  }

  stop() {
    clearInterval(this.timer);
  }

  async snapshot(roomIds: number[]): Promise<VoiceRoomState[]> {
    const states: VoiceRoomState[] = [];
    for (const roomId of roomIds) {
      if (this.rooms.get(roomId)?.size) states.push(await this.state(roomId));
    }
    return states;
  }

  /** A participant connected. Anyone who is not (or no longer) a member is removed from the call. */
  async participantJoined(roomName: string | undefined, identity: string) {
    const roomId = roomIdFromLivekitName(roomName);
    if (roomId === null) return;
    const userId = userIdFromIdentity(identity);
    if (userId === null || !(await isMember(this.db, roomId, userId))) {
      await this.livekit.removeParticipant(livekitRoomName(roomId), identity).catch(() => undefined);
      return;
    }
    const room = this.rooms.get(roomId) ?? new Map<string, Entry>();
    if (!room.has(identity)) room.set(identity, { identity, userId, screenShares: new Set() });
    this.rooms.set(roomId, room);
    await this.publish(roomId);
  }

  async participantLeft(roomName: string | undefined, identity: string) {
    const roomId = roomIdFromLivekitName(roomName);
    if (roomId === null) return;
    if (this.rooms.get(roomId)?.delete(identity)) await this.publish(roomId);
  }

  async screenShareChanged(roomName: string | undefined, identity: string, trackSid: string, published: boolean) {
    const roomId = roomIdFromLivekitName(roomName);
    const entry = roomId === null ? undefined : this.rooms.get(roomId)?.get(identity);
    if (!entry || roomId === null) return;
    if (published) entry.screenShares.add(trackSid);
    else entry.screenShares.delete(trackSid);
    await this.publish(roomId);
  }

  async roomFinished(roomName: string | undefined) {
    const roomId = roomIdFromLivekitName(roomName);
    if (roomId !== null && this.rooms.delete(roomId)) await this.publish(roomId);
  }

  /** Disconnects people who lost access to a room. */
  async revoke(roomId: number, userIds: number[], roomDeleted: boolean) {
    const name = livekitRoomName(roomId);
    if (roomDeleted) {
      await this.livekit.deleteRoom(name).catch(() => undefined);
      this.rooms.delete(roomId);
      return;
    }
    const room = this.rooms.get(roomId);
    for (const userId of userIds) {
      for (const entry of [...(room?.values() ?? [])].filter((e) => e.userId === userId)) {
        await this.livekit.removeParticipant(name, entry.identity).catch(() => undefined);
        room?.delete(entry.identity);
      }
    }
    await this.publish(roomId);
  }

  /** Rebuilds the picture from LiveKit's API and announces rooms that changed. */
  async sync() {
    let names: string[];
    try {
      names = await this.livekit.listRoomNames();
      if (this.syncFailing) console.log('Reached LiveKit again.');
      this.syncFailing = false;
    } catch (error) {
      if (!this.syncFailing) console.warn(`Cannot reach LiveKit to read voice presence: ${(error as Error).message}`);
      this.syncFailing = true;
      return;
    }

    const seen = new Set<number>();
    for (const name of names) {
      const roomId = roomIdFromLivekitName(name);
      if (roomId === null) continue;
      seen.add(roomId);
      let participants: LiveKitParticipant[];
      try {
        participants = await this.livekit.listParticipants(name);
      } catch {
        continue;
      }
      const next = new Map<string, Entry>();
      for (const p of participants) {
        const userId = userIdFromIdentity(p.identity);
        if (userId === null) continue;
        next.set(p.identity, { identity: p.identity, userId, screenShares: new Set(p.screenShareTrackSids) });
      }
      if (!sameRoom(this.rooms.get(roomId), next)) {
        this.rooms.set(roomId, next);
        await this.publish(roomId);
      }
    }
    for (const roomId of [...this.rooms.keys()]) {
      if (!seen.has(roomId)) {
        this.rooms.delete(roomId);
        await this.publish(roomId);
      }
    }
  }

  private async state(roomId: number): Promise<VoiceRoomState> {
    const participants: VoiceParticipant[] = [];
    for (const entry of this.rooms.get(roomId)?.values() ?? []) {
      const user = await findUserById(this.db, entry.userId);
      if (!user) continue;
      participants.push({
        identity: entry.identity,
        userId: user.id,
        name: user.display_name,
        kind: user.kind,
        screenSharing: entry.screenShares.size > 0,
      });
    }
    return { roomId, participants };
  }

  private async publish(roomId: number) {
    await this.hub.sendToRoom(roomId, { type: 'voice.state', ...(await this.state(roomId)) });
  }
}

function sameRoom(a: Map<string, Entry> | undefined, b: Map<string, Entry>): boolean {
  if (!a || a.size !== b.size) return !a && b.size === 0;
  for (const [identity, entry] of b) {
    const other = a.get(identity);
    if (!other || other.screenShares.size !== entry.screenShares.size) return false;
    for (const sid of entry.screenShares) if (!other.screenShares.has(sid)) return false;
  }
  return true;
}
