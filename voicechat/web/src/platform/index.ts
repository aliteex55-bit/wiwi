import { browserPlatform } from './browser';
import type { Platform } from './types';

export type { Platform } from './types';

// The desktop app exposes its implementation through its preload script (desktop/src/preload/index.ts).
declare global {
  interface Window {
    voicechatDesktop?: { platform: Platform };
  }
}

export const platform: Platform = window.voicechatDesktop?.platform ?? browserPlatform;
