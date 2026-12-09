import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp, type AppContext, type AppDeps } from '../src/app';
import { loadConfig } from '../src/config';
import { openDatabase, type Db } from '../src/db/connection';
import { createInvite } from '../src/db/invites';
import type { LiveKitGateway, LiveKitParticipant } from '../src/livekit/gateway';

export const testConfig = () =>
  loadConfig({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    LIVEKIT_API_KEY: 'testkey',
    LIVEKIT_API_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    LIVEKIT_API_URL: 'http://livekit.invalid:7880',
  });

/** Stands in for LiveKit's server API and records what the app asked it to do. */
export class FakeLiveKit implements LiveKitGateway {
  rooms = new Map<string, LiveKitParticipant[]>();
  removed: { room: string; identity: string }[] = [];
  deletedRooms: string[] = [];
  async listRoomNames() {
    return [...this.rooms.keys()];
  }
  async listParticipants(room: string) {
    return this.rooms.get(room) ?? [];
  }
  async removeParticipant(room: string, identity: string) {
    this.removed.push({ room, identity });
  }
  async deleteRoom(room: string) {
    this.deletedRooms.push(room);
  }
}

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  livekit: FakeLiveKit;
  /** Runs the periodic sync with LiveKit once. */
  syncVoice(): Promise<void>;
  close(): Promise<void>;
}

export async function createTestApp(overrides: Partial<AppDeps> = {}): Promise<TestApp> {
  const db = await openDatabase(':memory:');
  const livekit = new FakeLiveKit();
  let voice: AppContext['voice'] | undefined;
  const app = await buildApp({
    config: testConfig(),
    db,
    authRateLimit: { max: 1000, timeWindow: 60_000 },
    livekit,
    onContext: (ctx) => {
      voice = ctx.voice;
    },
    ...overrides,
  });
  return {
    app,
    db,
    livekit,
    syncVoice: () => voice!.sync(),
    async close() {
      await app.close();
      await db.destroy();
    },
  };
}

export function sessionCookie(res: LightMyRequestResponse): string {
  const cookie = res.cookies.find((c) => c.name === 'vc_session');
  if (!cookie) throw new Error(`No session cookie in response (${res.statusCode}: ${res.body})`);
  return `vc_session=${cookie.value}`;
}

let counter = 0;

/** Creates a user through the real signup flow and returns their session cookie. */
export async function signUp(t: TestApp, opts: { admin?: boolean; username?: string } = {}) {
  const { code } = await createInvite(t.db, {
    createdBy: null,
    expiresInHours: 1,
    maxUses: 1,
    grantsAdmin: opts.admin,
  });
  const username = opts.username ?? `user${++counter}`;
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/auth/signup',
    payload: { inviteCode: code, username, displayName: username, password: 'correct horse battery' },
  });
  if (res.statusCode !== 201) throw new Error(`signup failed: ${res.statusCode} ${res.body}`);
  return { cookie: sessionCookie(res), user: res.json().user as { id: number; username: string; isAdmin: boolean } };
}

export async function createRoomAs(t: TestApp, adminCookie: string, name: string, memberIds: number[] = []) {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/rooms',
    headers: { cookie: adminCookie },
    payload: { name, memberIds },
  });
  if (res.statusCode !== 201) throw new Error(`room create failed: ${res.statusCode} ${res.body}`);
  return res.json().room as { id: number; name: string };
}

/** A WebSocket test client that records every message so tests can wait for specific ones. */
export class WsClient {
  readonly messages: any[] = [];
  private waiters: { pred: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  closeCode: number | undefined;

  constructor(readonly socket: import('ws').WebSocket) {
    socket.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      this.messages.push(msg);
      this.waiters = this.waiters.filter((w) => {
        if (!w.pred(msg)) return true;
        w.resolve(msg);
        return false;
      });
    });
    socket.on('close', (code) => {
      this.closeCode = code;
    });
  }

  next(pred: (m: any) => boolean, timeoutMs = 2000): Promise<any> {
    const found = this.messages.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for a WebSocket message')), timeoutMs);
      this.waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
      });
    });
  }

  send(msg: unknown) {
    this.socket.send(JSON.stringify(msg));
  }

  closed(timeoutMs = 2000): Promise<number> {
    if (this.closeCode !== undefined) return Promise.resolve(this.closeCode);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for close')), timeoutMs);
      this.socket.once('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
  }

  close() {
    this.socket.close();
  }
}

export async function listen(t: TestApp): Promise<string> {
  await t.app.listen({ host: '127.0.0.1', port: 0 });
  const addr = t.app.server.address();
  if (!addr || typeof addr === 'string') throw new Error('no address');
  return `127.0.0.1:${addr.port}`;
}

export async function connectWs(host: string, cookie?: string, origin = `http://${host}`): Promise<WsClient> {
  const { WebSocket } = await import('ws');
  const socket = new WebSocket(`ws://${host}/ws`, { headers: { ...(cookie ? { cookie } : {}), origin } });
  const client = new WsClient(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
  return client;
}
