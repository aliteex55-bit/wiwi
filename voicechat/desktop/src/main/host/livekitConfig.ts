/** The LiveKit configuration used when hosting on this PC. Pure, so it is unit tested. */

export interface LiveKitPorts {
  /** Signalling (WebSocket) and API. */
  signal: number;
  /** Media over TCP, for networks that block UDP. */
  tcp: number;
  /** Media over UDP, the normal path. */
  udp: number;
}

export const DEFAULT_LIVEKIT_PORTS: LiveKitPorts = { signal: 7880, tcp: 7881, udp: 7882 };

export interface LiveKitHostOptions {
  apiKey: string;
  apiSecret: string;
  ports: LiveKitPorts;
  /** The address advertised to everyone: the public IP when friends join over the internet, else the LAN IP. */
  advertisedIp: string;
  /** Where LiveKit reports joins and leaves (the app server on this PC). */
  webhookUrl: string;
}

const q = (value: string) => JSON.stringify(value);

export function livekitConfig(o: LiveKitHostOptions): string {
  return [
    `port: ${o.ports.signal}`,
    'rtc:',
    `  tcp_port: ${o.ports.tcp}`,
    `  udp_port: ${o.ports.udp}`,
    '  use_external_ip: false',
    `  node_ip: ${q(o.advertisedIp)}`,
    // Also offer this PC's own network addresses, so people on the same Wi-Fi connect directly
    // even when the advertised address is the public one (no reliance on the router looping back).
    '  advertise_internal_ip: true',
    // And 127.0.0.1, for the host's own window.
    '  enable_loopback_candidate: true',
    'keys:',
    `  ${q(o.apiKey)}: ${q(o.apiSecret)}`,
    'webhook:',
    `  api_key: ${q(o.apiKey)}`,
    '  urls:',
    `    - ${q(o.webhookUrl)}`,
    'room:',
    '  empty_timeout: 60',
    '  departure_timeout: 10',
    'logging:',
    '  level: info',
    '',
  ].join('\n');
}
