/**
 * The Voicechat desktop app. One window shows either the app's own start and hosting screens
 * (local files) or the Voicechat web app from a server: a friend's, or the one this PC hosts.
 */
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  session,
  shell,
  systemPreferences,
  type IpcMainInvokeEvent,
  type MediaAccessPermissionRequest,
  type MenuItemConstructorOptions,
} from 'electron';
import { pathToFileURL } from 'node:url';
import type { InviteAddress, JoinResult, LauncherState } from '../shared/ipc';
import { needsInsecureOriginException, parseServerInput, sameOrigin } from './address';
import { HostManager } from './host/hostManager';
import { paths } from './paths';
import { installScreenPicker } from './screenPicker';
import { loadSettings, saveSettings } from './settings';

// A separate profile (settings, sign-in, hosted data) for testing two copies on one PC.
if (process.env.VOICECHAT_USER_DATA) app.setPath('userData', process.env.VOICECHAT_USER_DATA);

const settings = loadSettings();
// Chromium allows the microphone and screen capture only on HTTPS or this computer. Servers hosted
// on a friend's PC are plain http://, so trust exactly the ones this person chose to join. The list
// is fixed at launch, which is why joining a new one restarts the app.
const insecureExceptions = settings.trustedOrigins.filter(needsInsecureOriginException);
if (insecureExceptions.length) {
  app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', insecureExceptions.join(','));
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const host = new HostManager({
  dataDir: paths.hostData(),
  livekitBinary: paths.livekit(),
  webDist: paths.webDist(),
  serverWorker: paths.serverWorker(),
});

let win: BrowserWindow | null = null;
/** The server origin currently shown, which alone may use the microphone and screen capture. */
let appOrigin: string | null = null;
let quitting = false;

const isMac = process.platform === 'darwin';
const launcherUrl = pathToFileURL(paths.renderer('launcher.html')).href;

function showLauncher(page: 'home' | 'host', error?: string) {
  appOrigin = null;
  void win?.loadFile(paths.renderer('launcher.html'), { hash: page, query: error ? { error } : undefined });
}

function openServer(origin: string, path = '/') {
  appOrigin = origin;
  void win?.loadURL(new URL(path, origin).href);
}

/** Opens what the app is set up for: the hosted server, the joined one, or the start screen. */
function openCurrent() {
  if (settings.mode === 'host') {
    if (host.status.state === 'running' && host.status.localUrl) openServer(host.status.localUrl);
    else showLauncher('host');
  } else if (settings.mode === 'join' && settings.server) {
    openServer(settings.server);
  } else {
    showLauncher('home');
  }
}

function openExternal(url: string) {
  if (/^https?:\/\//i.test(url) || url.startsWith('mailto:')) void shell.openExternal(url);
}

function isOwnPage(url: string) {
  return url.split(/[?#]/)[0] === launcherUrl.split(/[?#]/)[0];
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 560,
    title: 'Voicechat',
    backgroundColor: '#0e1014',
    show: false,
    webPreferences: { preload: paths.preload(), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const w = win;
  w.once('ready-to-show', () => w.show());

  // Links in chat open in the normal browser; the window only ever shows our pages or the server.
  w.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (event, url) => {
    if (isOwnPage(url) || (appOrigin && sameOrigin(url, appOrigin))) return;
    event.preventDefault();
    openExternal(url);
  });
  w.webContents.on('did-fail-load', (_event, code, _description, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || !appOrigin || !sameOrigin(url, appOrigin)) return; // -3: navigation replaced
    const origin = appOrigin;
    if (settings.mode === 'host') showLauncher('host');
    else
      showLauncher(
        'home',
        `Couldn't reach ${origin}. Is your friend's Voicechat open? Try again, or paste a new invite link.`,
      );
  });

  w.on('close', (event) => {
    if (quitting || !host.active) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(w, {
      type: 'question',
      buttons: ['Close and stop hosting', 'Keep open'],
      defaultId: 1,
      cancelId: 1,
      message: 'Close Voicechat?',
      detail: 'Your friends are connected to this PC. Closing Voicechat stops the server and disconnects them.',
    });
    if (choice === 0) {
      quitting = true;
      app.quit();
    }
  });
  w.on('closed', () => (win = null));
}

function buildMenu() {
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    {
      label: 'Voicechat',
      submenu: [
        { label: 'Open Voicechat', accelerator: 'CmdOrCtrl+Shift+O', click: openCurrent },
        { label: 'Hosting on this PC…', click: () => showLauncher('host') },
        { label: 'Join friends (change server)…', click: () => showLauncher('home') },
        ...(isMac ? [] : [{ type: 'separator' } as const, { role: 'quit', label: 'Quit Voicechat' } as const]),
      ],
    },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupPermissions() {
  const allowed = new Set(['media', 'display-capture', 'clipboard-sanitized-write', 'fullscreen', 'speaker-selection']);
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    let origin: string | null = null;
    try {
      origin = new URL(details.requestingUrl).origin;
    } catch {
      // not a URL we serve
    }
    if (!appOrigin || origin !== appOrigin || !allowed.has(permission)) return callback(false);
    const mediaTypes = (details as MediaAccessPermissionRequest).mediaTypes ?? [];
    if (isMac && permission === 'media' && mediaTypes.includes('audio')) {
      // macOS asks the person once; the answer is remembered in System Settings.
      systemPreferences.askForMediaAccess('microphone').then(callback, () => callback(false));
      return;
    }
    callback(true);
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
    return !!appOrigin && requestingOrigin === appOrigin && allowed.has(permission);
  });
}

async function startHosting(openWhenReady: boolean) {
  settings.mode = 'host';
  saveSettings(settings);
  try {
    const started = await host.start({ port: settings.hostPort, inviteAddress: settings.inviteAddress });
    if (openWhenReady) openServer(started.localUrl, started.firstRunPath ?? '/');
  } catch {
    // The hosting screen shows what went wrong.
  }
}

async function reachable(origin: string): Promise<boolean> {
  try {
    const res = await fetch(new URL('/api/health', origin), { signal: AbortSignal.timeout(8000) });
    return res.ok && (await res.json())?.ok === true;
  } catch {
    return false;
  }
}

async function join(input: string): Promise<JoinResult> {
  const target = parseServerInput(input);
  if (!target) {
    return { ok: false, error: 'Paste the whole invite link your friend sent, like http://203.0.113.5:8080/invite/…' };
  }
  if (!(await reachable(target.origin))) {
    return {
      ok: false,
      error: `Couldn't reach ${target.origin}. Check the link, and that your friend's Voicechat is open and hosting.`,
    };
  }
  if (host.active) await host.stop(); // joining someone else ends hosting here
  settings.mode = 'join';
  settings.server = target.origin;
  if (needsInsecureOriginException(target.origin)) {
    if (!settings.trustedOrigins.includes(target.origin)) settings.trustedOrigins.push(target.origin);
    if (!insecureExceptions.includes(target.origin)) {
      // Takes effect only at launch: restart straight into the invite.
      settings.pendingPath = target.path;
      saveSettings(settings);
      quitting = true;
      // Tests reopen the app themselves, so they can keep control of it.
      if (!process.env.VOICECHAT_TEST_NO_RELAUNCH) app.relaunch();
      app.exit(0);
      return { ok: true };
    }
  }
  saveSettings(settings);
  openServer(target.origin, target.path);
  return { ok: true };
}

function registerIpc() {
  // Only the app's own screens may call these, never a server's pages.
  const handle = <A extends unknown[], R>(channel: string, fn: (...args: A) => R) =>
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!isOwnPage(event.senderFrame?.url ?? '')) throw new Error('Not allowed');
      return fn(...(args as A));
    });

  handle('launcher:state', (): LauncherState => ({
    mode: settings.mode,
    server: settings.server,
    host: host.status,
    platform: process.platform,
    version: app.getVersion(),
  }));
  handle('launcher:join', (input: unknown) => join(String(input ?? '')));
  handle('launcher:host-start', () => {
    void startHosting(true);
  });
  handle('launcher:host-stop', async () => {
    await host.stop();
    settings.mode = null;
    saveSettings(settings);
  });
  handle('launcher:host-set-address', async (address: unknown) => {
    if (address !== 'internet' && address !== 'home') return;
    settings.inviteAddress = address as InviteAddress;
    saveSettings(settings);
    await host.restart({ port: settings.hostPort, inviteAddress: settings.inviteAddress }).catch(() => {});
  });
  handle('launcher:open-app', openCurrent);
  handle('launcher:copy', (text: unknown) => clipboard.writeText(String(text ?? '')));
  handle('launcher:open-external', (url: unknown) => {
    const u = String(url ?? '');
    if (isMac && u.startsWith('x-apple.systempreferences:')) void shell.openExternal(u);
    else openExternal(u);
  });

  host.on('status', (status) => {
    if (win && isOwnPage(win.webContents.getURL())) win.webContents.send('host:status', status);
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    setupPermissions();
    registerIpc();
    installScreenPicker({ trustedOrigin: () => appOrigin, parent: () => win });
    createWindow();
    buildMenu();

    if (settings.mode === 'host') {
      showLauncher('host');
      void startHosting(true);
    } else if (settings.mode === 'join' && settings.server) {
      const path = settings.pendingPath ?? '/';
      if (settings.pendingPath) {
        settings.pendingPath = undefined;
        saveSettings(settings);
      }
      openServer(settings.server, path);
    } else {
      showLauncher('home');
    }
  });

  app.on('before-quit', () => (quitting = true));
  app.on('will-quit', (event) => {
    if (!host.active) return;
    event.preventDefault();
    void host.stop().finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}
