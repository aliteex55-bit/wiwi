import type {
  CreateInviteRequest,
  CreateInviteResponse,
  InviteCheckResponse,
  InviteSummary,
  LoginRequest,
  PublicUser,
  SignupRequest,
} from '@voicechat/shared';
import { http } from './http';

/** Every call the web app makes to the backend, in one place. */
export const api = {
  me: () => http.get<{ user: PublicUser }>('/api/auth/me'),
  login: (body: LoginRequest) => http.post<{ user: PublicUser }>('/api/auth/login', body),
  signup: (body: SignupRequest) => http.post<{ user: PublicUser }>('/api/auth/signup', body),
  logout: () => http.post<void>('/api/auth/logout'),
  checkInvite: (code: string) => http.get<InviteCheckResponse>(`/api/invites/${encodeURIComponent(code)}`),

  admin: {
    invites: () => http.get<{ invites: InviteSummary[] }>('/api/admin/invites'),
    createInvite: (body: CreateInviteRequest) => http.post<CreateInviteResponse>('/api/admin/invites', body),
    revokeInvite: (id: number) => http.del<void>(`/api/admin/invites/${id}`),
    users: () => http.get<{ users: PublicUser[] }>('/api/admin/users'),
  },
};
