import { navigate } from '../../router';
import { InvitesPanel } from './InvitesPanel';

export function AdminPage() {
  return (
    <div className="admin-page">
      <header className="row space-between">
        <h1>Admin</h1>
        <button onClick={() => navigate('/')}>Back to rooms</button>
      </header>
      <InvitesPanel />
    </div>
  );
}
