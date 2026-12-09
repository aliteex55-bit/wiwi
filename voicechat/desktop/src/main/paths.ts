/** Where the app's pieces live, in development and in an installed copy. */
import { app } from 'electron';
import { join } from 'node:path';

const exe = process.platform === 'win32' ? 'livekit-server.exe' : 'livekit-server';

export const paths = {
  preload: () => join(__dirname, 'preload.cjs'),
  serverWorker: () => join(__dirname, 'server-worker.cjs'),
  renderer: (file: string) => join(__dirname, 'renderer', file),
  /** The web app the hosted server serves. */
  webDist: () =>
    process.env.VOICECHAT_WEB_DIST ??
    (app.isPackaged ? join(process.resourcesPath, 'web') : join(app.getAppPath(), '..', 'web', 'dist')),
  /** LiveKit's server program, shipped with the app (development: fetched into vendor/ by a script). */
  livekit: () =>
    process.env.VOICECHAT_LIVEKIT_BIN ??
    (app.isPackaged ? join(process.resourcesPath, 'livekit', exe) : join(app.getAppPath(), 'vendor', 'livekit', exe)),
  /** Database, LiveKit keys and logs when hosting. */
  hostData: () => join(app.getPath('userData'), 'host'),
};
