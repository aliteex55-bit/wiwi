/** Finding this PC's addresses and checking ports. */
import { createSocket } from 'node:dgram';
import { createServer } from 'node:net';
import type { NetworkInterfaceInfo } from 'node:os';

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

/** Adapter names that belong to virtual machines, containers and VPN tunnels rather than the real network. */
const VIRTUAL =
  /vEthernet|virtual|vmware|vbox|hyper-v|docker|br-|veth|wsl|utun|tun|tap|tailscale|zerotier|hamachi|loopback/i;

export function isPrivateIPv4(ip: string): boolean {
  const [a = -1, b = -1] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** 100.64.0.0/10: the internet provider shares one public address between many homes (CGNAT). */
export function isSharedIPv4(ip: string): boolean {
  const [a = -1, b = -1] = ip.split('.').map(Number);
  return a === 100 && b >= 64 && b <= 127;
}

export function isPublicIPv4(ip: string): boolean {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const parts = ip.split('.').map(Number);
  if (parts.some((p) => p > 255)) return false;
  const [a = 0, b = 0] = parts;
  if (isPrivateIPv4(ip) || isSharedIPv4(ip)) return false;
  if (a === 0 || a === 127 || a >= 224) return false;
  if (a === 169 && b === 254) return false;
  return true;
}

/** This PC's address on the home network: a private IPv4 on a real (not virtual) adapter. */
export function pickLanAddress(interfaces: Interfaces): string | null {
  const candidates: { ip: string; score: number }[] = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const a of addresses ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      let score = 0;
      if (isPrivateIPv4(a.address)) score += 10;
      if (a.address.startsWith('192.168.')) score += 3; // the usual home router range
      if (VIRTUAL.test(name)) score -= 20;
      if (/^(eth|en|wl|wi-?fi|ethernet|wlan)/i.test(name)) score += 2;
      if (a.address.startsWith('169.254.')) score -= 30;
      candidates.push({ ip: a.address, score });
    }
  }
  candidates.sort((x, y) => y.score - x.score);
  return candidates[0]?.ip ?? null;
}

/** The first of these ports something else on this PC is already using, or null. */
export async function findBusyPort(
  tcp: number[],
  udp: number[],
): Promise<{ port: number; protocol: 'TCP' | 'UDP' } | null> {
  for (const port of tcp) {
    const free = await new Promise<boolean>((resolve) => {
      const s = createServer();
      s.once('error', () => resolve(false));
      s.listen({ port, host: '0.0.0.0', exclusive: true }, () => s.close(() => resolve(true)));
    });
    if (!free) return { port, protocol: 'TCP' };
  }
  for (const port of udp) {
    const free = await new Promise<boolean>((resolve) => {
      const s = createSocket('udp4');
      s.once('error', () => resolve(false));
      s.bind({ port, address: '0.0.0.0', exclusive: true }, () => s.close(() => resolve(true)));
    });
    if (!free) return { port, protocol: 'UDP' };
  }
  return null;
}

/** Asks a public "what is my IP" service. Used only when the router does not say. */
export async function fetchPublicIp(timeoutMs = 5000): Promise<string | null> {
  try {
    const res = await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(timeoutMs) });
    const ip = (await res.text()).trim();
    return res.ok && isPublicIPv4(ip) ? ip : null;
  } catch {
    return null;
  }
}
