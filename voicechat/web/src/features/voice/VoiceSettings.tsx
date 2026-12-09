import { createAudioAnalyser, Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { useVoice, voice } from '../../voice/controller';
import { usePreferences } from '../../voice/preferences';

export function VoiceSettings({ onClose }: { onClose: () => void }) {
  const { devices, activeDevices, canSelectOutput, status, micEnabled } = useVoice();
  const prefs = usePreferences();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    // Device names are only visible after the browser has granted microphone access once.
    void voice.refreshDevices(true);
  }, []);

  const input = activeDevices.audioinput ?? prefs.audioInput ?? 'default';
  const output = activeDevices.audiooutput ?? prefs.audioOutput ?? 'default';

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} onCancel={onClose}>
      <div className="row space-between">
        <h2>Voice settings</h2>
        <button onClick={onClose}>Close</button>
      </div>

      <label>
        Microphone
        <select value={input} onChange={(e) => void voice.selectDevice('audioinput', e.target.value)}>
          {devices.audioinput.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || 'Microphone'}
            </option>
          ))}
        </select>
      </label>
      {status === 'connected' && micEnabled && <MicLevel />}

      <label>
        Speakers / headphones
        {canSelectOutput ? (
          <select value={output} onChange={(e) => void voice.selectDevice('audiooutput', e.target.value)}>
            {devices.audiooutput.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || 'Output'}
              </option>
            ))}
          </select>
        ) : (
          <span className="small">
            This browser always uses the system output. Chrome, Edge and the desktop app can choose.
          </span>
        )}
      </label>

      <label>
        Screen-share audio volume · {Math.round(prefs.streamVolume * 100)}%
        <input
          type="range"
          min={0}
          max={200}
          step={5}
          value={Math.round(prefs.streamVolume * 100)}
          onChange={(e) => voice.setStreamVolume(Number(e.target.value) / 100)}
        />
      </label>

      <label>
        When I share my screen, favour
        <select
          value={prefs.shareMode}
          onChange={(e) => usePreferences.setState({ shareMode: e.target.value as 'motion' | 'detail' })}
        >
          <option value="motion">Smooth motion: games and video (1080p, 30 fps)</option>
          <option value="detail">Sharp detail: text and code (1080p, 15 fps)</option>
        </select>
      </label>

      <p className="muted small">
        Echo cancellation and noise suppression are on. Use headphones when testing two windows on one computer.
      </p>
    </dialog>
  );
}

/** A live meter for your own microphone, so you can see it is picking you up. */
function MicLevel() {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    const track = voice.currentRoom?.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
    if (!track) return;
    const { calculateVolume, cleanup } = createAudioAnalyser(track, { cloneTrack: true });
    let frame = 0;
    const tick = () => {
      setLevel(calculateVolume());
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      void cleanup();
    };
  }, []);
  return (
    <div className="meter" aria-label="Microphone level">
      <div className="meter-fill" style={{ width: `${Math.min(100, Math.sqrt(level) * 140)}%` }} />
    </div>
  );
}
