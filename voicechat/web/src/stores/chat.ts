import type { ChatMessage } from '@voicechat/shared';
import { create } from 'zustand';
import { api } from '../api/client';
import { realtime } from '../realtime/socket';

export interface PendingMessage {
  nonce: string;
  body: string;
  error?: string;
}

export interface RoomChat {
  messages: ChatMessage[];
  pending: PendingMessage[];
  hasMore: boolean;
  loaded: boolean;
  loadingOlder: boolean;
}

const emptyRoom = (): RoomChat => ({ messages: [], pending: [], hasMore: false, loaded: false, loadingOlder: false });

function merge(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(existing.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

interface ChatState {
  rooms: Record<number, RoomChat>;
  loadLatest(roomId: number): Promise<void>;
  loadOlder(roomId: number): Promise<void>;
  send(roomId: number, body: string): boolean;
  dismiss(roomId: number, nonce: string): void;
}

export const useChat = create<ChatState>((set, get) => {
  const update = (roomId: number, fn: (room: RoomChat) => Partial<RoomChat>) => {
    const room = get().rooms[roomId] ?? emptyRoom();
    set({ rooms: { ...get().rooms, [roomId]: { ...room, ...fn(room) } } });
  };

  return {
    rooms: {},

    async loadLatest(roomId) {
      const page = await api.messages(roomId);
      update(roomId, (r) => ({
        messages: merge(r.messages, page.messages),
        // Only the first load decides whether older history exists; later refreshes keep what we know.
        hasMore: r.loaded ? r.hasMore : page.hasMore,
        loaded: true,
      }));
    },

    async loadOlder(roomId) {
      const room = get().rooms[roomId];
      if (!room || room.loadingOlder || !room.hasMore) return;
      update(roomId, () => ({ loadingOlder: true }));
      try {
        const page = await api.messages(roomId, room.messages[0]?.id);
        update(roomId, (r) => ({ messages: merge(r.messages, page.messages), hasMore: page.hasMore }));
      } finally {
        update(roomId, () => ({ loadingOlder: false }));
      }
    },

    send(roomId, body) {
      const nonce = crypto.randomUUID();
      if (!realtime.send({ type: 'chat.send', roomId, body, nonce })) return false;
      update(roomId, (r) => ({ pending: [...r.pending, { nonce, body }] }));
      return true;
    },

    dismiss(roomId, nonce) {
      update(roomId, (r) => ({ pending: r.pending.filter((p) => p.nonce !== nonce) }));
    },
  };
});

realtime.subscribe((m) => {
  const state = useChat.getState();
  if (m.type === 'chat.message') {
    const roomId = m.message.roomId;
    const room = state.rooms[roomId];
    if (!room) return; // Loaded with full history when the room is opened.
    useChat.setState({
      rooms: {
        ...state.rooms,
        [roomId]: {
          ...room,
          messages: merge(room.messages, [m.message]),
          pending: room.pending.filter((p) => p.nonce !== m.nonce),
        },
      },
    });
  }
  if (m.type === 'chat.error') {
    const rooms = { ...state.rooms };
    for (const [id, room] of Object.entries(rooms)) {
      if (room.pending.some((p) => p.nonce === m.nonce)) {
        rooms[Number(id)] = {
          ...room,
          pending: room.pending.map((p) => (p.nonce === m.nonce ? { ...p, error: m.message } : p)),
        };
      }
    }
    useChat.setState({ rooms });
  }
  if (m.type === 'hello') {
    // Reconnected: fill any gap in rooms we have open.
    for (const id of Object.keys(state.rooms)) void state.loadLatest(Number(id)).catch(() => undefined);
  }
});
