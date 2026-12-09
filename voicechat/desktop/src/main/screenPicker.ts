/**
 * Screen sharing in the desktop app. A browser shows its own picker for getDisplayMedia(); Electron
 * does not, so the app answers that same call (made by livekit-client in the web app) with its own
 * picker window listing screens and windows. On Windows the computer's sound can be included.
 */
import {
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  session,
  systemPreferences,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';
import type { PickerChoice, PickerInfo } from '../shared/ipc';
import { paths } from './paths';

interface Options {
  /** The server origin allowed to capture, or null when none is open. */
  trustedOrigin: () => string | null;
  parent: () => BrowserWindow | null;
}

interface Pending {
  window: BrowserWindow;
  audioRequested: boolean;
  resolve: (choice: PickerChoice | null) => void;
}

export function installScreenPicker({ trustedOrigin, parent }: Options): void {
  let pending: Pending | null = null;

  const fromPicker = (event: IpcMainEvent | IpcMainInvokeEvent) => pending?.window.webContents === event.sender;

  function pick(audioRequested: boolean): Promise<PickerChoice | null> {
    const owner = parent();
    const window = new BrowserWindow({
      parent: owner ?? undefined,
      modal: process.platform !== 'darwin', // a sheet on macOS would cover the thumbnails awkwardly
      width: 820,
      height: 600,
      minWidth: 560,
      minHeight: 420,
      title: 'Share your screen',
      backgroundColor: '#0e1014',
      minimizable: false,
      autoHideMenuBar: true,
      show: false,
      webPreferences: { preload: paths.preload(), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    window.setMenu(null);
    window.once('ready-to-show', () => window.show());
    return new Promise((resolve) => {
      pending = {
        window,
        audioRequested,
        resolve: (choice) => {
          pending = null;
          resolve(choice);
          if (!window.isDestroyed()) window.close();
        },
      };
      window.on('closed', () => pending?.window === window && pending.resolve(null));
      void window.loadFile(paths.renderer('picker.html'));
    });
  }

  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const origin = trustedOrigin();
    let requester: string | null = null;
    try {
      requester = new URL(request.securityOrigin).origin; // Electron may add a trailing slash
    } catch {
      // not a page we serve
    }
    if (!origin || requester !== origin || pending) return callback(null);
    pick(request.audioRequested)
      .then(async (choice) => {
        if (!choice) return callback(null);
        const sources = await desktopCapturer.getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 0, height: 0 },
        });
        const source = sources.find((s) => s.id === choice.sourceId);
        if (!source) return callback(null);
        const systemAudio = choice.shareAudio && request.audioRequested && process.platform === 'win32';
        callback(systemAudio ? { video: source, audio: 'loopback' } : { video: source });
      })
      .catch(() => callback(null));
  });

  ipcMain.handle('picker:info', async (event): Promise<PickerInfo> => {
    if (!fromPicker(event) || !pending) throw new Error('Not the picker');
    const needsScreenPermission =
      process.platform === 'darwin' &&
      ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('screen'));
    const ownWindows = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()));
    // The system occasionally reports nothing on the first try (for example right after permission
    // was granted), so try a few times before showing an empty picker.
    let sources: Electron.DesktopCapturerSource[] = [];
    for (let attempt = 0; attempt < 4 && !sources.length; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 600));
      sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 480, height: 270 },
      });
    }
    return {
      sources: sources
        .filter((s) => !ownWindows.has(s.id))
        .map((s) => ({
          id: s.id,
          name: s.name,
          kind: s.id.startsWith('screen:') ? 'screen' : 'window',
          thumbnail: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
        })),
      canShareSystemAudio: process.platform === 'win32' && pending.audioRequested,
      needsScreenPermission,
    };
  });

  ipcMain.on('picker:choose', (event, choice: PickerChoice) => {
    if (!fromPicker(event) || !pending) return;
    if (typeof choice?.sourceId !== 'string') return;
    pending.resolve({ sourceId: choice.sourceId, shareAudio: choice.shareAudio === true });
  });

  ipcMain.on('picker:cancel', (event) => {
    if (fromPicker(event)) pending?.resolve(null);
  });
}
