/**
 * The bridge between pages and the app. The app's own screens (local files) get the launcher API;
 * a server's pages get only what the web app's platform layer needs (web/src/platform/types.ts).
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { HostStatus, InviteAddress, PickerChoice } from '../shared/ipc';

if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('voicechatApp', {
    state: () => ipcRenderer.invoke('launcher:state'),
    join: (input: string) => ipcRenderer.invoke('launcher:join', input),
    startHosting: () => ipcRenderer.invoke('launcher:host-start'),
    stopHosting: () => ipcRenderer.invoke('launcher:host-stop'),
    setInviteAddress: (address: InviteAddress) => ipcRenderer.invoke('launcher:host-set-address', address),
    openApp: () => ipcRenderer.invoke('launcher:open-app'),
    copy: (text: string) => ipcRenderer.invoke('launcher:copy', text),
    openExternal: (url: string) => ipcRenderer.invoke('launcher:open-external', url),
    onHostStatus: (callback: (status: HostStatus) => void) => {
      const listener = (_event: IpcRendererEvent, status: HostStatus) => callback(status);
      ipcRenderer.on('host:status', listener);
      return () => ipcRenderer.off('host:status', listener);
    },
    picker: {
      info: () => ipcRenderer.invoke('picker:info'),
      choose: (choice: PickerChoice) => ipcRenderer.send('picker:choose', choice),
      cancel: () => ipcRenderer.send('picker:cancel'),
    },
  });
} else {
  // The picker runs in the main process when getDisplayMedia() is called, so nothing to prepare here.
  const audio = process.platform === 'win32' ? 'system' : 'none';
  contextBridge.exposeInMainWorld('voicechatDesktop', {
    platform: {
      name: 'electron',
      canShareScreen: () => true,
      screenShareAudio: () => audio,
      prepareScreenShare: () => Promise.resolve(true),
    },
  });
}
