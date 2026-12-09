import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { insertMessage } from '../src/db/messages';
import { createRoomAs, createTestApp, signUp, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const get = (url: string, cookie: string) => t.app.inject({ method: 'GET', url, headers: { cookie } });

describe('room permissions', () => {
  it('only lets an admin create, rename and delete rooms', async () => {
    const user = await signUp(t);
    const create = await t.app.inject({
      method: 'POST',
      url: '/api/rooms',
      headers: { cookie: user.cookie },
      payload: { name: 'x' },
    });
    expect(create.statusCode).toBe(403);

    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'General', [user.user.id]);
    const rename = await t.app.inject({
      method: 'PATCH',
      url: `/api/rooms/${room.id}`,
      headers: { cookie: user.cookie },
      payload: { name: 'y' },
    });
    expect(rename.statusCode).toBe(403);
    const del = await t.app.inject({
      method: 'DELETE',
      url: `/api/rooms/${room.id}`,
      headers: { cookie: user.cookie },
    });
    expect(del.statusCode).toBe(403);
  });

  it('lists only the rooms a user belongs to', async () => {
    const admin = await signUp(t, { admin: true });
    const alice = await signUp(t);
    const bob = await signUp(t);
    await createRoomAs(t, admin.cookie, 'Alice only', [alice.user.id]);
    await createRoomAs(t, admin.cookie, 'Both', [alice.user.id, bob.user.id]);

    const aliceRooms = (await get('/api/rooms', alice.cookie)).json().rooms.map((r: { name: string }) => r.name);
    const bobRooms = (await get('/api/rooms', bob.cookie)).json().rooms.map((r: { name: string }) => r.name);
    expect(aliceRooms.sort()).toEqual(['Alice only', 'Both']);
    expect(bobRooms).toEqual(['Both']);
    expect((await t.app.inject({ method: 'GET', url: '/api/rooms' })).statusCode).toBe(401);
  });

  it('hides history and members of rooms you do not belong to, even from an admin', async () => {
    const admin = await signUp(t, { admin: true });
    const member = await signUp(t);
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Private', [member.user.id]);
    await insertMessage(t.db, room.id, member.user.id, 'secret plans');

    expect((await get(`/api/rooms/${room.id}/messages`, member.cookie)).json().messages[0].body).toBe('secret plans');

    for (const url of [`/api/rooms/${room.id}/messages`, `/api/rooms/${room.id}/members`]) {
      const res = await get(url, outsider.cookie);
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain('secret');
    }
    // The admin manages membership but is not automatically a reader of every room.
    const other = await createRoomAs(t, (await signUp(t, { admin: true })).cookie, 'Not mine', []);
    expect((await get(`/api/rooms/${other.id}/messages`, admin.cookie)).statusCode).toBe(404);
  });

  it('answers the same for a room that does not exist and one you are not in', async () => {
    const admin = await signUp(t, { admin: true });
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Hidden');
    const exists = await get(`/api/rooms/${room.id}/messages`, outsider.cookie);
    const missing = await get(`/api/rooms/9999/messages`, outsider.cookie);
    expect(exists.statusCode).toBe(missing.statusCode);
    expect(exists.json()).toEqual(missing.json());
  });

  it('revokes access when a member is removed', async () => {
    const admin = await signUp(t, { admin: true });
    const user = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Temp', [user.user.id]);
    expect((await get(`/api/rooms/${room.id}/messages`, user.cookie)).statusCode).toBe(200);

    const remove = await t.app.inject({
      method: 'DELETE',
      url: `/api/rooms/${room.id}/members/${user.user.id}`,
      headers: { cookie: admin.cookie },
    });
    expect(remove.statusCode).toBe(204);
    expect((await get(`/api/rooms/${room.id}/messages`, user.cookie)).statusCode).toBe(404);
  });

  it('adds new accounts to the rooms named on their invite', async () => {
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'Welcome');
    const invite = await t.app.inject({
      method: 'POST',
      url: '/api/admin/invites',
      headers: { cookie: admin.cookie },
      payload: { roomIds: [room.id, 9999] },
    });
    expect(invite.json().invite.roomIds).toEqual([room.id]);
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: {
        inviteCode: invite.json().code,
        username: 'newbie',
        displayName: 'Newbie',
        password: 'correct horse battery',
      },
    });
    const cookie = `vc_session=${res.cookies.find((c) => c.name === 'vc_session')!.value}`;
    expect((await get('/api/rooms', cookie)).json().rooms).toEqual([{ id: room.id, name: 'Welcome' }]);
  });
});

describe('message history', () => {
  it('pages backwards from the newest message', async () => {
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'Busy');
    for (let i = 1; i <= 120; i++) await insertMessage(t.db, room.id, admin.user.id, `m${i}`);

    const first = (await get(`/api/rooms/${room.id}/messages?limit=50`, admin.cookie)).json();
    expect(first.messages).toHaveLength(50);
    expect(first.messages.at(-1).body).toBe('m120');
    expect(first.messages[0].body).toBe('m71');
    expect(first.hasMore).toBe(true);

    const second = (
      await get(`/api/rooms/${room.id}/messages?limit=50&before=${first.messages[0].id}`, admin.cookie)
    ).json();
    expect(second.messages[0].body).toBe('m21');
    const third = (
      await get(`/api/rooms/${room.id}/messages?limit=50&before=${second.messages[0].id}`, admin.cookie)
    ).json();
    expect(third.messages).toHaveLength(20);
    expect(third.hasMore).toBe(false);
  });
});
