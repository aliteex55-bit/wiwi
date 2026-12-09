import type {
  AdminRoom,
  CreateRoomRequest,
  MessagePage,
  Room,
  RoomMember,
  CreateInviteRequest,
  CreateInviteResponse,
  InviteCheckResponse,
  InviteSummary,
  LoginRequest,
  PublicUser,
  SignupRequest,
  VoiceTokenResponse,
} from '@voicechat/shared';
import { http } from './http';

/** Every call the web app makes to the backend, in one place. */
export const api = {
  me: () => http.get<{ user: PublicUser }>('/api/auth/me'),
  login: (body: LoginRequest) => http.post<{ user: PublicUser }>('/api/auth/login', body),
  signup: (body: SignupRequest) => http.post<{ user: PublicUser }>('/api/auth/signup', body),
  logout: () => http.post<void>('/api/auth/logout'),
  checkInvite: (code: string) => http.get<InviteCheckResponse>(`/api/invites/${encodeURIComponent(code)}`),

  rooms: () => http.get<{ rooms: Room[] }>('/api/rooms'),
  members: (roomId: number) => http.get<{ members: RoomMember[] }>(`/api/rooms/${roomId}/members`),
  messages: (roomId: number, before?: number) =>
    http.get<MessagePage>(`/api/rooms/${roomId}/messages?limit=50${before ? `&before=${before}` : ''}`),
  voiceToken: (roomId: number) => http.post<VoiceTokenResponse>(`/api/rooms/${roomId}/voice/token`),

  admin: {
    invites: () => http.get<{ invites: InviteSummary[] }>('/api/admin/invites'),
    createInvite: (body: CreateInviteRequest) => http.post<CreateInviteResponse>('/api/admin/invites', body),
    revokeInvite: (id: number) => http.del<void>(`/api/admin/invites/${id}`),
    users: () => http.get<{ users: PublicUser[] }>('/api/admin/users'),
    rooms: () => http.get<{ rooms: AdminRoom[] }>('/api/admin/rooms'),
    createRoom: (body: CreateRoomRequest) => http.post<{ room: Room }>('/api/rooms', body),
    renameRoom: (id: number, name: string) => http.patch<{ room: Room }>(`/api/rooms/${id}`, { name }),
    deleteRoom: (id: number) => http.del<void>(`/api/rooms/${id}`),
    addMember: (roomId: number, userId: number) => http.put<void>(`/api/rooms/${roomId}/members/${userId}`),
    removeMember: (roomId: number, userId: number) => http.del<void>(`/api/rooms/${roomId}/members/${userId}`),
  },
};
