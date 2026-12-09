import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { UserRow } from './db/schema';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Not found') => new HttpError(404, 'not_found', what);

/** Validates input with a zod schema and turns the first problem into a 400 with a readable message. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join('.');
    throw new HttpError(
      400,
      'invalid_input',
      field ? `${field}: ${issue?.message}` : (issue?.message ?? 'Invalid input'),
    );
  }
  return result.data;
}

export function parseId(value: unknown): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw notFound();
  return n;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** The logged-in user, set from the session cookie on every request. */
    user: UserRow | null;
    sessionToken: string | null;
  }
}

export function requireUser(request: FastifyRequest): UserRow {
  if (!request.user) throw new HttpError(401, 'unauthenticated', 'Please log in.');
  return request.user;
}

export function requireAdmin(request: FastifyRequest): UserRow {
  const user = requireUser(request);
  if (user.is_admin !== 1) throw new HttpError(403, 'forbidden', 'Only an admin can do that.');
  return user;
}

export const SESSION_COOKIE = 'vc_session';

export function setSessionCookie(reply: FastifyReply, request: FastifyRequest, token: string, ttlDays: number) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.protocol === 'https',
    maxAge: ttlDays * 24 * 60 * 60,
  });
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/**
 * True when the browser says the request comes from a page on this same host.
 * Used against cross-site request forgery and cross-site WebSocket hijacking.
 * Requests without an Origin header (curl, server-to-server) are allowed: they carry no ambient cookies
 * from a victim's browser.
 */
export function isSameOrigin(request: FastifyRequest): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.host;
  } catch {
    return false;
  }
}
