import { type ServerMessage, WS_CLOSE, clientMessage } from '@voicechat/shared';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import type { Config } from '../config';
import type { Db } from '../db/connection';
import { insertMessage } from '../db/messages';
import { isMember, listRoomsForUser, memberIds } from '../db/rooms';
import { findSessionUser } from '../db/sessions';
import { toPublicUser } from '../db/users';
import { isSameOrigin } from '../http';
import type { VoicePresence } from './voicePresence';

interface Connection {
  socket: WebSocket;
  userId: number;
  sessionToken: string;
  alive: boolean;
  /** Simple token bucket for chat messages. */
  tokens: number;
  lastRefill: number;
}

const CHAT_BURST = 10;
const CHAT_PER_SECOND = 2;

/**
 * Keeps track of who is connected and pushes chat messages, presence and room changes to them.
 * Every message a client sends is checked against its session and room membership at that moment,
 * so logging out or being removed from a room takes effect immediately.
 */
export class Hub {
  private readonly byUser = new Map<number, Set<Connection>>();
  private heartbeat: NodeJS.Timeout | undefined;
  private voice: VoicePresence | undefined;

  constructor(private readonly ctx: { db: Db; config: Config }) {}

  setVoicePresence(voice: VoicePresence) {
    this.voice = voice;
  }

  isOnline(userId: number): boolean {
    return this.byUser.has(userId);
  }

  onlineUserIds(): number[] {
    return [...this.byUser.keys()];
  }

  sendToUsers(userIds: Iterable<number>, message: ServerMessage): void {
    const data = JSON.stringify(message);
    for (const id of userIds) {
      for (const conn of this.byUser.get(id) ?? []) conn.socket.send(data);
    }
  }

  broadcast(message: ServerMessage): void {
    this.sendToUsers(this.byUser.keys(), message);
  }

  /** Pushes a message to everyone who belongs to the room right now. */
  async sendToRoom(roomId: number, message: ServerMessage): Promise<void> {
    this.sendToUsers(await memberIds(this.ctx.db, roomId), message);
  }

  /** Closes the sockets opened with one session (used on logout). */
  closeSession(sessionToken: string): void {
    for (const set of this.byUser.values()) {
      for (const conn of set) {
        if (conn.sessionToken === sessionToken) conn.socket.close(WS_CLOSE.unauthenticated, 'Logged out');
      }
    }
  }

  register(app: FastifyInstance): void {
    app.get('/ws', { websocket: true }, (socket, request) => {
      if (!isSameOrigin(request)) return socket.close(WS_CLOSE.badOrigin, 'Cross-site connection refused');
      if (!request.user || !request.sessionToken) return socket.close(WS_CLOSE.unauthenticated, 'Please log in');
      this.attach(socket, request.user.id, request.sessionToken, request.user);
    });

    this.heartbeat = setInterval(() => {
      for (const set of this.byUser.values()) {
        for (const conn of set) {
          if (!conn.alive) conn.socket.terminate();
          else {
            conn.alive = false;
            conn.socket.ping();
          }
        }
      }
    }, 30_000);
    app.addHook('onClose', async () => {
      clearInterval(this.heartbeat);
      for (const set of this.byUser.values()) for (const conn of set) conn.socket.terminate();
    });
  }

  private attach(socket: WebSocket, userId: number, sessionToken: string, user: Parameters<typeof toPublicUser>[0]) {
    const conn: Connection = { socket, userId, sessionToken, alive: true, tokens: CHAT_BURST, lastRefill: Date.now() };
    const firstConnection = !this.byUser.has(userId);
    const set = this.byUser.get(userId) ?? new Set();
    set.add(conn);
    this.byUser.set(userId, set);

    socket.on('pong', () => {
      conn.alive = true;
    });
    socket.on('message', (data) => {
      void this.handle(conn, data.toString()).catch((error) => {
        console.error('WebSocket message failed', error);
        this.send(conn, { type: 'error', message: 'Something went wrong on the server.' });
      });
    });
    socket.on('close', () => {
      set.delete(conn);
      if (set.size === 0) {
        this.byUser.delete(userId);
        this.broadcast({ type: 'presence', userId, online: false });
      }
    });

    if (firstConnection) this.broadcast({ type: 'presence', userId, online: true });
    void this.sendHello(conn, user);
  }

  private async sendHello(conn: Connection, user: Parameters<typeof toPublicUser>[0]) {
    const roomIds = (await listRoomsForUser(this.ctx.db, user.id)).map((r) => r.id);
    const voice = (await this.voice?.snapshot(roomIds)) ?? [];
    this.send(conn, { type: 'hello', user: toPublicUser(user), online: this.onlineUserIds(), voice });
  }

  private send(conn: Connection, message: ServerMessage) {
    conn.socket.send(JSON.stringify(message));
  }

  private takeToken(conn: Connection): boolean {
    const now = Date.now();
    conn.tokens = Math.min(CHAT_BURST, conn.tokens + ((now - conn.lastRefill) / 1000) * CHAT_PER_SECOND);
    conn.lastRefill = now;
    if (conn.tokens < 1) return false;
    conn.tokens -= 1;
    return true;
  }

  private async handle(conn: Connection, raw: string) {
    const { db, config } = this.ctx;

    // The session may have ended since the socket opened.
    const session = await findSessionUser(db, conn.sessionToken, config.SESSION_TTL_DAYS);
    if (!session) return conn.socket.close(WS_CLOSE.unauthenticated, 'Session ended');

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return this.send(conn, { type: 'error', message: 'Malformed message.' });
    }
    const parsed = clientMessage.safeParse(json);
    if (!parsed.success) {
      const nonce = (json as { nonce?: unknown })?.nonce;
      const message = parsed.error.issues[0]?.message ?? 'Invalid message.';
      return typeof nonce === 'string'
        ? this.send(conn, { type: 'chat.error', nonce, message })
        : this.send(conn, { type: 'error', message });
    }

    const msg = parsed.data;
    switch (msg.type) {
      case 'chat.send': {
        if (!(await isMember(db, msg.roomId, session.user.id))) {
          return this.send(conn, { type: 'chat.error', nonce: msg.nonce, message: 'Room not found.' });
        }
        if (!this.takeToken(conn)) {
          return this.send(conn, { type: 'chat.error', nonce: msg.nonce, message: 'Slow down a little.' });
        }
        const message = await insertMessage(db, msg.roomId, session.user.id, msg.body);
        await this.sendToRoom(msg.roomId, { type: 'chat.message', message, nonce: msg.nonce });
        return;
      }
    }
  }
}
