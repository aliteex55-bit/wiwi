import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WS_CLOSE } from '@voicechat/shared';
import { connectWs, createRoomAs, createTestApp, listen, signUp, type TestApp } from './helpers';

let t: TestApp;
let host: string;
beforeEach(async () => {
  t = await createTestApp();
  host = await listen(t);
});
afterEach(async () => {
  await t.close();
});

describe('WebSocket chat', () => {
  it('refuses connections without a session or from another site', async () => {
    const anon = await connectWs(host);
    expect(await anon.closed()).toBe(WS_CLOSE.unauthenticated);

    const user = await signUp(t);
    const evil = await connectWs(host, user.cookie, 'https://evil.example');
    expect(await evil.closed()).toBe(WS_CLOSE.badOrigin);
  });

  it('delivers a message to every member, saves it, and never to non-members', async () => {
    const admin = await signUp(t, { admin: true });
    const alice = await signUp(t);
    const bob = await signUp(t);
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Chat', [alice.user.id, bob.user.id]);

    const wa = await connectWs(host, alice.cookie);
    const wb = await connectWs(host, bob.cookie);
    const wo = await connectWs(host, outsider.cookie);
    await Promise.all([wa, wb, wo].map((w) => w.next((m) => m.type === 'hello')));

    wa.send({ type: 'chat.send', roomId: room.id, body: '  hello bob  ', nonce: 'n1' });
    const got = await wb.next((m) => m.type === 'chat.message');
    expect(got.message).toMatchObject({ roomId: room.id, body: 'hello bob', author: { id: alice.user.id } });
    const echo = await wa.next((m) => m.type === 'chat.message');
    expect(echo.nonce).toBe('n1');

    await new Promise((r) => setTimeout(r, 100));
    expect(wo.messages.some((m) => m.type === 'chat.message')).toBe(false);

    const history = await t.app.inject({
      method: 'GET',
      url: `/api/rooms/${room.id}/messages`,
      headers: { cookie: bob.cookie },
    });
    expect(history.json().messages.map((m: { body: string }) => m.body)).toEqual(['hello bob']);
    [wa, wb, wo].forEach((w) => w.close());
  });

  it('refuses posts to rooms you do not belong to', async () => {
    const admin = await signUp(t, { admin: true });
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Closed');
    const wa = await connectWs(host, admin.cookie);
    const wo = await connectWs(host, outsider.cookie);

    wo.send({ type: 'chat.send', roomId: room.id, body: 'let me in', nonce: 'x' });
    const err = await wo.next((m) => m.type === 'chat.error');
    expect(err).toMatchObject({ nonce: 'x', message: 'Room not found.' });
    await new Promise((r) => setTimeout(r, 100));
    expect(wa.messages.some((m) => m.type === 'chat.message')).toBe(false);
    const saved = await t.db.selectFrom('messages').selectAll().execute();
    expect(saved).toHaveLength(0);
    [wa, wo].forEach((w) => w.close());
  });

  it('stops delivering to someone the moment they are removed from the room', async () => {
    const admin = await signUp(t, { admin: true });
    const user = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Shrinking', [user.user.id]);
    const wa = await connectWs(host, admin.cookie);
    const wu = await connectWs(host, user.cookie);

    await t.app.inject({
      method: 'DELETE',
      url: `/api/rooms/${room.id}/members/${user.user.id}`,
      headers: { cookie: admin.cookie },
    });
    await wu.next((m) => m.type === 'rooms.changed');

    wa.send({ type: 'chat.send', roomId: room.id, body: 'after removal', nonce: 'a' });
    await wa.next((m) => m.type === 'chat.message');
    await new Promise((r) => setTimeout(r, 100));
    expect(wu.messages.some((m) => m.type === 'chat.message')).toBe(false);

    wu.send({ type: 'chat.send', roomId: room.id, body: 'still here?', nonce: 'b' });
    expect((await wu.next((m) => m.type === 'chat.error')).nonce).toBe('b');
    [wa, wu].forEach((w) => w.close());
  });

  it('closes the socket when its session logs out', async () => {
    const user = await signUp(t);
    const ws = await connectWs(host, user.cookie);
    await ws.next((m) => m.type === 'hello');
    await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: user.cookie } });
    expect(await ws.closed()).toBe(WS_CLOSE.unauthenticated);
  });

  it('validates message bodies and rate-limits floods', async () => {
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'Spam');
    const ws = await connectWs(host, admin.cookie);

    ws.send({ type: 'chat.send', roomId: room.id, body: '   ', nonce: 'empty' });
    expect((await ws.next((m) => m.type === 'chat.error' && m.nonce === 'empty')).message).toBe('Message is empty');
    ws.send({ type: 'chat.send', roomId: room.id, body: 'x'.repeat(4001), nonce: 'long' });
    await ws.next((m) => m.type === 'chat.error' && m.nonce === 'long');

    for (let i = 0; i < 15; i++) ws.send({ type: 'chat.send', roomId: room.id, body: `flood ${i}`, nonce: `f${i}` });
    await ws.next((m) => m.type === 'chat.error' && m.message === 'Slow down a little.');
    ws.close();
  });

  it('tells room members when a newcomer joins their room through an invite', async () => {
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'Lobby');
    const ws = await connectWs(host, admin.cookie);
    await ws.next((m) => m.type === 'hello');
    const invite = await t.app.inject({
      method: 'POST',
      url: '/api/admin/invites',
      headers: { cookie: admin.cookie },
      payload: { roomIds: [room.id] },
    });
    await t.app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: {
        inviteCode: invite.json().code,
        username: 'newbie',
        displayName: 'Newbie',
        password: 'correct horse battery',
      },
    });
    await ws.next((m) => m.type === 'rooms.changed');
    ws.close();
  });

  it('tells everyone when someone comes online and goes offline', async () => {
    const alice = await signUp(t);
    const bob = await signUp(t);
    const wa = await connectWs(host, alice.cookie);
    await wa.next((m) => m.type === 'hello');
    const wb = await connectWs(host, bob.cookie);
    const hello = await wb.next((m) => m.type === 'hello');
    expect(hello.online).toEqual(expect.arrayContaining([alice.user.id, bob.user.id]));
    await wa.next((m) => m.type === 'presence' && m.userId === bob.user.id && m.online);
    wb.close();
    await wa.next((m) => m.type === 'presence' && m.userId === bob.user.id && !m.online);
    wa.close();
  });
});
