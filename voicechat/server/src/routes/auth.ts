import { type InviteCheckResponse, inviteCodeSchema, loginRequest, signupRequest } from '@voicechat/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../app';
import { burnPasswordCheck, hashPassword, verifyPassword } from '../auth/passwords';
import { consumeInvite, findUsableInvite, joinInviteRooms } from '../db/invites';
import { createSession, deleteSession } from '../db/sessions';
import { listRoomsForUser } from '../db/rooms';
import { findUserByUsername, insertUser, toPublicUser } from '../db/users';
import { HttpError, clearSessionCookie, parse, requireUser, setSessionCookie } from '../http';

const invalidInvite = () =>
  new HttpError(410, 'invalid_invite', 'This invite is invalid, used up, revoked or expired.');
const usernameTaken = () => new HttpError(409, 'username_taken', 'That username is taken.');

export function authRoutes({ db, config, authRateLimit, hub }: AppContext) {
  const limited = { config: { rateLimit: authRateLimit } };

  return async function (app: FastifyInstance) {
    app.get<{ Params: { code: string } }>(
      '/api/invites/:code',
      limited,
      async (request): Promise<InviteCheckResponse> => {
        const code = inviteCodeSchema.safeParse(request.params.code);
        const invite = code.success ? await findUsableInvite(db, code.data) : undefined;
        if (!invite) throw invalidInvite();
        return { valid: true, expiresAt: invite.expires_at, grantsAdmin: invite.grants_admin === 1 };
      },
    );

    app.post('/api/auth/signup', limited, async (request, reply) => {
      const body = parse(signupRequest, request.body);
      const invite = await findUsableInvite(db, body.inviteCode);
      if (!invite) throw invalidInvite();
      if (await findUserByUsername(db, body.username)) throw usernameTaken();

      // Hash outside the transaction: it is deliberately slow and needs no database lock.
      const passwordHash = await hashPassword(body.password);
      const user = await db.transaction().execute(async (trx) => {
        if (!(await consumeInvite(trx, invite.id))) throw invalidInvite();
        try {
          const created = await insertUser(trx, {
            username: body.username,
            display_name: body.displayName,
            password_hash: passwordHash,
            kind: 'human',
            is_admin: invite.grants_admin,
            created_at: Date.now(),
          });
          await joinInviteRooms(trx, invite.id, created.id);
          return created;
        } catch (error) {
          if ((error as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') throw usernameTaken();
          throw error;
        }
      });

      // People already in the rooms the invite named should see the newcomer in their member lists.
      for (const room of await listRoomsForUser(db, user.id)) await hub.sendToRoom(room.id, { type: 'rooms.changed' });

      const token = await createSession(db, user.id, config.SESSION_TTL_DAYS);
      setSessionCookie(reply, request, token, config.SESSION_TTL_DAYS);
      reply.status(201);
      return { user: toPublicUser(user) };
    });

    app.post('/api/auth/login', limited, async (request, reply) => {
      const body = parse(loginRequest, request.body);
      const user = await findUserByUsername(db, body.username);
      if (!user?.password_hash) {
        await burnPasswordCheck(body.password);
        throw new HttpError(401, 'invalid_credentials', 'Wrong username or password.');
      }
      if (!(await verifyPassword(user.password_hash, body.password))) {
        throw new HttpError(401, 'invalid_credentials', 'Wrong username or password.');
      }
      const token = await createSession(db, user.id, config.SESSION_TTL_DAYS);
      setSessionCookie(reply, request, token, config.SESSION_TTL_DAYS);
      return { user: toPublicUser(user) };
    });

    app.post('/api/auth/logout', async (request, reply) => {
      if (request.sessionToken) {
        await deleteSession(db, request.sessionToken);
        hub.closeSession(request.sessionToken);
      }
      clearSessionCookie(reply);
      return reply.status(204).send();
    });

    app.get('/api/auth/me', async (request) => ({ user: toPublicUser(requireUser(request)) }));
  };
}
