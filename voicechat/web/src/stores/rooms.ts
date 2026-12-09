import type { Room, RoomMember } from '@voicechat/shared';
import { create } from 'zustand';
import { api } from '../api/client';
import { realtime } from '../realtime/socket';

interface RoomsState {
  rooms: Room[];
  loaded: boolean;
  members: Record<number, RoomMember[]>;
  load(): Promise<void>;
  loadMembers(roomId: number): Promise<void>;
}

export const useRooms = create<RoomsState>((set, get) => ({
  rooms: [],
  loaded: false,
  members: {},
  async load() {
    const { rooms } = await api.rooms();
    set({ rooms, loaded: true });
  },
  async loadMembers(roomId) {
    try {
      const { members } = await api.members(roomId);
      set({ members: { ...get().members, [roomId]: members } });
    } catch {
      // Not a member any more: the room list refresh will drop it.
    }
  },
}));

realtime.subscribe((m) => {
  if (m.type === 'hello' || m.type === 'rooms.changed') {
    const { load, loadMembers, members } = useRooms.getState();
    void load();
    for (const id of Object.keys(members)) void loadMembers(Number(id));
  }
});
