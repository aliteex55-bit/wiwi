import type { AdminRoom, PublicUser } from '@voicechat/shared';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { navigate } from '../../router';
import { InvitesPanel } from './InvitesPanel';
import { RoomsPanel } from './RoomsPanel';

export function AdminPage() {
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);

  const refresh = useCallback(() => {
    void api.admin.rooms().then((r) => setRooms(r.rooms));
    void api.admin.users().then((r) => setUsers(r.users));
  }, []);
  useEffect(refresh, [refresh]);

  return (
    <div className="admin-page">
      <header className="row space-between">
        <h1>Admin</h1>
        <button onClick={() => navigate('/')}>Back to rooms</button>
      </header>
      <p className="muted small">Rooms, who is in them, and invite links for new friends.</p>
      <RoomsPanel rooms={rooms} users={users} refresh={refresh} />
      <InvitesPanel rooms={rooms} />
      <section className="admin-section">
        <h2>People</h2>
        <div className="member-grid">
          {users.map((u) => (
            <div key={u.id}>
              {u.displayName} <span className="muted small">@{u.username}</span>
              {u.isAdmin && <span className="tag">admin</span>}
              {u.kind === 'bot' && <span className="tag">bot</span>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
