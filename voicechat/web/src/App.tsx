import { useEffect } from 'react';
import { AdminPage } from './features/admin/AdminPage';
import { LoginPage } from './features/auth/LoginPage';
import { SignupPage } from './features/auth/SignupPage';
import { match, navigate, usePath } from './router';
import { useSession } from './session';
import { Shell } from './ui/Shell';

export function App() {
  const path = usePath();
  const { status, user, load } = useSession();

  useEffect(() => {
    void load();
  }, [load]);

  const invite = match('/invite/:code', path);
  if (invite) return <SignupPage code={invite.code!} />;

  if (status === 'loading') return <div className="center-screen muted">Loading…</div>;

  if (status === 'anonymous') {
    if (path !== '/login') queueMicrotask(() => navigate('/login', { replace: true }));
    return <LoginPage />;
  }

  if (path === '/login') queueMicrotask(() => navigate('/', { replace: true }));
  if (path === '/admin' && user?.isAdmin) return <AdminPage />;
  return <Shell />;
}
