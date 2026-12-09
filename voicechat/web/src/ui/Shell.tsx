import { navigate } from '../router';
import { useSession } from '../session';

export function Shell() {
  const { user, logout } = useSession();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <strong>Voicechat</strong>
        </div>
        <div className="sidebar-scroll">
          <p className="muted small pad">No rooms yet.</p>
        </div>
        <div className="sidebar-footer">
          <span className="me-name" title={user?.username}>
            {user?.displayName}
          </span>
          {user?.isAdmin && <button className="icon-text" onClick={() => navigate('/admin')}>Admin</button>}
          <button className="icon-text" onClick={() => void logout()}>Log out</button>
        </div>
      </aside>
      <main className="main">
        <div className="empty-state">
          <h2>Welcome, {user?.displayName}</h2>
          <p className="muted">Rooms and chat arrive in the next milestone.</p>
        </div>
      </main>
    </div>
  );
}
