import type { VoiceParticipant } from '@voicechat/shared';
import { create } from 'zustand';
import { realtime } from '../realtime/socket';

/** Shared empty list: store selectors must return the same value when nothing changed. */
export const NOBODY: VoiceParticipant[] = [];

/** Who is in each room's voice channel, as reported by the server (visible without joining). */
export const useVoiceRooms = create<{ rooms: Record<number, VoiceParticipant[]> }>(() => ({ rooms: {} }));

realtime.subscribe((m) => {
  if (m.type === 'hello') {
    useVoiceRooms.setState({ rooms: Object.fromEntries(m.voice.map((v) => [v.roomId, v.participants])) });
  }
  if (m.type === 'voice.state') {
    useVoiceRooms.setState((s) => ({ rooms: { ...s.rooms, [m.roomId]: m.participants } }));
  }
});
