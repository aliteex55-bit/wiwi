import { useEffect } from 'react';
import { AdminPage } from '../features/admin/AdminPage';
import { ChatView } from '../features/chat/ChatView';
import { Stage } from '../features/screenshare/Stage';
import { MembersList } from '../features/members/MembersList';
import { RoomList } from '../features/rooms/RoomList';
import { RoomVoiceList } from '../features/voice/RoomVoiceList';
import { VoiceBar } from '../features/voice/VoiceBar';
import { VoicePanel } from '../features/voice/VoicePanel';
import { match, navigate, usePath } from '../router';
import { useSession } from '../session';
import { useRooms } from '../stores/rooms';
import '../stores/presence';
import '../stores/chat';
import '../stores/voiceRooms';

export function Shell() {
  const { user, logout } = useSession();
  const path = usePath();
  const { rooms, loaded } = useRooms();

  const params = match('/rooms/:id', path);
  const roomId = params ? Number(params.id) : null;
  const room = rooms.find((r) => r.id === roomId) ?? null;
  const adminOpen = path === '/admin' && user?.isAdmin;

  // Open the first room by default, and leave a room you were removed from.
  useEffect(() => {
    if (!loaded || adminOpen) return;
    if (!room && rooms.length) navigate(`/rooms/${rooms[0]!.id}`, { replace: true });
    if (!room && !rooms.length && path !== '/') navigate('/', { replace: true });
  }, [loaded, room, rooms, path, adminOpen]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <strong>Voicechat</strong>
        </div>
        <div className="sidebar-scroll">
          <RoomList currentRoomId={adminOpen ? null : roomId}>{(id) => <RoomVoiceList roomId={id} />}</RoomList>
        </div>
        <VoiceBar />
        <div className="sidebar-footer">
          <span className="me-name" title={user?.username}>
            {user?.displayName}
          </span>
          {user?.isAdmin && (
            <button className="icon-text" onClick={() => navigate(adminOpen ? '/' : '/admin')}>
              {adminOpen ? 'Rooms' : 'Admin'}
            </button>
          )}
          <button className="icon-text" onClick={() => void logout()}>
            Log out
          </button>
        </div>
      </aside>

      <main className="main">
        {adminOpen ? (
          <div className="main-scroll">
            <AdminPage />
          </div>
        ) : room ? (
          <>
            <Stage roomId={room.id} />
            <ChatView key={room.id} room={room} />
          </>
        ) : (
          <div className="empty-state">
            <h2>Welcome, {user?.displayName}</h2>
            <p className="muted">
              {user?.isAdmin ? 'Create a room in the admin page to get started.' : 'Ask an admin to add you to a room.'}
            </p>
          </div>
        )}
      </main>

      <aside className="voice-panel">
        <div className="panel-header">
          <h2>{room && !adminOpen ? room.name : 'People'}</h2>
        </div>
        <div className="sidebar-scroll pad">
          {room && !adminOpen && (
            <>
              <VoicePanel roomId={room.id} />
              <MembersList roomId={room.id} />
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
