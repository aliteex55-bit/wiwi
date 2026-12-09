import { useState } from 'react';
import { useVoice, voice } from '../../voice/controller';
import { useRooms } from '../../stores/rooms';
import { HeadphonesIcon, HeadphonesOffIcon, LeaveIcon, MicIcon, MicOffIcon, SettingsIcon } from '../../ui/Icons';
import { VoiceSettings } from './VoiceSettings';

/** The always-visible controls for the call you are in, at the bottom of the room list. */
export function VoiceBar() {
  const { status, roomId, micEnabled, deafened, audioBlocked } = useVoice();
  const roomName = useRooms((s) => s.rooms.find((r) => r.id === roomId)?.name);
  const [settings, setSettings] = useState(false);
  const inCall = status !== 'idle';

  return (
    <>
      {inCall && (
        <div className="voice-bar">
          <div className="row gap">
            <div className="grow">
              <div className={`voice-status ${status}`}>
                {status === 'connected'
                  ? 'Voice connected'
                  : status === 'reconnecting'
                    ? 'Reconnecting…'
                    : 'Connecting…'}
              </div>
              <div className="small muted ellipsis">#{roomName}</div>
            </div>
            <button
              className="icon-button danger"
              onClick={() => void voice.leave()}
              title="Leave voice"
              aria-label="Leave voice"
            >
              <LeaveIcon />
            </button>
          </div>
          {audioBlocked && (
            <button className="small audio-blocked" onClick={() => void voice.unblockAudio()}>
              The browser paused audio. Click to hear the call.
            </button>
          )}
        </div>
      )}
      <div className="voice-controls">
        <button
          className={`icon-button ${inCall && !micEnabled ? 'off' : ''}`}
          onClick={() => void voice.toggleMic()}
          disabled={!inCall}
          title={micEnabled ? 'Mute' : 'Unmute'}
          aria-label={micEnabled ? 'Mute' : 'Unmute'}
          aria-pressed={inCall && !micEnabled}
        >
          {inCall && !micEnabled ? <MicOffIcon /> : <MicIcon />}
        </button>
        <button
          className={`icon-button ${deafened ? 'off' : ''}`}
          onClick={() => void voice.toggleDeafen()}
          disabled={!inCall}
          title={deafened ? 'Undeafen' : 'Deafen'}
          aria-label={deafened ? 'Undeafen' : 'Deafen'}
          aria-pressed={deafened}
        >
          {deafened ? <HeadphonesOffIcon /> : <HeadphonesIcon />}
        </button>
        <button
          className="icon-button"
          onClick={() => setSettings(true)}
          title="Voice settings"
          aria-label="Voice settings"
        >
          <SettingsIcon />
        </button>
      </div>
      {settings && <VoiceSettings onClose={() => setSettings(false)} />}
    </>
  );
}
