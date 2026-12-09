import { type RoomMember, createRoomRequest, renameRoomRequest } from '@voicechat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { assertMember } from '../access';
import type { AppContext } from '../app';
import { listMessages } from '../db/messages';
import {
  addMember,
  createRoom,
  deleteRoom,
  findRoom,
  listAllRooms,
  listMembers,
  listRoomsForUser,
  memberIds,
  removeMember,
  renameRoom,
} from '../db/rooms';
import { findUserById } from '../db/users';
import { notFound, parse, parseId, requireAdmin, requireUser } from '../http';

const historyQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

type RoomParams = { Params: { roomId: string } };
type MemberParams = { Params: { roomId: string; userId: string } };

export function roomRoutes(ctx: AppContext) {
  const { db, hub } = ctx;

  return async function (app: FastifyInstance) {
    // ---- for every member ----

    app.get('/api/rooms', async (request) => {
      const user = requireUser(request);
      return { rooms: await listRoomsForUser(db, user.id) };
    });

    app.get<RoomParams>('/api/rooms/:roomId/members', async (request) => {
      const user = requireUser(request);
      const roomId = parseId(request.params.roomId);
      await assertMember(db, user, roomId);
      const members: RoomMember[] = (await listMembers(db, roomId)).map((m) => ({
        id: m.id,
        username: m.username,
        displayName: m.display_name,
        kind: m.kind,
        online: hub.isOnline(m.id),
      }));
      return { members };
    });

    app.get<RoomParams>('/api/rooms/:roomId/messages', async (request) => {
      const user = requireUser(request);
      const roomId = parseId(request.params.roomId);
      await assertMember(db, user, roomId);
      const query = parse(historyQuery, request.query);
      return listMessages(db, roomId, query);
    });

    // ---- admin: rooms and membership ----

    app.get('/api/admin/rooms', async (request) => {
      requireAdmin(request);
      return { rooms: await listAllRooms(db) };
    });

    app.post('/api/rooms', async (request, reply) => {
      const admin = requireAdmin(request);
      const body = parse(createRoomRequest, request.body);
      const room = await createRoom(db, body.name, admin.id, body.memberIds);
      hub.sendToUsers(await memberIds(db, room.id), { type: 'rooms.changed' });
      reply.status(201);
      return { room: { id: room.id, name: room.name } };
    });

    app.patch<RoomParams>('/api/rooms/:roomId', async (request) => {
      requireAdmin(request);
      const roomId = parseId(request.params.roomId);
      const { name } = parse(renameRoomRequest, request.body);
      if (!(await renameRoom(db, roomId, name))) throw notFound('Room not found.');
      await hub.sendToRoom(roomId, { type: 'rooms.changed' });
      return { room: { id: roomId, name } };
    });

    app.delete<RoomParams>('/api/rooms/:roomId', async (request, reply) => {
      requireAdmin(request);
      const roomId = parseId(request.params.roomId);
      const members = await memberIds(db, roomId);
      if (!(await deleteRoom(db, roomId))) throw notFound('Room not found.');
      await ctx.onMembershipRevoked(roomId, members, true);
      hub.sendToUsers(members, { type: 'rooms.changed' });
      return reply.status(204).send();
    });

    app.put<MemberParams>('/api/rooms/:roomId/members/:userId', async (request, reply) => {
      requireAdmin(request);
      const roomId = parseId(request.params.roomId);
      const userId = parseId(request.params.userId);
      if (!(await findRoom(db, roomId))) throw notFound('Room not found.');
      if (!(await findUserById(db, userId))) throw notFound('User not found.');
      await addMember(db, roomId, userId);
      await hub.sendToRoom(roomId, { type: 'rooms.changed' });
      return reply.status(204).send();
    });

    app.delete<MemberParams>('/api/rooms/:roomId/members/:userId', async (request, reply) => {
      requireAdmin(request);
      const roomId = parseId(request.params.roomId);
      const userId = parseId(request.params.userId);
      if (!(await removeMember(db, roomId, userId))) throw notFound('Not a member.');
      await ctx.onMembershipRevoked(roomId, [userId], false);
      hub.sendToUsers([userId], { type: 'rooms.changed' });
      await hub.sendToRoom(roomId, { type: 'rooms.changed' });
      return reply.status(204).send();
    });
  };
}
