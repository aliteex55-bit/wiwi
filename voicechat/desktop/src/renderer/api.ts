import type { HostStatus, InviteAddress, JoinResult, LauncherState, PickerChoice, PickerInfo } from '../shared/ipc';

/** What the preload exposes to the app's own screens. */
export interface AppApi {
  state(): Promise<LauncherState>;
  join(input: string): Promise<JoinResult>;
  startHosting(): Promise<void>;
  stopHosting(): Promise<void>;
  setInviteAddress(address: InviteAddress): Promise<void>;
  openApp(): Promise<void>;
  copy(text: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  onHostStatus(callback: (status: HostStatus) => void): () => void;
  picker: { info(): Promise<PickerInfo>; choose(choice: PickerChoice): void; cancel(): void };
}

export const api = (window as unknown as { voicechatApp: AppApi }).voicechatApp;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  for (const child of children) if (child) el.append(child);
  return el;
}
