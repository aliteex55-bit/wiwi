import { navigate } from '../../router';
import { useRooms } from '../../stores/rooms';

export function RoomList({
  currentRoomId,
  children,
}: {
  currentRoomId: number | null;
  children?: (roomId: number) => React.ReactNode;
}) {
  const { rooms, loaded } = useRooms();
  if (loaded && rooms.length === 0) {
    return <p className="muted small pad">You are not in any rooms yet. Ask an admin to add you.</p>;
  }
  return (
    <nav className="room-list">
      {rooms.map((room) => (
        <div key={room.id}>
          <button
            className={`room-item ${room.id === currentRoomId ? 'selected' : ''}`}
            onClick={() => navigate(`/rooms/${room.id}`)}
          >
            <span className="room-hash">#</span>
            <span className="grow ellipsis">{room.name}</span>
          </button>
          {children?.(room.id)}
        </div>
      ))}
    </nav>
  );
}
