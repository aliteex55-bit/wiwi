import { z } from 'zod';
import { displayNameSchema, inviteCodeSchema, passwordSchema, usernameSchema } from './limits';

/** A participant is either a person or a bot (for example an AI assistant). Both are ordinary users. */
export type UserKind = 'human' | 'bot';

export interface PublicUser {
  id: number;
  username: string;
  displayName: string;
  kind: UserKind;
  isAdmin: boolean;
}

export const signupRequest = z.object({
  inviteCode: inviteCodeSchema,
  username: usernameSchema,
  displayName: displayNameSchema,
  password: passwordSchema,
});
export type SignupRequest = z.infer<typeof signupRequest>;

export const loginRequest = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof loginRequest>;

export interface InviteCheckResponse {
  valid: true;
  expiresAt: number;
  grantsAdmin: boolean;
}

export const createInviteRequest = z.object({
  /** Hours until the invite stops working. Every invite expires. */
  expiresInHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .default(72),
  /** How many accounts may be created with it. Single-use by default. */
  maxUses: z.number().int().min(1).max(50).default(1),
  /** Rooms the new account is added to on signup. */
  roomIds: z.array(z.number().int().positive()).max(100).default([]),
});
export type CreateInviteRequest = z.input<typeof createInviteRequest>;

export interface InviteSummary {
  id: number;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  maxUses: number;
  useCount: number;
  revoked: boolean;
  grantsAdmin: boolean;
  roomIds: number[];
}

export interface CreateInviteResponse {
  /** Shown once; the server stores only a hash. */
  code: string;
  /** The link to send, built from the server's PUBLIC_URL (the address friends use, not necessarily this page's). */
  link: string;
  invite: InviteSummary;
}

export interface ApiError {
  error: string;
  message: string;
}
