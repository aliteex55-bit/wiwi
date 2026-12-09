import type { AdminRoom, InviteSummary } from '@voicechat/shared';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';

function inviteStatus(i: InviteSummary): string {
  if (i.revoked) return 'revoked';
  if (i.useCount >= i.maxUses) return 'used';
  if (i.expiresAt <= Date.now()) return 'expired';
  return 'active';
}

const formatTime = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function InvitesPanel({ rooms }: { rooms: AdminRoom[] }) {
  const [invites, setInvites] = useState<InviteSummary[]>([]);
  // Rooms the new person joins. Every room is ticked unless you untick it.
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [hours, setHours] = useState(72);
  const [uses, setUses] = useState(1);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api.admin.invites().then(
      (r) => setInvites(r.invites),
      (e) => setError(e.message),
    );
  }, []);
  useEffect(refresh, [refresh]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const roomIds = rooms.filter((r) => !skipped.has(r.id)).map((r) => r.id);
      const created = await api.admin.createInvite({ expiresInHours: hours, maxUses: uses, roomIds });
      setLink(created.link);
      setCopied(false);
      refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function revoke(id: number) {
    await api.admin.revokeInvite(id).catch((e) => setError(e.message));
    refresh();
  }

  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  }

  return (
    <section className="admin-section">
      <h2>Invites</h2>
      <form className="row gap" onSubmit={create}>
        <label className="inline">
          Expires in
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={1}>1 hour</option>
            <option value={24}>1 day</option>
            <option value={72}>3 days</option>
            <option value={168}>7 days</option>
            <option value={720}>30 days</option>
          </select>
        </label>
        <label className="inline">
          Uses
          <select value={uses} onChange={(e) => setUses(Number(e.target.value))}>
            {[1, 2, 5, 10, 20].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? '1 (single-use)' : n}
              </option>
            ))}
          </select>
        </label>
        <button className="primary">Create invite link</button>
      </form>
      {rooms.length > 0 && (
        <div className="row gap wrap invite-rooms">
          <span className="muted small">Joins:</span>
          {rooms.map((r) => (
            <label key={r.id} className="inline small">
              <input
                type="checkbox"
                checked={!skipped.has(r.id)}
                onChange={() =>
                  setSkipped((s) => {
                    const next = new Set(s);
                    if (next.has(r.id)) next.delete(r.id);
                    else next.add(r.id);
                    return next;
                  })
                }
              />
              #{r.name}
            </label>
          ))}
        </div>
      )}

      {link && (
        <div className="invite-link">
          <p className="small muted">
            Send this link to your friend. It is shown only once.
            {window.voicechatDesktop && ' They paste it into their Voicechat app under "Join friends".'}
          </p>
          <div className="row gap">
            <input readOnly value={link} onFocus={(e) => e.target.select()} data-testid="invite-link" />
            <button onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}

      <table className="table">
        <thead>
          <tr>
            <th>Created</th>
            <th>By</th>
            <th>Rooms</th>
            <th>Uses</th>
            <th>Expires</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {invites.map((i) => {
            const status = inviteStatus(i);
            return (
              <tr key={i.id}>
                <td>{formatTime(i.createdAt)}</td>
                <td>
                  {i.createdBy}
                  {i.grantsAdmin && <span className="tag">admin</span>}
                </td>
                <td className="small">
                  {i.roomIds.map((id) => rooms.find((r) => r.id === id)?.name ?? '?').join(', ') || '—'}
                </td>
                <td>
                  {i.useCount} / {i.maxUses}
                </td>
                <td>{formatTime(i.expiresAt)}</td>
                <td>
                  <span className={`status status-${status}`}>{status}</span>
                </td>
                <td>
                  {status === 'active' && (
                    <button className="link danger" onClick={() => revoke(i.id)}>
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
