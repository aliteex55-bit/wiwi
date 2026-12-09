import type { PublicUser } from '@voicechat/shared';
import { create } from 'zustand';
import { api } from './api/client';
import { ApiRequestError } from './api/http';

interface SessionState {
  status: 'loading' | 'anonymous' | 'authenticated';
  user: PublicUser | null;
  load(): Promise<void>;
  setUser(user: PublicUser): void;
  logout(): Promise<void>;
}

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  user: null,
  async load() {
    try {
      const { user } = await api.me();
      set({ status: 'authenticated', user });
    } catch (error) {
      if (!(error instanceof ApiRequestError)) console.error(error);
      set({ status: 'anonymous', user: null });
    }
  },
  setUser(user) {
    set({ status: 'authenticated', user });
  },
  async logout() {
    await api.logout().catch(() => undefined);
    // A full reload drops every connection and in-memory state from the old session.
    location.assign('/login');
  },
}));
