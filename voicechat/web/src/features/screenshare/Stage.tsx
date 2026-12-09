import type { RemoteVideoTrack } from 'livekit-client';
import { useEffect, useRef } from 'react';
import { type ScreenShareView, useVoice, voice } from '../../voice/controller';
import { usePreferences } from '../../voice/preferences';
import { ExpandIcon, ScreenIcon, VolumeIcon } from '../../ui/Icons';
import { useDisplayName } from '../voice/names';

/** Screen shares in the room you are in: the ones you watch, and a prompt for the others. */
export function Stage({ roomId }: { roomId: number }) {
  const { roomId: callRoom, status, shares } = useVoice();
  const nameOf = useDisplayName(roomId);
  if (callRoom !== roomId || status === 'idle' || shares.length === 0) return null;

  const watched = shares.filter((s) => s.watching);
  const others = shares.filter((s) => !s.watching);

  return (
    <>
      {watched.length > 0 && (
        <div className={`stage tiles-${Math.min(watched.length, 4)}`} data-testid="stage">
          {watched.map((s) => (
            <ShareTile key={s.identity} share={s} name={nameOf(s.userId, s.name)} />
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="share-banner">
          {others.map((s) => (
            <div key={s.identity} className="row gap">
              <span className="live-badge">
                <ScreenIcon />
              </span>
              <span className="grow">
                <strong>{nameOf(s.userId, s.name)}</strong> is sharing their screen
              </span>
              <button className="primary" onClick={() => voice.watch(s.identity)}>
                Watch
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function ShareTile({ share, name }: { share: ScreenShareView; name: string }) {
  const tile = useRef<HTMLDivElement>(null);
  const streamVolume = usePreferences((s) => s.streamVolume);
  const deafened = useVoice((s) => s.deafened);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void tile.current?.requestFullscreen();
  };

  return (
    <div className="share-tile" ref={tile}>
      {share.track ? (
        <VideoTrackView track={share.track} onDoubleClick={toggleFullscreen} />
      ) : (
        <div className="share-loading muted">Connecting to {name}'s screen…</div>
      )}
      <div className="share-toolbar">
        <span className="share-name">{name}</span>
        <span className="grow" />
        {share.hasAudio && (
          <label className="inline share-volume" title={deafened ? 'You are deafened' : 'Stream volume'}>
            <VolumeIcon />
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={Math.round(streamVolume * 100)}
              onChange={(e) => voice.setStreamVolume(Number(e.target.value) / 100)}
              aria-label={`Stream volume for ${name}`}
            />
          </label>
        )}
        <button className="icon-button" onClick={toggleFullscreen} title="Fullscreen" aria-label="Fullscreen">
          <ExpandIcon />
        </button>
        <button onClick={() => voice.stopWatching(share.identity)}>Stop watching</button>
      </div>
    </div>
  );
}

/** Renders a LiveKit video track. LiveKit sizes the stream it sends to the element's size and visibility. */
function VideoTrackView({ track, onDoubleClick }: { track: RemoteVideoTrack; onDoubleClick: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <video ref={ref} className="share-video" autoPlay playsInline muted onDoubleClick={onDoubleClick} />;
}
