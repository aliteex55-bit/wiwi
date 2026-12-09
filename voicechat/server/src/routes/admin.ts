import { createInviteRequest } from '@voicechat/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../app';
import { inviteLink } from '../bootstrap';
import { createInvite, listInvites, revokeInvite, toInviteSummary } from '../db/invites';
import { listUsers, toPublicUser } from '../db/users';
import { notFound, parse, parseId, requireAdmin } from '../http';

export function adminRoutes({ db, config }: AppContext) {
  return async function (app: FastifyInstance) {
    app.get('/api/admin/invites', async (request) => {
      requireAdmin(request);
      return { invites: await listInvites(db) };
    });

    app.post('/api/admin/invites', async (request, reply) => {
      const admin = requireAdmin(request);
      const body = parse(createInviteRequest, request.body);
      const { code, row, roomIds } = await createInvite(db, { createdBy: admin.id, ...body });
      reply.status(201);
      return { code, link: inviteLink(config, code), invite: toInviteSummary(row, admin.display_name, roomIds) };
    });

    app.delete<{ Params: { id: string } }>('/api/admin/invites/:id', async (request, reply) => {
      requireAdmin(request);
      if (!(await revokeInvite(db, parseId(request.params.id)))) throw notFound('No active invite with that id.');
      return reply.status(204).send();
    });

    app.get('/api/admin/users', async (request) => {
      requireAdmin(request);
      return { users: (await listUsers(db)).map(toPublicUser) };
    });
  };
}
