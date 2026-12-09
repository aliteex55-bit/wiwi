/**
 * A small UPnP client: finds the home router and asks it to forward ports to this PC, so friends
 * outside the home can connect without anyone touching router settings. Many routers allow this;
 * when one does not, the hosting screen explains how to forward the ports by hand.
 */
import { createSocket } from 'node:dgram';

const SSDP = { address: '239.255.255.250', port: 1900 };
const SEARCH_TARGETS = [
  'urn:schemas-upnp-org:device:InternetGatewayDevice:1',
  'urn:schemas-upnp-org:device:InternetGatewayDevice:2',
  'urn:schemas-upnp-org:service:WANIPConnection:1',
  'urn:schemas-upnp-org:service:WANPPPConnection:1',
];

export class UpnpError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}

export interface ControlService {
  serviceType: string;
  controlUrl: string;
}

/** Reads the router's device description and returns its port-forwarding services, best first. */
export function parseDescription(xml: string, location: string): ControlService[] {
  const base = xml.match(/<URLBase>\s*([^<\s]+)\s*<\/URLBase>/i)?.[1] ?? location;
  const services: ControlService[] = [];
  for (const [, block = ''] of xml.matchAll(/<service>([\s\S]*?)<\/service>/gi)) {
    const serviceType = block.match(/<serviceType>\s*([^<\s]+)\s*<\/serviceType>/i)?.[1];
    const control = block.match(/<controlURL>\s*([^<\s]+)\s*<\/controlURL>/i)?.[1];
    if (!serviceType || !control || !/:WAN(IP|PPP)Connection:\d+$/.test(serviceType)) continue;
    try {
      services.push({ serviceType, controlUrl: new URL(control, base).href });
    } catch {
      // ignore a malformed entry
    }
  }
  // Prefer WANIPConnection (most routers) over WANPPPConnection.
  return services.sort((a, b) => Number(b.serviceType.includes('WANIP')) - Number(a.serviceType.includes('WANIP')));
}

export interface DiscoverOptions {
  /** Send from this address, so the search goes out on the home network rather than a VPN. */
  localAddress?: string;
  timeoutMs?: number;
  /** Where to send the search (tests use a local fake router). */
  target?: { address: string; port: number };
}

/** Sends an SSDP search and collects the description URLs routers answer with. */
export function discoverLocations(options: DiscoverOptions = {}): Promise<string[]> {
  const { timeoutMs = 3000, target = SSDP } = options;
  return new Promise((resolve) => {
    const found = new Set<string>();
    const socket = createSocket({ type: 'udp4', reuseAddr: true });
    let early: NodeJS.Timeout | undefined;
    const finish = () => {
      clearTimeout(timer);
      clearTimeout(early);
      socket.close();
      resolve([...found]);
    };
    const timer = setTimeout(finish, timeoutMs);
    socket.on('error', finish);
    socket.on('message', (msg) => {
      const location = msg.toString().match(/^location:\s*(\S+)/im)?.[1];
      if (!location || !/^https?:\/\//i.test(location)) return;
      found.add(location);
      // One router answering is enough; give others a moment, then stop.
      early ??= setTimeout(finish, 400);
    });
    socket.bind({ port: 0, address: options.localAddress }, () => {
      for (const st of SEARCH_TARGETS) {
        const message = Buffer.from(
          `M-SEARCH * HTTP/1.1\r\nHOST: ${SSDP.address}:${SSDP.port}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`,
        );
        socket.send(message, target.port, target.address);
      }
    });
  });
}

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface PortMapping {
  protocol: 'TCP' | 'UDP';
  port: number;
  internalClient: string;
  description: string;
  leaseSeconds: number;
}

export class Gateway {
  constructor(readonly service: ControlService) {}

  private async call(action: string, args: Record<string, string | number> = {}): Promise<string> {
    const { serviceType, controlUrl } = this.service;
    const params = Object.entries(args)
      .map(([k, v]) => `<${k}>${escapeXml(String(v))}</${k}>`)
      .join('');
    const body =
      '<?xml version="1.0"?>' +
      '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
      `<s:Body><u:${action} xmlns:u="${serviceType}">${params}</u:${action}></s:Body></s:Envelope>`;
    const res = await fetch(controlUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${serviceType}#${action}"` },
      body,
      signal: AbortSignal.timeout(5000),
    });
    const text = await res.text();
    if (!res.ok) {
      const code = Number(text.match(/<errorCode>(\d+)<\/errorCode>/)?.[1]) || undefined;
      const description = text.match(/<errorDescription>([^<]*)<\/errorDescription>/)?.[1] ?? `HTTP ${res.status}`;
      throw new UpnpError(`${action} failed: ${description}`, code);
    }
    return text;
  }

  async externalIp(): Promise<string | null> {
    const text = await this.call('GetExternalIPAddress');
    return text.match(/<NewExternalIPAddress>\s*([^<\s]*)\s*<\/NewExternalIPAddress>/)?.[1] || null;
  }

  async addPortMapping(m: PortMapping): Promise<void> {
    const add = (lease: number) =>
      this.call('AddPortMapping', {
        NewRemoteHost: '',
        NewExternalPort: m.port,
        NewProtocol: m.protocol,
        NewInternalPort: m.port,
        NewInternalClient: m.internalClient,
        NewEnabled: 1,
        NewPortMappingDescription: m.description,
        NewLeaseDuration: lease,
      });
    try {
      await add(m.leaseSeconds);
    } catch (error) {
      const code = error instanceof UpnpError ? error.code : undefined;
      if (code === 725) return void (await add(0)); // router only supports permanent mappings
      if (code === 718) {
        // Already mapped, usually by an earlier run: replace it.
        await this.deletePortMapping(m.protocol, m.port).catch(() => {});
        return void (await add(m.leaseSeconds));
      }
      throw error;
    }
  }

  async deletePortMapping(protocol: 'TCP' | 'UDP', port: number): Promise<void> {
    await this.call('DeletePortMapping', { NewRemoteHost: '', NewExternalPort: port, NewProtocol: protocol });
  }
}

/** Finds the router's port-forwarding service, or null if none answers. */
export async function findGateway(options: DiscoverOptions = {}): Promise<Gateway | null> {
  for (const location of await discoverLocations(options)) {
    try {
      const res = await fetch(location, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) continue;
      const service = parseDescription(await res.text(), location)[0];
      if (service) return new Gateway(service);
    } catch {
      // try the next one
    }
  }
  return null;
}
