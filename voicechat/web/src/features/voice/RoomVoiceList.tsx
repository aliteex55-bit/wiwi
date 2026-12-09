import { useVoice } from '../../voice/controller';
import { NOBODY, useVoiceRooms } from '../../stores/voiceRooms';
import { ScreenIcon } from '../../ui/Icons';
import { useDisplayName } from './names';

/** The people in a room's voice channel, shown under the room in the sidebar. */
export function RoomVoiceList({ roomId }: { roomId: number }) {
  const serverList = useVoiceRooms((s) => s.rooms[roomId] ?? NOBODY);
  const live = useVoice((s) => (s.roomId === roomId && s.status !== 'idle' ? s.participants : null));
  const nameOf = useDisplayName(roomId);
  const rows = live
    ? live.map((p) => ({
        identity: p.identity,
        userId: p.userId,
        name: p.name,
        speaking: p.speaking,
        sharing: p.screenSharing,
      }))
    : serverList.map((p) => ({
        identity: p.identity,
        userId: p.userId,
        name: p.name,
        speaking: false,
        sharing: p.screenSharing,
      }));
  if (!rows.length) return null;
  return (
    <div className="room-voice-list">
      {rows.map((p) => (
        <div key={p.identity} className={`room-voice-person ${p.speaking ? 'speaking' : ''}`}>
          <span className="mini-avatar">{nameOf(p.userId, p.name).slice(0, 1).toUpperCase()}</span>
          <span className="ellipsis grow">{nameOf(p.userId, p.name)}</span>
          {p.sharing && <ScreenIcon />}
        </div>
      ))}
    </div>
  );
}
