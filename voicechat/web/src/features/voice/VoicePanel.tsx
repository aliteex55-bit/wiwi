import { useState } from 'react';
import { type ParticipantView, useVoice, voice } from '../../voice/controller';
import { usePreferences } from '../../voice/preferences';
import { NOBODY, useVoiceRooms } from '../../stores/voiceRooms';
import { HeadphonesOffIcon, MicOffIcon, ScreenIcon } from '../../ui/Icons';
import { useDisplayName } from './names';

export function VoicePanel({ roomId }: { roomId: number }) {
  const { status, roomId: connectedRoom, participants, error } = useVoice();
  const serverParticipants = useVoiceRooms((s) => s.rooms[roomId] ?? NOBODY);
  const nameOf = useDisplayName(roomId);
  const here = connectedRoom === roomId && status !== 'idle';

  // Inside the call, show LiveKit's live view (speaking, mute); outside, the server's list.
  const rows: ParticipantView[] = here
    ? participants
    : serverParticipants.map((p) => ({
        identity: p.identity,
        userId: p.userId,
        name: p.name,
        isLocal: false,
        isBot: p.kind === 'bot',
        micEnabled: true,
        speaking: false,
        deafened: false,
        screenSharing: p.screenSharing,
        quality: 'unknown',
      }));

  return (
    <div className="voice-section">
      <h3>Voice · {rows.length}</h3>
      <div className="voice-participants" data-testid="voice-participants">
        {rows.map((p) => (
          <ParticipantRow key={p.identity} p={p} name={nameOf(p.userId, p.name)} live={here} />
        ))}
        {rows.length === 0 && <p className="muted small">Nobody is in voice.</p>}
      </div>
      {!here && (
        <button
          className="primary join-button"
          onClick={() => void voice.join(roomId)}
          disabled={status === 'connecting'}
        >
          {status === 'idle' ? 'Join voice' : 'Switch to this room'}
        </button>
      )}
      {here && status === 'connecting' && <p className="muted small">Connecting…</p>}
      {!here && rows.some((p) => p.screenSharing) && <p className="muted small">Join voice to watch screen shares.</p>}
      {error && (connectedRoom === roomId || connectedRoom === null) && <p className="error small">{error}</p>}
    </div>
  );
}

function WatchButton({ identity }: { identity: string }) {
  const watching = useVoice((s) => s.shares.find((x) => x.identity === identity)?.watching ?? false);
  return (
    <button
      className={`watch-button small ${watching ? '' : 'primary'}`}
      onClick={() => (watching ? voice.stopWatching(identity) : voice.watch(identity))}
    >
      {watching ? 'Stop watching' : 'Watch screen'}
    </button>
  );
}

function ParticipantRow({ p, name, live }: { p: ParticipantView; name: string; live: boolean }) {
  const [open, setOpen] = useState(false);
  const volume = usePreferences((s) => (p.userId === null ? 1 : (s.volumes[p.userId] ?? 1)));
  const adjustable = live && !p.isLocal && p.userId !== null;

  return (
    <div className={`participant ${p.speaking ? 'speaking' : ''}`} data-identity={p.identity}>
      <button
        className="participant-main"
        onClick={() => adjustable && setOpen(!open)}
        title={adjustable ? 'Adjust volume' : undefined}
        disabled={!adjustable}
      >
        <span className="avatar" aria-hidden>
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="grow ellipsis">
          {name}
          {p.isLocal && <span className="muted small"> (you)</span>}
        </span>
        {p.isBot && <span className="tag">bot</span>}
        {p.screenSharing && (
          <span className="live-badge" title="Sharing screen">
            <ScreenIcon />
          </span>
        )}
        {live && !p.micEnabled && (
          <span className="state-icon" title="Muted" aria-label="Muted">
            <MicOffIcon />
          </span>
        )}
        {live && p.deafened && (
          <span className="state-icon" title="Deafened" aria-label="Deafened">
            <HeadphonesOffIcon />
          </span>
        )}
        {adjustable && volume !== 1 && <span className="muted small">{Math.round(volume * 100)}%</span>}
        {live && p.quality === 'poor' && (
          <span className="warn small" title="Weak connection">
            !
          </span>
        )}
      </button>
      {live && p.screenSharing && !p.isLocal && <WatchButton identity={p.identity} />}
      {open && adjustable && (
        <div className="volume-popover">
          <input
            type="range"
            min={0}
            max={200}
            step={5}
            value={Math.round(volume * 100)}
            onChange={(e) => voice.setVolume(p.userId!, Number(e.target.value) / 100)}
            aria-label={`Volume for ${name}`}
          />
          <span className="small">{Math.round(volume * 100)}%</span>
          <button className="link small" onClick={() => voice.setVolume(p.userId!, 1)}>
            Reset
          </button>
        </div>
      )}
    </div>
  );
}
