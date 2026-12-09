import { browserPlatform } from './browser';
import type { Platform } from './types';

export type { Platform } from './types';

// The desktop app will expose its implementation through its preload script; until then, browser only.
declare global {
  interface Window {
    voicechatDesktop?: { platform: Platform };
  }
}

export const platform: Platform = window.voicechatDesktop?.platform ?? browserPlatform;
