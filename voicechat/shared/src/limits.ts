import { z } from 'zod';

/** Validation rules shared by the server (authoritative) and the web app (for early feedback). */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.-]{3,32}$/, 'Use 3–32 characters: letters, digits, dot, dash or underscore');

export const displayNameSchema = z.string().trim().min(1, 'Display name is required').max(32, 'At most 32 characters');

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(200, 'At most 200 characters');

export const inviteCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'Malformed invite code');
