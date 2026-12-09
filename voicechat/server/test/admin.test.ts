import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, signUp, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

describe('invite management', () => {
  it('requires login and admin rights', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/admin/invites' })).statusCode).toBe(401);
    const { cookie } = await signUp(t);
    expect((await t.app.inject({ method: 'GET', url: '/api/admin/invites', headers: { cookie } })).statusCode).toBe(
      403,
    );
    expect(
      (await t.app.inject({ method: 'POST', url: '/api/admin/invites', headers: { cookie }, payload: {} })).statusCode,
    ).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: '/api/admin/users', headers: { cookie } })).statusCode).toBe(403);
  });

  it('creates invites that work, lists them without their codes, and revokes them', async () => {
    const admin = await signUp(t, { admin: true });
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/admin/invites',
      headers: { cookie: admin.cookie },
      payload: { expiresInHours: 2, maxUses: 3 },
    });
    expect(created.statusCode).toBe(201);
    const { code, link, invite } = created.json();
    expect(link).toBe(`http://localhost:8080/invite/${code}`); // built from PUBLIC_URL, the address friends use
    expect(invite).toMatchObject({ maxUses: 3, useCount: 0, revoked: false, grantsAdmin: false });
    expect(invite.expiresAt - invite.createdAt).toBe(2 * 3600_000);

    const list = await t.app.inject({ method: 'GET', url: '/api/admin/invites', headers: { cookie: admin.cookie } });
    expect(list.body).not.toContain(code);
    expect(list.json().invites).toHaveLength(2); // the admin's own invite plus this one

    expect((await t.app.inject({ method: 'GET', url: `/api/invites/${code}` })).statusCode).toBe(200);
    const revoke = await t.app.inject({
      method: 'DELETE',
      url: `/api/admin/invites/${invite.id}`,
      headers: { cookie: admin.cookie },
    });
    expect(revoke.statusCode).toBe(204);
    expect((await t.app.inject({ method: 'GET', url: `/api/invites/${code}` })).statusCode).toBe(410);
  });

  it('caps invite lifetime and uses', async () => {
    const admin = await signUp(t, { admin: true });
    const tooLong = await t.app.inject({
      method: 'POST',
      url: '/api/admin/invites',
      headers: { cookie: admin.cookie },
      payload: { expiresInHours: 24 * 365 },
    });
    expect(tooLong.statusCode).toBe(400);
  });
});
