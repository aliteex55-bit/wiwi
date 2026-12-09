import { describe, expect, it } from 'vitest';
import { livekitConfig } from '../src/main/host/livekitConfig';
import { isPublicIPv4, isSharedIPv4, pickLanAddress } from '../src/main/host/network';

const v4 = (address: string, internal = false) => ({
  address,
  family: 'IPv4' as const,
  internal,
  netmask: '255.255.255.0',
  mac: '00:00:00:00:00:00',
  cidr: `${address}/24`,
});

describe('pickLanAddress', () => {
  it('prefers the real home network adapter over virtual ones', () => {
    expect(
      pickLanAddress({
        lo: [v4('127.0.0.1', true)],
        'vEthernet (WSL)': [v4('172.20.16.1')],
        docker0: [v4('172.17.0.1')],
        'Wi-Fi': [v4('192.168.1.20')],
      }),
    ).toBe('192.168.1.20');
    expect(pickLanAddress({ Ethernet: [v4('10.0.0.5')], 'VirtualBox Host-Only Network': [v4('192.168.56.1')] })).toBe(
      '10.0.0.5',
    );
  });

  it('returns null without any network', () => {
    expect(pickLanAddress({ lo: [v4('127.0.0.1', true)] })).toBeNull();
  });
});

describe('IP address kinds', () => {
  it('tells public, private and shared addresses apart', () => {
    expect(isPublicIPv4('203.0.113.5')).toBe(true);
    expect(isPublicIPv4('8.8.8.8')).toBe(true);
    for (const ip of [
      '192.168.1.1',
      '10.1.2.3',
      '172.16.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.1.1',
      '0.0.0.0',
      '999.1.1.1',
      'abc',
    ]) {
      expect(isPublicIPv4(ip)).toBe(false);
    }
    expect(isSharedIPv4('100.100.1.1')).toBe(true);
    expect(isSharedIPv4('100.128.0.1')).toBe(false);
  });
});

describe('livekitConfig', () => {
  it('advertises the chosen address plus local ones, with the webhook and keys', () => {
    const yaml = livekitConfig({
      apiKey: 'APIabc',
      apiSecret: 's'.repeat(64),
      ports: { signal: 7880, tcp: 7881, udp: 7882 },
      advertisedIp: '203.0.113.5',
      webhookUrl: 'http://127.0.0.1:8080/api/livekit/webhook',
    });
    expect(yaml).toContain('port: 7880');
    expect(yaml).toContain('  udp_port: 7882');
    expect(yaml).toContain('  node_ip: "203.0.113.5"');
    expect(yaml).toContain('  advertise_internal_ip: true');
    expect(yaml).toContain('  enable_loopback_candidate: true');
    expect(yaml).toContain(`  "APIabc": "${'s'.repeat(64)}"`);
    expect(yaml).toContain('    - "http://127.0.0.1:8080/api/livekit/webhook"');
  });
});
