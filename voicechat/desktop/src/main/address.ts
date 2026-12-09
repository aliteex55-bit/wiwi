/** Turning what people paste ("join friends") into a server address, and related checks. Pure, so it is unit tested. */

/** The port a hosted Voicechat listens on unless changed. */
export const DEFAULT_PORT = 8080;

export interface ServerTarget {
  /** e.g. http://203.0.113.5:8080 */
  origin: string;
  /** Page to open there: an invite (/invite/CODE) or the app itself (/). */
  path: string;
}

/**
 * Accepts an invite link (http://203.0.113.5:8080/invite/abc), a plain address (203.0.113.5:8080,
 * chat.example.com) or a full URL. Addresses typed without http:// or a port get Voicechat's defaults.
 */
export function parseServerInput(input: string): ServerTarget | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text);
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `http://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || url.username || url.password) return null;
  if (!hasScheme && !url.port) url.port = String(DEFAULT_PORT);
  const invite = url.pathname.match(/^\/invite\/([A-Za-z0-9_-]+)\/?$/);
  return { origin: url.origin, path: invite ? `/invite/${invite[1]}` : '/' };
}

export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);
}

/**
 * Browsers only allow the microphone and screen capture on HTTPS or this computer. A server
 * hosted on a friend's PC is plain http://, so the app tells Chromium to trust that one address.
 */
export function needsInsecureOriginException(origin: string): boolean {
  const url = new URL(origin);
  return url.protocol === 'http:' && !isLoopbackHost(url.hostname);
}

export function sameOrigin(url: string, origin: string): boolean {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}
