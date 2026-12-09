import { type ClientMessage, type ServerMessage, WS_CLOSE } from '@voicechat/shared';
import { create } from 'zustand';

type Listener = (message: ServerMessage) => void;

export const useConnection = create<{ status: 'connecting' | 'open' | 'offline' }>(() => ({ status: 'connecting' }));

/**
 * One WebSocket per tab for chat and presence. Reconnects with backoff; listeners refresh
 * whatever they show when a new "hello" arrives, so nothing is lost across a reconnect.
 */
class RealtimeClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private retry = 0;
  private timer: number | undefined;
  private stopped = false;
  onSessionEnded: () => void = () => {};

  start() {
    this.stopped = false;
    if (!this.socket) this.open();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private open() {
    useConnection.setState({ status: 'connecting' });
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.onopen = () => {
      this.retry = 0;
      useConnection.setState({ status: 'open' });
    };
    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      for (const l of this.listeners) l(message);
    };
    socket.onclose = (event) => {
      this.socket = null;
      useConnection.setState({ status: 'offline' });
      if (this.stopped) return;
      if (event.code === WS_CLOSE.unauthenticated) return this.onSessionEnded();
      const delay = Math.min(10_000, 500 * 2 ** this.retry++);
      this.timer = window.setTimeout(() => this.open(), delay);
    };
  }
}

export const realtime = new RealtimeClient();
