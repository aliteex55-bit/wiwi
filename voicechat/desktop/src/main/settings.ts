/** The few things the app remembers between launches, in settings.json in the app's data folder. */
import { app } from 'electron';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { InviteAddress } from '../shared/ipc';
import { DEFAULT_PORT } from './address';

export interface Settings {
  /** What to do on launch: reopen the joined server, start hosting again, or show the start screen. */
  mode: 'join' | 'host' | null;
  /** The server last joined (an origin like http://203.0.113.5:8080). */
  server: string | null;
  /** Plain-http servers this app lets use the microphone and screen capture (see address.ts). */
  trustedOrigins: string[];
  /** Page to open after a restart, e.g. an invite being redeemed. */
  pendingPath?: string;
  hostPort: number;
  /** Which address invite links use when hosting; null = decide from whether the router opened the ports. */
  inviteAddress: InviteAddress | null;
}

const defaults = (): Settings => ({
  mode: null,
  server: null,
  trustedOrigins: [],
  hostPort: DEFAULT_PORT,
  inviteAddress: null,
});

const file = () => join(app.getPath('userData'), 'settings.json');

export function loadSettings(): Settings {
  const s = defaults();
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings>;
    if (raw.mode === 'join' || raw.mode === 'host') s.mode = raw.mode;
    if (typeof raw.server === 'string') s.server = raw.server;
    if (Array.isArray(raw.trustedOrigins)) s.trustedOrigins = raw.trustedOrigins.filter((o) => typeof o === 'string');
    if (typeof raw.pendingPath === 'string' && raw.pendingPath.startsWith('/')) s.pendingPath = raw.pendingPath;
    if (Number.isInteger(raw.hostPort) && raw.hostPort! > 0 && raw.hostPort! < 65536) s.hostPort = raw.hostPort!;
    if (raw.inviteAddress === 'internet' || raw.inviteAddress === 'home') s.inviteAddress = raw.inviteAddress;
  } catch {
    // first launch, or an unreadable file: start fresh
  }
  return s;
}

export function saveSettings(s: Settings): void {
  mkdirSync(app.getPath('userData'), { recursive: true });
  const tmp = `${file()}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2));
  renameSync(tmp, file());
}
