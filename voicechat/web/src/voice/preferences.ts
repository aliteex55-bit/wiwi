import { create } from 'zustand';

/** Per-device settings, kept in this browser (localStorage), never sent to the server. */
export interface VoicePreferences {
  audioInput?: string;
  audioOutput?: string;
  /** Volume per user id, 0–2 (100% = 1). */
  volumes: Record<number, number>;
  /** Volume for screen-share audio you are watching, 0–2. */
  streamVolume: number;
  /** What your own screen shares favour: smooth motion (games, video) or sharp detail (text, code). */
  shareMode: 'motion' | 'detail';
}

const KEY = 'voicechat.voice-preferences';

function load(): VoicePreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { volumes: {}, streamVolume: 1, shareMode: 'motion', ...saved };
  } catch {
    return { volumes: {}, streamVolume: 1, shareMode: 'motion' };
  }
}

export const usePreferences = create<VoicePreferences>(() => load());

usePreferences.subscribe((state) => {
  localStorage.setItem(KEY, JSON.stringify(state));
});

export const volumeFor = (userId: number | null) =>
  userId === null ? 1 : (usePreferences.getState().volumes[userId] ?? 1);
