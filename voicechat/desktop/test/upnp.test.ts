import { createSocket, type Socket } from 'node:dgram';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverLocations, findGateway, parseDescription } from '../src/main/host/upnp';

const description = (base = '') => `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">${base}
  <device><deviceType>urn:schemas-upnp-org:device:InternetGatewayDevice:1</deviceType>
    <serviceList><service><serviceType>urn:schemas-upnp-org:service:Layer3Forwarding:1</serviceType><controlURL>/l3f</controlURL></service></serviceList>
    <deviceList><device><deviceList><device>
      <serviceList>
        <service><serviceType>urn:schemas-upnp-org:service:WANCommonInterfaceConfig:1</serviceType><controlURL>/common</controlURL></service>
        <service>
          <serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType>
          <controlURL>/ctl/IPConn</controlURL>
        </service>
      </serviceList>
    </device></deviceList></device></deviceList>
  </device>
</root>`;

/** A pretend home router: answers SSDP searches and port-forwarding SOAP calls. */
class FakeRouter {
  ssdp!: Socket;
  http!: Server;
  mappings = new Map<string, { client: string; lease: number }>();
  permanentOnly = false;
  externalIp = '203.0.113.9';

  async start() {
    this.http = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        if (req.method === 'GET' && req.url === '/desc.xml') return res.end(description());
        const action = String(req.headers.soapaction).replace(/"/g, '').split('#')[1];
        const arg = (name: string) => body.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? '';
        const fault = (code: number) => {
          res.statusCode = 500;
          res.end(
            `<s:Envelope><s:Body><s:Fault><detail><UPnPError><errorCode>${code}</errorCode><errorDescription>err ${code}</errorDescription></UPnPError></detail></s:Fault></s:Body></s:Envelope>`,
          );
        };
        const key = `${arg('NewProtocol')}:${arg('NewExternalPort')}`;
        if (action === 'GetExternalIPAddress') {
          return res.end(
            `<s:Envelope><s:Body><u:GetExternalIPAddressResponse><NewExternalIPAddress>${this.externalIp}</NewExternalIPAddress></u:GetExternalIPAddressResponse></s:Body></s:Envelope>`,
          );
        }
        if (action === 'AddPortMapping') {
          const lease = Number(arg('NewLeaseDuration'));
          if (this.permanentOnly && lease !== 0) return fault(725);
          const existing = this.mappings.get(key);
          if (existing && existing.client !== arg('NewInternalClient')) return fault(718);
          this.mappings.set(key, { client: arg('NewInternalClient'), lease });
          return res.end('<ok/>');
        }
        if (action === 'DeletePortMapping') {
          if (!this.mappings.delete(key)) return fault(714);
          return res.end('<ok/>');
        }
        fault(401);
      });
    });
    await new Promise<void>((r) => this.http.listen(0, '127.0.0.1', r));
    const httpPort = (this.http.address() as AddressInfo).port;
    this.ssdp = createSocket('udp4');
    this.ssdp.on('message', (msg, rinfo) => {
      if (!msg.toString().startsWith('M-SEARCH')) return;
      const reply = `HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=120\r\nLOCATION: http://127.0.0.1:${httpPort}/desc.xml\r\nST: upnp:rootdevice\r\n\r\n`;
      this.ssdp.send(reply, rinfo.port, rinfo.address);
    });
    await new Promise<void>((r) => this.ssdp.bind(0, '127.0.0.1', r));
    return { address: '127.0.0.1', port: this.ssdp.address().port };
  }

  async stop() {
    this.ssdp?.close();
    await new Promise((r) => this.http?.close(r));
  }
}

let router: FakeRouter | undefined;
afterEach(async () => {
  await router?.stop();
  router = undefined;
});

describe('UPnP', () => {
  it('finds the router, reads its address and forwards and removes ports', async () => {
    router = new FakeRouter();
    const target = await router.start();
    const gateway = await findGateway({ target, localAddress: '127.0.0.1', timeoutMs: 1500 });
    expect(gateway?.service.serviceType).toBe('urn:schemas-upnp-org:service:WANIPConnection:1');
    expect(gateway?.service.controlUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/ctl\/IPConn$/);
    expect(await gateway!.externalIp()).toBe('203.0.113.9');

    await gateway!.addPortMapping({
      protocol: 'TCP',
      port: 8080,
      internalClient: '192.168.1.20',
      description: 'Voicechat',
      leaseSeconds: 7200,
    });
    await gateway!.addPortMapping({
      protocol: 'UDP',
      port: 7882,
      internalClient: '192.168.1.20',
      description: 'Voicechat',
      leaseSeconds: 7200,
    });
    expect(router.mappings.get('TCP:8080')).toEqual({ client: '192.168.1.20', lease: 7200 });
    expect(router.mappings.has('UDP:7882')).toBe(true);

    await gateway!.deletePortMapping('TCP', 8080);
    expect(router.mappings.has('TCP:8080')).toBe(false);
  });

  it('falls back to a permanent mapping when the router only allows those', async () => {
    router = new FakeRouter();
    router.permanentOnly = true;
    const gateway = await findGateway({ target: await router.start(), localAddress: '127.0.0.1', timeoutMs: 1500 });
    await gateway!.addPortMapping({
      protocol: 'TCP',
      port: 7880,
      internalClient: '192.168.1.20',
      description: 'Voicechat',
      leaseSeconds: 7200,
    });
    expect(router.mappings.get('TCP:7880')?.lease).toBe(0);
  });

  it('replaces a mapping left behind for another address', async () => {
    router = new FakeRouter();
    const gateway = await findGateway({ target: await router.start(), localAddress: '127.0.0.1', timeoutMs: 1500 });
    router.mappings.set('TCP:7881', { client: '192.168.1.99', lease: 0 });
    await gateway!.addPortMapping({
      protocol: 'TCP',
      port: 7881,
      internalClient: '192.168.1.20',
      description: 'Voicechat',
      leaseSeconds: 7200,
    });
    expect(router.mappings.get('TCP:7881')?.client).toBe('192.168.1.20');
  });

  it('finds nothing when no router answers', async () => {
    const silent = createSocket('udp4');
    await new Promise<void>((r) => silent.bind(0, '127.0.0.1', r));
    const found = await discoverLocations({
      target: { address: '127.0.0.1', port: silent.address().port },
      localAddress: '127.0.0.1',
      timeoutMs: 300,
    });
    silent.close();
    expect(found).toEqual([]);
  });

  it('reads control URLs relative to URLBase and prefers WANIPConnection', () => {
    const xml = `<root><URLBase>http://192.168.1.1:5000/</URLBase>
      <service><serviceType>urn:schemas-upnp-org:service:WANPPPConnection:1</serviceType><controlURL>ppp</controlURL></service>
      <service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:2</serviceType><controlURL>/ip</controlURL></service></root>`;
    expect(parseDescription(xml, 'http://192.168.1.1:1900/desc.xml')).toEqual([
      { serviceType: 'urn:schemas-upnp-org:service:WANIPConnection:2', controlUrl: 'http://192.168.1.1:5000/ip' },
      { serviceType: 'urn:schemas-upnp-org:service:WANPPPConnection:1', controlUrl: 'http://192.168.1.1:5000/ppp' },
    ]);
    expect(parseDescription(description(), 'http://10.0.0.1:80/d.xml').map((s) => s.controlUrl)).toEqual([
      'http://10.0.0.1/ctl/IPConn',
    ]);
  });
});
