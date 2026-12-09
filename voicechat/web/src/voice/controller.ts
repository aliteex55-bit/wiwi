import { VOICE_ATTRIBUTES, userIdFromIdentity } from '@voicechat/shared';
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  type Participant,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type RemoteVideoTrack,
  Room,
  RoomEvent,
  ScreenSharePresets,
  Track,
  supportsAudioOutputSelection,
} from 'livekit-client';
import { create } from 'zustand';
import { api } from '../api/client';
import { platform } from '../platform';
import { RoomDataBus } from './dataBus';
import { usePreferences, volumeFor } from './preferences';

export interface ParticipantView {
  identity: string;
  userId: number | null;
  /** Name from the token; the UI prefers the server's member list. */
  name: string;
  isLocal: boolean;
  isBot: boolean;
  micEnabled: boolean;
  speaking: boolean;
  deafened: boolean;
  screenSharing: boolean;
  quality: 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';
}

export interface ScreenShareView {
  identity: string;
  userId: number | null;
  name: string;
  hasAudio: boolean;
  watching: boolean;
  /** Present once the video is being received (only while watching). */
  track: RemoteVideoTrack | null;
}

export interface DeviceList {
  audioinput: MediaDeviceInfo[];
  audiooutput: MediaDeviceInfo[];
}

export interface VoiceState {
  status: 'idle' | 'connecting' | 'connected' | 'reconnecting';
  roomId: number | null;
  error: string | null;
  micEnabled: boolean;
  deafened: boolean;
  /** The browser blocked audio playback until the user clicks something. */
  audioBlocked: boolean;
  participants: ParticipantView[];
  /** Other people's screen shares in this call. */
  shares: ScreenShareView[];
  /** Whether you are sharing your own screen. */
  sharing: boolean;
  devices: DeviceList;
  /** The device each kind is actually using right now, when connected. */
  activeDevices: { audioinput?: string; audiooutput?: string };
  canSelectOutput: boolean;
}

export const useVoice = create<VoiceState>(() => ({
  status: 'idle',
  roomId: null,
  error: null,
  micEnabled: false,
  deafened: false,
  audioBlocked: false,
  participants: [],
  shares: [],
  sharing: false,
  devices: { audioinput: [], audiooutput: [] },
  activeDevices: {},
  canSelectOutput: supportsAudioOutputSelection(),
}));

const QUALITIES: string[] = [
  ConnectionQuality.Excellent,
  ConnectionQuality.Good,
  ConnectionQuality.Poor,
  ConnectionQuality.Lost,
];
const qualityName = (q: ConnectionQuality): ParticipantView['quality'] =>
  QUALITIES.includes(q) ? (q as ParticipantView['quality']) : 'unknown';

function micError(error: unknown): string {
  const name = (error as { name?: string })?.name;
  if (name === 'NotAllowedError')
    return 'Microphone access is blocked. Allow it from the icon in the address bar, then press the microphone button.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'No microphone found. Plug one in or pick another in voice settings.';
  if (name === 'NotReadableError') return 'The microphone is in use by another app or could not be opened.';
  return `Could not start the microphone: ${(error as Error)?.message ?? error}`;
}

function shareError(error: unknown): string | null {
  const name = (error as { name?: string })?.name;
  // Closing the picker without choosing is not an error worth showing.
  if (name === 'NotAllowedError') return null;
  if (name === 'NotSupportedError') return 'This browser cannot share the screen.';
  return `Could not share the screen: ${(error as Error)?.message ?? error}`;
}

/**
 * Owns the connection to one LiveKit room at a time and mirrors what the UI needs into the
 * `useVoice` store. Everything LiveKit-specific on the client lives here (and in the data bus).
 */
class VoiceController {
  private room: Room | null = null;
  private audioContainer: HTMLDivElement | null = null;
  private micWasEnabled = true;
  private buses = new Map<string, RoomDataBus>();
  /** Screen shares (by participant identity) this user is watching. Set by the screen-share UI. */
  watching = new Set<string>();

  get currentRoom(): Room | null {
    return this.room;
  }

  async join(roomId: number) {
    const state = useVoice.getState();
    if (state.roomId === roomId && state.status !== 'idle') return;
    await this.leave();
    useVoice.setState({ status: 'connecting', roomId, error: null });

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      // Routes playback through Web Audio: allows per-person volume above 100%.
      webAudioMix: true,
      audioCaptureDefaults: {
        deviceId: await this.savedDevice('audioinput'),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      audioOutput: { deviceId: (await this.savedDevice('audiooutput')) ?? 'default' },
    });
    this.room = room;
    this.bind(room);

    try {
      const { url, token } = await api.voiceToken(roomId);
      if (this.room !== room) return;
      await room.connect(url, token, { autoSubscribe: false });
    } catch (error) {
      if (this.room === room) {
        await this.leave();
        useVoice.setState({ error: `Could not join voice: ${(error as Error).message}` });
      }
      return;
    }
    if (this.room !== room) return;

    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) this.updateSubscription(pub, p);
    }
    useVoice.setState({ status: 'connected', deafened: false });
    await this.enableMic(true);
    await room.startAudio().catch(() => undefined);
    void this.refreshDevices();
    this.emit();
  }

  async leave() {
    const room = this.room;
    this.room = null;
    for (const bus of this.buses.values()) bus.dispose();
    this.buses.clear();
    this.watching.clear();
    if (room) await room.disconnect();
    this.audioContainer?.replaceChildren();
    useVoice.setState({
      status: 'idle',
      roomId: null,
      participants: [],
      shares: [],
      sharing: false,
      micEnabled: false,
      deafened: false,
      audioBlocked: false,
    });
  }

  async toggleScreenShare() {
    const room = this.room;
    if (!room) return;
    if (room.localParticipant.isScreenShareEnabled) {
      await room.localParticipant.setScreenShareEnabled(false);
      return this.emit();
    }
    if (!platform.canShareScreen()) {
      useVoice.setState({ error: 'This browser cannot share the screen.' });
      return;
    }
    if (!(await platform.prepareScreenShare())) return;

    const { shareMode } = usePreferences.getState();
    const preset = shareMode === 'detail' ? ScreenSharePresets.h1080fps15 : ScreenSharePresets.h1080fps30;
    try {
      await room.localParticipant.setScreenShareEnabled(
        true,
        {
          audio: platform.screenShareAudio() !== 'none',
          systemAudio: 'include',
          selfBrowserSurface: 'exclude',
          surfaceSwitching: 'include',
          // Keep your own copy of a shared tab audible to you while others hear it too.
          suppressLocalAudioPlayback: false,
          contentHint: shareMode === 'detail' ? 'detail' : 'motion',
          resolution: preset.resolution,
        },
        { screenShareEncoding: preset.encoding },
      );
      useVoice.setState({ error: null });
    } catch (error) {
      const message = shareError(error);
      if (message) useVoice.setState({ error: message });
    }
    this.emit();
  }

  /** Starts receiving someone's screen share (video and its audio). */
  watch(identity: string) {
    this.watching.add(identity);
    this.refreshSubscriptions();
  }

  stopWatching(identity: string) {
    this.watching.delete(identity);
    this.refreshSubscriptions();
  }

  async toggleMic() {
    const { micEnabled, deafened } = useVoice.getState();
    if (deafened && !micEnabled) return this.setDeafened(false, true);
    await this.enableMic(!micEnabled);
  }

  async toggleDeafen() {
    await this.setDeafened(!useVoice.getState().deafened);
  }

  /** Lets the browser play audio after it blocked autoplay. Must run from a click. */
  async unblockAudio() {
    await this.room?.startAudio();
    this.emit();
  }

  setVolume(userId: number, volume: number) {
    usePreferences.setState((s) => ({ volumes: { ...s.volumes, [userId]: volume } }));
    this.applyVolumes();
  }

  setStreamVolume(volume: number) {
    usePreferences.setState({ streamVolume: volume });
    this.applyVolumes();
  }

  async refreshDevices(requestPermission = false) {
    try {
      const [audioinput, audiooutput] = await Promise.all([
        Room.getLocalDevices('audioinput', requestPermission),
        useVoice.getState().canSelectOutput ? Room.getLocalDevices('audiooutput', false) : Promise.resolve([]),
      ]);
      useVoice.setState({
        devices: { audioinput, audiooutput },
        activeDevices: this.room
          ? {
              audioinput: this.room.getActiveDevice('audioinput'),
              audiooutput: this.room.getActiveDevice('audiooutput'),
            }
          : {},
      });
    } catch (error) {
      useVoice.setState({ error: micError(error) });
    }
  }

  async selectDevice(kind: 'audioinput' | 'audiooutput', deviceId: string) {
    usePreferences.setState(kind === 'audioinput' ? { audioInput: deviceId } : { audioOutput: deviceId });
    if (this.room) {
      try {
        await this.room.switchActiveDevice(kind, deviceId);
      } catch (error) {
        useVoice.setState({ error: micError(error) });
      }
    }
    await this.refreshDevices();
  }

  /**
   * A namespaced channel for custom real-time data between everyone in the current voice room,
   * for apps that plug in later (see RoomDataBus). Returns null when not connected.
   */
  dataBus(app: string): RoomDataBus | null {
    if (!this.room || useVoice.getState().status === 'idle') return null;
    let bus = this.buses.get(app);
    if (!bus) {
      bus = new RoomDataBus(this.room, app);
      this.buses.set(app, bus);
    }
    return bus;
  }

  /** Re-evaluates which remote tracks to receive. Called by the screen-share UI when watching changes. */
  refreshSubscriptions() {
    if (!this.room) return;
    for (const p of this.room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) this.updateSubscription(pub, p);
    }
    this.applyVolumes();
    this.emit();
  }

  // ---- internals ----

  private async savedDevice(kind: 'audioinput' | 'audiooutput'): Promise<string | undefined> {
    const prefs = usePreferences.getState();
    const id = kind === 'audioinput' ? prefs.audioInput : prefs.audioOutput;
    if (!id) return undefined;
    // Ignore a remembered device that is no longer plugged in.
    const devices = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
    return devices?.some((d) => d.kind === kind && d.deviceId === id) ? id : undefined;
  }

  private async enableMic(enabled: boolean) {
    const room = this.room;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(enabled);
      if (enabled) useVoice.setState({ error: null });
    } catch (error) {
      useVoice.setState({ error: micError(error) });
    }
    this.emit();
    if (enabled) void this.refreshDevices();
  }

  private async setDeafened(deafened: boolean, forceMicOn = false) {
    const room = this.room;
    if (!room) return;
    if (deafened) {
      this.micWasEnabled = room.localParticipant.isMicrophoneEnabled;
      useVoice.setState({ deafened: true });
      await this.enableMic(false);
    } else {
      useVoice.setState({ deafened: false });
      if (this.micWasEnabled || forceMicOn) await this.enableMic(true);
    }
    this.applyVolumes();
    await room.localParticipant
      .setAttributes({ [VOICE_ATTRIBUTES.deafened]: deafened ? '1' : '0' })
      .catch(() => undefined);
    this.emit();
  }

  /** Microphones are always received; screen shares only while someone is watching them. */
  private updateSubscription(pub: RemoteTrackPublication, participant: RemoteParticipant) {
    const source = pub.source;
    if (source === Track.Source.Microphone) {
      if (!pub.isSubscribed) pub.setSubscribed(true);
    } else if (source === Track.Source.ScreenShare || source === Track.Source.ScreenShareAudio) {
      const want = this.watching.has(participant.identity);
      if (pub.isSubscribed !== want) pub.setSubscribed(want);
    }
  }

  private applyVolumes() {
    const room = this.room;
    if (!room) return;
    const { deafened } = useVoice.getState();
    const { streamVolume } = usePreferences.getState();
    for (const p of room.remoteParticipants.values()) {
      const userId = userIdFromIdentity(p.identity);
      p.setVolume(deafened ? 0 : volumeFor(userId), Track.Source.Microphone);
      p.setVolume(deafened ? 0 : streamVolume, Track.Source.ScreenShareAudio);
    }
  }

  private attachAudio(track: RemoteTrack) {
    if (!this.audioContainer) {
      this.audioContainer = document.createElement('div');
      this.audioContainer.hidden = true;
      document.body.appendChild(this.audioContainer);
    }
    const el = track.attach();
    el.dataset.trackSid = track.sid ?? '';
    this.audioContainer.appendChild(el);
  }

  private bind(room: Room) {
    const emit = () => this.room === room && this.emit();

    room
      .on(RoomEvent.TrackPublished, (pub, participant) => {
        this.updateSubscription(pub, participant);
        emit();
      })
      .on(RoomEvent.TrackSubscribed, (track, _pub, _participant) => {
        if (track.kind === Track.Kind.Audio) this.attachAudio(track);
        this.applyVolumes();
        emit();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove());
        emit();
      })
      .on(RoomEvent.TrackUnpublished, (pub, participant) => {
        // A share that ends is no longer being watched; a new one starts unwatched again.
        if (pub.source === Track.Source.ScreenShare) this.watching.delete(participant.identity);
        emit();
      })
      .on(RoomEvent.TrackMuted, emit)
      .on(RoomEvent.TrackUnmuted, emit)
      .on(RoomEvent.LocalTrackPublished, emit)
      .on(RoomEvent.LocalTrackUnpublished, emit)
      .on(RoomEvent.ParticipantConnected, () => {
        this.applyVolumes();
        emit();
      })
      .on(RoomEvent.ParticipantDisconnected, emit)
      .on(RoomEvent.ActiveSpeakersChanged, emit)
      .on(RoomEvent.ParticipantAttributesChanged, emit)
      .on(RoomEvent.ConnectionQualityChanged, emit)
      .on(RoomEvent.ActiveDeviceChanged, () => void this.refreshDevices())
      .on(RoomEvent.MediaDevicesChanged, () => void this.refreshDevices())
      .on(RoomEvent.AudioPlaybackStatusChanged, emit)
      // Screen-share failures arrive here too (without a kind); toggleScreenShare reports those itself.
      .on(RoomEvent.MediaDevicesError, (error, kind) => {
        if (kind === 'audioinput') useVoice.setState({ error: micError(error) });
      })
      .on(RoomEvent.ConnectionStateChanged, (state) => {
        if (this.room !== room) return;
        if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
          useVoice.setState({ status: 'reconnecting' });
        } else if (state === ConnectionState.Connected && useVoice.getState().status !== 'connecting') {
          useVoice.setState({ status: 'connected' });
        }
      })
      .on(RoomEvent.Disconnected, (reason) => {
        if (this.room !== room) return;
        const message =
          reason === DisconnectReason.PARTICIPANT_REMOVED
            ? 'You were removed from the voice channel.'
            : reason === DisconnectReason.ROOM_DELETED
              ? 'The voice channel was closed.'
              : reason === DisconnectReason.DUPLICATE_IDENTITY
                ? 'You joined this voice channel from another window or device.'
                : reason === DisconnectReason.CLIENT_INITIATED
                  ? null
                  : 'Lost the connection to voice.';
        void this.leave().then(() => useVoice.setState({ error: message }));
      });
  }

  private emit() {
    const room = this.room;
    if (!room) return;
    const { deafened } = useVoice.getState();
    const view = (p: Participant, isLocal: boolean): ParticipantView => ({
      identity: p.identity,
      userId: userIdFromIdentity(p.identity),
      name: p.name || p.identity,
      isLocal,
      isBot: p.isAgent || p.attributes.kind === 'bot',
      micEnabled: p.isMicrophoneEnabled,
      speaking: p.isSpeaking,
      deafened: isLocal ? deafened : p.attributes[VOICE_ATTRIBUTES.deafened] === '1',
      screenSharing: p.isScreenShareEnabled,
      quality: qualityName(p.connectionQuality),
    });
    const participants = [
      view(room.localParticipant, true),
      ...[...room.remoteParticipants.values()].map((p) => view(p, false)),
    ];
    const shares: ScreenShareView[] = [];
    for (const p of room.remoteParticipants.values()) {
      const video = p.getTrackPublication(Track.Source.ScreenShare);
      if (!video) continue;
      shares.push({
        identity: p.identity,
        userId: userIdFromIdentity(p.identity),
        name: p.name || p.identity,
        hasAudio: !!p.getTrackPublication(Track.Source.ScreenShareAudio),
        watching: this.watching.has(p.identity),
        track: video.isSubscribed ? ((video.videoTrack as RemoteVideoTrack | undefined) ?? null) : null,
      });
    }
    useVoice.setState({
      participants,
      shares,
      sharing: room.localParticipant.isScreenShareEnabled,
      micEnabled: room.localParticipant.isMicrophoneEnabled,
      audioBlocked: !room.canPlaybackAudio,
    });
  }
}

export const voice = new VoiceController();

// Expose for debugging and for apps embedding this client later.
declare global {
  interface Window {
    voicechat?: { voice: VoiceController };
  }
}
window.voicechat = { voice };
