import type { Platform } from './types';

const ua = navigator.userAgent;
const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
// Chrome, Edge, Brave, Opera and Electron are Chromium; Firefox and Safari are not.
const isChromium = brands ? brands.some((b) => b.brand === 'Chromium') : /Chrome\//.test(ua);
const isWindowsOrChromeOS = /Windows|CrOS/.test(ua);

export const browserPlatform: Platform = {
  name: 'browser',
  canShareScreen: () => typeof navigator.mediaDevices?.getDisplayMedia === 'function',
  screenShareAudio: () => (!isChromium ? 'none' : isWindowsOrChromeOS ? 'system' : 'tab'),
  prepareScreenShare: async () => true,
};
