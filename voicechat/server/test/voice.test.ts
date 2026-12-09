import { createHash } from 'node:crypto';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSession } from '../src/db/sessions';
import { addMember } from '../src/db/rooms';
import { insertUser } from '../src/db/users';
import { VOICE_TOKEN_TTL_SECONDS } from '../src/livekit/tokens';
import { connectWs, createRoomAs, createTestApp, listen, signUp, testConfig, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const config = testConfig();
const verifier = new TokenVerifier(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET);

const requestToken = (roomId: number, cookie?: string) =>
  t.app.inject({
    method: 'POST',
    url: `/api/rooms/${roomId}/voice/token`,
    headers: { ...(cookie ? { cookie } : {}), host: 'myhost.lan:8080' },
  });

/** Sends a webhook the way LiveKit does: a JWT signed with the API secret that carries the body's SHA-256. */
async function webhook(event: object, secret = config.LIVEKIT_API_SECRET) {
  const body = JSON.stringify(event);
  const token = new AccessToken(config.LIVEKIT_API_KEY, secret);
  token.sha256 = createHash('sha256').update(body).digest('base64');
  return t.app.inject({
    method: 'POST',
    url: '/api/livekit/webhook',
    headers: { 'content-type': 'application/webhook+json', authorization: await token.toJwt() },
    payload: body,
  });
}

describe('voice tokens', () => {
  it('are only issued to members of the room', async () => {
    const admin = await signUp(t, { admin: true });
    const member = await signUp(t);
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Voice', [member.user.id]);

    expect((await requestToken(room.id)).statusCode).toBe(401);
    expect((await requestToken(room.id, outsider.cookie)).statusCode).toBe(404);
    expect((await requestToken(9999, member.cookie)).statusCode).toBe(404);
    expect((await requestToken(room.id, member.cookie)).statusCode).toBe(200);
  });

  it('carry a fixed identity, one room, and only microphone, screen share and data permissions', async () => {
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'Voice');
    const res = (await requestToken(room.id, admin.cookie)).json();

    expect(res.url).toBe('ws://myhost.lan:7880');
    expect(res.identity).toBe(`user-${admin.user.id}`);

    const claims = await verifier.verify(res.token);
    expect(claims.sub).toBe(`user-${admin.user.id}`);
    expect(claims.name).toBe(admin.user.username);
    expect(claims.kind).toBeUndefined();
    expect(claims.video).toMatchObject({
      room: `room-${room.id}`,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    expect(claims.video?.canPublishSources?.map(String).sort()).toEqual([
      'microphone',
      'screen_share',
      'screen_share_audio',
    ]);
    expect(claims.video?.roomAdmin).toBeFalsy();
    expect(claims.video?.roomCreate).toBeFalsy();
    const { exp, nbf } = claims as { exp: number; nbf: number };
    expect(exp - nbf).toBeLessThanOrEqual(VOICE_TOKEN_TTL_SECONDS);
  });

  it('mark bots as agents through the same path as people', async () => {
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'With bot');
    const bot = await insertUser(t.db, {
      username: 'vision',
      display_name: 'Vision',
      password_hash: null,
      kind: 'bot',
      is_admin: 0,
      created_at: Date.now(),
    });
    await addMember(t.db, room.id, bot.id);
    const session = await createSession(t.db, bot.id, 1);

    const res = (await requestToken(room.id, `vc_session=${session}`)).json();
    const claims = await verifier.verify(res.token);
    expect(claims.kind).toBe('agent');
    expect(claims.attributes).toEqual({ kind: 'bot' });
    expect(claims.sub).toBe(`user-${bot.id}`);
  });
});

describe('LiveKit webhooks and voice presence', () => {
  it('rejects unsigned and wrongly signed webhooks', async () => {
    const unsigned = await t.app.inject({
      method: 'POST',
      url: '/api/livekit/webhook',
      headers: { 'content-type': 'application/webhook+json' },
      payload: '{"event":"room_finished"}',
    });
    expect(unsigned.statusCode).toBe(401);
    const forged = await webhook({ event: 'room_finished' }, 'some-other-secret-that-is-also-32-characters!');
    expect(forged.statusCode).toBe(401);
    expect((await webhook({ event: 'room_finished', room: { name: 'room-1' } })).statusCode).toBe(200);
  });

  it('tells room members who joined, left and started sharing, and includes it in the hello message', async () => {
    const host = await listen(t);
    const admin = await signUp(t, { admin: true });
    const friend = await signUp(t);
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Live', [friend.user.id]);
    const ws = await connectWs(host, friend.cookie);
    const wo = await connectWs(host, outsider.cookie);
    await ws.next((m) => m.type === 'hello');

    await webhook({
      event: 'participant_joined',
      room: { name: `room-${room.id}` },
      participant: { identity: `user-${admin.user.id}` },
    });
    const joined = await ws.next((m) => m.type === 'voice.state' && m.participants.length === 1);
    expect(joined.participants[0]).toMatchObject({
      userId: admin.user.id,
      name: admin.user.username,
      screenSharing: false,
    });

    await webhook({
      event: 'track_published',
      room: { name: `room-${room.id}` },
      participant: { identity: `user-${admin.user.id}` },
      track: { sid: 'TR_1', source: 'SCREEN_SHARE' },
    });
    await ws.next((m) => m.type === 'voice.state' && m.participants[0]?.screenSharing === true);

    const late = await connectWs(host, friend.cookie);
    const hello = await late.next((m) => m.type === 'hello');
    expect(hello.voice).toEqual([
      { roomId: room.id, participants: [expect.objectContaining({ userId: admin.user.id })] },
    ]);

    await webhook({
      event: 'participant_left',
      room: { name: `room-${room.id}` },
      participant: { identity: `user-${admin.user.id}` },
    });
    await ws.next((m) => m.type === 'voice.state' && m.participants.length === 0);

    await new Promise((r) => setTimeout(r, 50));
    expect(wo.messages.some((m) => m.type === 'voice.state')).toBe(false);
    [ws, wo, late].forEach((w) => w.close());
  });

  it('kicks anyone who joins a room they are not a member of', async () => {
    const admin = await signUp(t, { admin: true });
    const outsider = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Members only');
    await webhook({
      event: 'participant_joined',
      room: { name: `room-${room.id}` },
      participant: { identity: `user-${outsider.user.id}` },
    });
    await webhook({
      event: 'participant_joined',
      room: { name: `room-${room.id}` },
      participant: { identity: 'someone-else' },
    });
    expect(t.livekit.removed).toEqual([
      { room: `room-${room.id}`, identity: `user-${outsider.user.id}` },
      { room: `room-${room.id}`, identity: 'someone-else' },
    ]);
  });

  it('disconnects people removed from a room and closes the call when the room is deleted', async () => {
    const admin = await signUp(t, { admin: true });
    const friend = await signUp(t);
    const room = await createRoomAs(t, admin.cookie, 'Leaving', [friend.user.id]);
    await webhook({
      event: 'participant_joined',
      room: { name: `room-${room.id}` },
      participant: { identity: `user-${friend.user.id}` },
    });

    await t.app.inject({
      method: 'DELETE',
      url: `/api/rooms/${room.id}/members/${friend.user.id}`,
      headers: { cookie: admin.cookie },
    });
    expect(t.livekit.removed).toEqual([{ room: `room-${room.id}`, identity: `user-${friend.user.id}` }]);

    await t.app.inject({ method: 'DELETE', url: `/api/rooms/${room.id}`, headers: { cookie: admin.cookie } });
    expect(t.livekit.deletedRooms).toEqual([`room-${room.id}`]);
  });

  it('rebuilds presence from LiveKit after a restart or a missed webhook', async () => {
    const host = await listen(t);
    const admin = await signUp(t, { admin: true });
    const room = await createRoomAs(t, admin.cookie, 'Synced');
    const ws = await connectWs(host, admin.cookie);
    await ws.next((m) => m.type === 'hello');

    t.livekit.rooms.set(`room-${room.id}`, [{ identity: `user-${admin.user.id}`, screenShareTrackSids: ['TR_9'] }]);
    t.livekit.rooms.set('not-ours', [{ identity: 'x', screenShareTrackSids: [] }]);
    await t.syncVoice();
    const state = await ws.next((m) => m.type === 'voice.state');
    expect(state).toMatchObject({ roomId: room.id, participants: [{ userId: admin.user.id, screenSharing: true }] });

    // The call ended while no webhook arrived: the next sync notices.
    t.livekit.rooms.clear();
    await t.syncVoice();
    await ws.next((m) => m.type === 'voice.state' && m.participants.length === 0);
    ws.close();
  });
});
