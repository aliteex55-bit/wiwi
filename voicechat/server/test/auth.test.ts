import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInvite, revokeInvite } from '../src/db/invites';
import { createTestApp, sessionCookie, signUp, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const signupWith = (code: string, username: string, extra: Record<string, unknown> = {}) =>
  t.app.inject({
    method: 'POST',
    url: '/api/auth/signup',
    payload: { inviteCode: code, username, displayName: username, password: 'correct horse battery', ...extra },
  });

describe('signup with an invite', () => {
  it('creates the account, logs it in with an httpOnly cookie, and stores only an argon2id hash', async () => {
    const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1 });
    const res = await signupWith(code, 'Alice');
    expect(res.statusCode).toBe(201);
    expect(res.json().user).toMatchObject({ username: 'alice', isAdmin: false, kind: 'human' });

    const cookie = res.cookies.find((c) => c.name === 'vc_session');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe('Lax');

    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: sessionCookie(res) } });
    expect(me.json().user.username).toBe('alice');

    const row = await t.db.selectFrom('users').select('password_hash').executeTakeFirstOrThrow();
    expect(row.password_hash).toMatch(/^\$argon2id\$/);
    expect(row.password_hash).not.toContain('correct horse');
  });

  it('refuses a missing or made-up invite code', async () => {
    expect((await signupWith('A'.repeat(22), 'bob')).statusCode).toBe(410);
    expect(
      (
        await t.app.inject({
          method: 'POST',
          url: '/api/auth/signup',
          payload: { username: 'bob', displayName: 'b', password: 'xxxxxxxx' },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('makes a single-use invite unusable after one signup', async () => {
    const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1 });
    expect((await signupWith(code, 'first')).statusCode).toBe(201);
    expect((await signupWith(code, 'second')).statusCode).toBe(410);
    expect((await t.app.inject({ method: 'GET', url: `/api/invites/${code}` })).statusCode).toBe(410);
  });

  it('lets exactly one of several simultaneous signups use a single-use invite', async () => {
    const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1 });
    const results = await Promise.all(
      ['racer1', 'racer2', 'racer3', 'racer4', 'racer5'].map((u) => signupWith(code, u)),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 410, 410, 410, 410]);
    const users = await t.db.selectFrom('users').select('id').execute();
    expect(users).toHaveLength(1);
  });

  it('honours max uses on a multi-use invite', async () => {
    const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 2 });
    expect((await signupWith(code, 'multi1')).statusCode).toBe(201);
    expect((await signupWith(code, 'multi2')).statusCode).toBe(201);
    expect((await signupWith(code, 'multi3')).statusCode).toBe(410);
  });

  it('refuses expired and revoked invites', async () => {
    const expired = await createInvite(
      t.db,
      { createdBy: null, expiresInHours: 1, maxUses: 1 },
      Date.now() - 2 * 3600_000,
    );
    expect((await signupWith(expired.code, 'late')).statusCode).toBe(410);

    const revoked = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1 });
    await revokeInvite(t.db, revoked.row.id);
    expect((await signupWith(revoked.code, 'nope')).statusCode).toBe(410);
  });

  it('does not use up the invite when the username is taken', async () => {
    await signUp(t, { username: 'taken' });
    const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1 });
    expect((await signupWith(code, 'taken')).statusCode).toBe(409);
    expect((await signupWith(code, 'other')).statusCode).toBe(201);
  });

  it('rejects weak passwords and bad usernames', async () => {
    const { code } = await createInvite(t.db, { createdBy: null, expiresInHours: 1, maxUses: 1 });
    expect((await signupWith(code, 'shortpw', { password: 'short' })).statusCode).toBe(400);
    expect((await signupWith(code, 'no spaces allowed')).statusCode).toBe(400);
    expect((await signupWith(code, 'ok')).statusCode).toBe(400); // too short
  });

  it('only makes an admin from an admin invite', async () => {
    expect((await signUp(t)).user.isAdmin).toBe(false);
    expect((await signUp(t, { admin: true })).user.isAdmin).toBe(true);
  });
});

describe('login, sessions and logout', () => {
  it('logs in with the right password and gives the same answer for wrong password and unknown user', async () => {
    await signUp(t, { username: 'carol' });
    const ok = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'Carol', password: 'correct horse battery' },
    });
    expect(ok.statusCode).toBe(200);

    const wrong = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'carol', password: 'wrong password' },
    });
    const unknown = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'nobody', password: 'wrong password' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
  });

  it('stores only a hash of the session token', async () => {
    const { cookie } = await signUp(t);
    const token = cookie.split('=')[1]!;
    const rows = await t.db.selectFrom('sessions').select('token_hash').execute();
    expect(rows.some((r) => r.token_hash === token)).toBe(false);
    expect(rows[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ends the session on logout', async () => {
    const { cookie } = await signUp(t);
    expect((await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })).statusCode).toBe(200);
    expect((await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } })).statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })).statusCode).toBe(401);
  });

  it('rejects an expired session', async () => {
    const { cookie } = await signUp(t);
    await t.db
      .updateTable('sessions')
      .set({ expires_at: Date.now() - 1 })
      .execute();
    expect((await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })).statusCode).toBe(401);
    expect(await t.db.selectFrom('sessions').selectAll().execute()).toHaveLength(0);
  });

  it('rejects a forged session cookie', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: 'vc_session=forged' } });
    expect(res.statusCode).toBe(401);
  });

  it('refuses state-changing requests from another site', async () => {
    const { cookie } = await signUp(t);
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie, origin: 'https://evil.example', host: 'localhost:8080' },
    });
    expect(res.statusCode).toBe(403);
    const same = await t.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie, origin: 'http://localhost:8080', host: 'localhost:8080' },
    });
    expect(same.statusCode).toBe(204);
  });
});

describe('rate limiting', () => {
  it('slows down repeated login attempts', async () => {
    const limited = await createTestApp({ authRateLimit: { max: 3, timeWindow: 60_000 } });
    try {
      const attempt = () =>
        limited.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { username: 'x', password: 'wrong password' },
        });
      for (let i = 0; i < 3; i++) expect((await attempt()).statusCode).toBe(401);
      const blocked = await attempt();
      expect(blocked.statusCode).toBe(429);
      expect(blocked.json().error).toBe('rate_limited');
    } finally {
      await limited.close();
    }
  });
});
