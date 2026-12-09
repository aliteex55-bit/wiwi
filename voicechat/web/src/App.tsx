import { useEffect } from 'react';
import { LoginPage } from './features/auth/LoginPage';
import { SignupPage } from './features/auth/SignupPage';
import { realtime } from './realtime/socket';
import { match, navigate, usePath } from './router';
import { useSession } from './session';
import { Shell } from './ui/Shell';

export function App() {
  const path = usePath();
  const { status, load } = useSession();

  useEffect(() => {
    void load();
  }, [load]);

  // One live connection for chat and presence for as long as someone is logged in.
  useEffect(() => {
    if (status !== 'authenticated') return;
    realtime.onSessionEnded = () => location.assign('/login');
    realtime.start();
    return () => realtime.stop();
  }, [status]);

  const invite = match('/invite/:code', path);
  if (invite) return <SignupPage code={invite.code!} />;

  if (status === 'loading') return <div className="center-screen muted">Loading…</div>;

  if (status === 'anonymous') {
    if (path !== '/login') queueMicrotask(() => navigate('/login', { replace: true }));
    return <LoginPage />;
  }

  if (path === '/login') queueMicrotask(() => navigate('/', { replace: true }));
  return <Shell />;
}
