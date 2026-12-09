/**
 * The few things that differ between running in a browser and in the future desktop (Electron) app.
 * Everything else, including all of WebRTC, goes through livekit-client and is identical in both.
 */
export interface Platform {
  readonly name: 'browser' | 'electron';

  /** Whether this platform can capture a screen or window at all. */
  canShareScreen(): boolean;

  /**
   * What audio can travel with a screen share here:
   * - 'system': the whole computer's sound (Chromium on Windows and ChromeOS, Electron on Windows)
   * - 'tab':    only a browser tab's sound (Chromium on macOS and Linux)
   * - 'none':   no audio (Firefox, Safari)
   */
  screenShareAudio(): 'system' | 'tab' | 'none';

  /**
   * Runs before capture starts. Resolve false if the user cancelled.
   *
   * Browser: nothing to do, getDisplayMedia shows the browser's own picker.
   * Electron: show our own picker built from desktopCapturer.getSources() (via the preload bridge),
   * send the chosen source id to the main process, and let its session.setDisplayMediaRequestHandler
   * answer the very same getDisplayMedia call that livekit-client makes (with audio: 'loopback'
   * on Windows). No other code has to change.
   */
  prepareScreenShare(): Promise<boolean>;
}
