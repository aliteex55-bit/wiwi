import { displayNameSchema, passwordSchema, usernameSchema } from '@voicechat/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { navigate } from '../../router';
import { useSession } from '../../session';

export function SignupPage({ code }: { code: string }) {
  const setUser = useSession((s) => s.setUser);
  const [invite, setInvite] = useState<'checking' | 'valid' | 'invalid'>('checking');
  const [grantsAdmin, setGrantsAdmin] = useState(false);
  const [form, setForm] = useState({ username: '', displayName: '', password: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .checkInvite(code)
      .then((r) => {
        setGrantsAdmin(r.grantsAdmin);
        setInvite('valid');
      })
      .catch(() => setInvite('invalid'));
  }, [code]);

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    for (const [schema, value] of [
      [usernameSchema, form.username],
      [displayNameSchema, form.displayName || form.username],
      [passwordSchema, form.password],
    ] as const) {
      const r = schema.safeParse(value);
      if (!r.success) return setError(r.error.issues[0]?.message ?? 'Invalid input');
    }
    if (form.password !== form.confirm) return setError('The passwords do not match.');

    setBusy(true);
    try {
      const { user } = await api.signup({
        inviteCode: code,
        username: form.username,
        displayName: form.displayName || form.username,
        password: form.password,
      });
      setUser(user);
      navigate('/', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (invite === 'checking') return <div className="center-screen muted">Checking invite…</div>;
  if (invite === 'invalid') {
    return (
      <div className="center-screen">
        <div className="card auth-card">
          <h1>Invite not valid</h1>
          <p className="muted">This invite link is invalid, already used, revoked or expired. Ask for a new one.</p>
          <a href="/login">Go to login</a>
        </div>
      </div>
    );
  }

  return (
    <div className="center-screen">
      <form className="card auth-card" onSubmit={submit}>
        <h1>{grantsAdmin ? 'Create the admin account' : 'Create your account'}</h1>
        {!window.isSecureContext && (
          <p className="notice small">
            Voice and screen sharing will not work in a browser at this address. Paste this link into the Voicechat app
            instead (under "Join friends").
          </p>
        )}
        <label>
          Username
          <input value={form.username} onChange={update('username')} autoComplete="username" autoFocus required />
        </label>
        <label>
          Display name <span className="muted small">(what others see)</span>
          <input value={form.displayName} onChange={update('displayName')} placeholder={form.username} maxLength={32} />
        </label>
        <label>
          Password <span className="muted small">(at least 8 characters)</span>
          <input
            type="password"
            value={form.password}
            onChange={update('password')}
            autoComplete="new-password"
            required
          />
        </label>
        <label>
          Repeat password
          <input
            type="password"
            value={form.confirm}
            onChange={update('confirm')}
            autoComplete="new-password"
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create account'}
        </button>
      </form>
    </div>
  );
}
