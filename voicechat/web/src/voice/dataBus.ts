import { userIdFromIdentity, voiceIdentity } from '@voicechat/shared';
import { type RemoteParticipant, type Room, RoomEvent } from 'livekit-client';

export interface DataSender {
  identity: string;
  /** The app's user id behind the sender (null for non-user participants). */
  userId: number | null;
}

export interface PublishOptions {
  /**
   * true (default): delivered and in order, like TCP. Use for edits and commands.
   * false: fastest, may drop. Use for cursor positions, meters, anything superseded quickly.
   */
  reliable?: boolean;
  /** Only these users receive it. Default: everyone in the room. */
  toUserIds?: number[];
}

type Handler<T> = (payload: T, from: DataSender) => void;

const APP_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
const sender = (identity: string): DataSender => ({ identity, userId: userIdFromIdentity(identity) });

/**
 * A general way for any app inside a voice room (a DAW session, a shared whiteboard, a bot) to
 * exchange its own real-time data with the other participants, without touching LiveKit directly.
 *
 * Each app gets its own namespace: topics are "app.<app>.<channel>", RPC methods "<app>.<method>",
 * so apps cannot collide with each other or with this app's own traffic.
 *
 * - publish / on:        small messages (keep under ~15 KB; lossy ones under ~1 KB)
 * - sendBytes / onBytes: large payloads of any size (chunked and reassembled by LiveKit)
 * - handle / call:       request and response to one participant (e.g. "may I control your PC?")
 *
 *   const bus = voice.dataBus('daw');
 *   bus?.on('transport', (bytes, from) => ...);
 *   bus?.publishJson('transport', { playing: true, beat: 17 });
 */
export class RoomDataBus {
  private readonly handlers = new Map<string, Set<Handler<Uint8Array>>>();
  private readonly byteHandlers = new Map<string, Set<Handler<Uint8Array>>>();
  private readonly rpcMethods = new Set<string>();

  constructor(
    private readonly room: Room,
    readonly app: string,
  ) {
    if (!APP_NAME.test(app)) throw new Error('App names use lowercase letters, digits and dashes (max 32).');
    room.on(RoomEvent.DataReceived, this.onData);
  }

  topic(channel: string): string {
    return `app.${this.app}.${channel}`;
  }

  async publish(channel: string, payload: Uint8Array | string, opts: PublishOptions = {}): Promise<void> {
    const bytes = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
    await this.room.localParticipant.publishData(bytes as Uint8Array<ArrayBuffer>, {
      reliable: opts.reliable ?? true,
      topic: this.topic(channel),
      destinationIdentities: opts.toUserIds?.map(voiceIdentity),
    });
  }

  publishJson(channel: string, value: unknown, opts?: PublishOptions): Promise<void> {
    return this.publish(channel, JSON.stringify(value), opts);
  }

  /** Listens on a channel. Returns a function that stops listening. */
  on(channel: string, handler: Handler<Uint8Array>): () => void {
    return this.add(this.handlers, this.topic(channel), handler);
  }

  onJson<T = unknown>(channel: string, handler: Handler<T>): () => void {
    return this.on(channel, (bytes, from) => handler(JSON.parse(new TextDecoder().decode(bytes)) as T, from));
  }

  async sendBytes(channel: string, bytes: Uint8Array, opts: { toUserIds?: number[]; name?: string } = {}) {
    await this.room.localParticipant.sendBytes(bytes, {
      topic: this.topic(channel),
      destinationIdentities: opts.toUserIds?.map(voiceIdentity),
      name: opts.name,
    });
  }

  onBytes(channel: string, handler: Handler<Uint8Array>): () => void {
    const topic = this.topic(channel);
    if (!this.byteHandlers.has(topic)) {
      // LiveKit allows one handler per topic; fan out to every subscriber here.
      this.room.registerByteStreamHandler(topic, async (reader, info) => {
        const chunks = await reader.readAll();
        const size = chunks.reduce((n, c) => n + c.byteLength, 0);
        const whole = new Uint8Array(size);
        let offset = 0;
        for (const c of chunks) {
          whole.set(c, offset);
          offset += c.byteLength;
        }
        for (const h of this.byteHandlers.get(topic) ?? []) h(whole, sender(info.identity));
      });
    }
    return this.add(this.byteHandlers, topic, handler);
  }

  /** Answers requests from other participants. The handler's return value is sent back. */
  handle(method: string, handler: (payload: string, from: DataSender) => Promise<string> | string): void {
    const name = `${this.app}.${method}`;
    this.rpcMethods.add(name);
    this.room.registerRpcMethod(name, async (data) => handler(data.payload, sender(data.callerIdentity)));
  }

  /** Asks one user's client something and waits for the answer (rejects on timeout or error). */
  call(userId: number, method: string, payload = '', timeoutMs = 10_000): Promise<string> {
    return this.room.localParticipant.performRpc({
      destinationIdentity: voiceIdentity(userId),
      method: `${this.app}.${method}`,
      payload,
      responseTimeout: timeoutMs,
    });
  }

  dispose() {
    this.room.off(RoomEvent.DataReceived, this.onData);
    for (const topic of this.byteHandlers.keys()) this.room.unregisterByteStreamHandler(topic);
    for (const name of this.rpcMethods) this.room.unregisterRpcMethod(name);
    this.handlers.clear();
    this.byteHandlers.clear();
    this.rpcMethods.clear();
  }

  private readonly onData = (payload: Uint8Array, participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
    if (!topic || !participant) return;
    for (const h of this.handlers.get(topic) ?? []) h(payload, sender(participant.identity));
  };

  private add(map: Map<string, Set<Handler<Uint8Array>>>, topic: string, handler: Handler<Uint8Array>) {
    const set = map.get(topic) ?? new Set();
    set.add(handler);
    map.set(topic, set);
    return () => set.delete(handler);
  }
}
