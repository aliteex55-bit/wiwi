/** Types shared by the main process, the preload bridge and the app's own screens. */

export type HostState = 'stopped' | 'starting' | 'running' | 'error';

/** Whether the router let us open the ports friends outside the home need. */
export type RouterStatus = 'checking' | 'opened' | 'no-upnp' | 'shared-ip' | 'unknown';

export type InviteAddress = 'internet' | 'home';

export interface HostStatus {
  state: HostState;
  /** What is happening right now while starting, or what went wrong. */
  message?: string;
  port: number;
  /** Address on this computer, always works for the host. */
  localUrl?: string;
  /** Address for people on the same Wi-Fi or network. */
  homeUrl?: string;
  /** Address for people anywhere, if we could find the public IP. */
  internetUrl?: string;
  router: RouterStatus;
  /** Which address invite links use. */
  inviteAddress: InviteAddress;
  /** The ports friends outside the home need forwarded, for manual setup. */
  ports: { tcp: number[]; udp: number[] };
  lanIp?: string;
}

export interface LauncherState {
  mode: 'join' | 'host' | null;
  /** The server last joined, if any. */
  server: string | null;
  host: HostStatus;
  platform: NodeJS.Platform;
  version: string;
}

export interface JoinResult {
  ok: boolean;
  error?: string;
}

export interface CaptureSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnail: string;
}

export interface PickerInfo {
  sources: CaptureSource[];
  /** Whether "share my computer's sound" can be offered (Windows only). */
  canShareSystemAudio: boolean;
  /** macOS: screen recording permission is missing. */
  needsScreenPermission: boolean;
}

export interface PickerChoice {
  sourceId: string;
  shareAudio: boolean;
}
