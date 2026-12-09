import { useEffect } from 'react';
import { usePresence } from '../../stores/presence';
import { useRooms } from '../../stores/rooms';

export function MembersList({ roomId }: { roomId: number }) {
  const members = useRooms((s) => s.members[roomId]);
  const online = usePresence((s) => s.online);

  useEffect(() => {
    void useRooms.getState().loadMembers(roomId);
  }, [roomId]);

  if (!members) return null;
  const sorted = [...members].sort((a, b) => Number(online.has(b.id)) - Number(online.has(a.id)));
  const onlineCount = members.filter((m) => online.has(m.id)).length;

  return (
    <div className="members">
      <h3>
        Members · {onlineCount}/{members.length} online
      </h3>
      {sorted.map((m) => (
        <div key={m.id} className={`member ${online.has(m.id) ? '' : 'offline'}`}>
          <span className={`dot ${online.has(m.id) ? 'online' : ''}`} />
          <span className="grow ellipsis">{m.displayName}</span>
          {m.kind === 'bot' && <span className="tag">bot</span>}
        </div>
      ))}
    </div>
  );
}
