import { describe, expect, it } from 'vitest';
import { needsInsecureOriginException, parseServerInput, sameOrigin } from '../src/main/address';

describe('parseServerInput', () => {
  it('reads an invite link', () => {
    expect(parseServerInput('http://203.0.113.5:8080/invite/Ab-c_9')).toEqual({
      origin: 'http://203.0.113.5:8080',
      path: '/invite/Ab-c_9',
    });
    expect(parseServerInput('  https://chat.example.com/invite/xyz/  ')).toEqual({
      origin: 'https://chat.example.com',
      path: '/invite/xyz',
    });
  });

  it('adds http:// and the default port to a bare address', () => {
    expect(parseServerInput('203.0.113.5')).toEqual({ origin: 'http://203.0.113.5:8080', path: '/' });
    expect(parseServerInput('192.168.1.20:9000')).toEqual({ origin: 'http://192.168.1.20:9000', path: '/' });
    expect(parseServerInput('203.0.113.5/invite/abc')).toEqual({
      origin: 'http://203.0.113.5:8080',
      path: '/invite/abc',
    });
  });

  it('keeps an explicit scheme without adding a port', () => {
    expect(parseServerInput('https://chat.example.com')).toEqual({ origin: 'https://chat.example.com', path: '/' });
  });

  it('ignores other paths and rejects junk', () => {
    expect(parseServerInput('http://203.0.113.5:8080/rooms/3')?.path).toBe('/');
    for (const bad of ['', 'hello world', 'ftp://x.com', 'javascript:alert(1)', 'http://user:pw@x.com', 'http://']) {
      expect(parseServerInput(bad)).toBeNull();
    }
  });
});

describe('needsInsecureOriginException', () => {
  it('is needed for plain http on another machine only', () => {
    expect(needsInsecureOriginException('http://203.0.113.5:8080')).toBe(true);
    expect(needsInsecureOriginException('http://192.168.1.20:8080')).toBe(true);
    expect(needsInsecureOriginException('http://localhost:8080')).toBe(false);
    expect(needsInsecureOriginException('http://127.0.0.1:8080')).toBe(false);
    expect(needsInsecureOriginException('https://chat.example.com')).toBe(false);
  });
});

describe('sameOrigin', () => {
  it('compares scheme, host and port', () => {
    expect(sameOrigin('http://a.com:8080/x', 'http://a.com:8080')).toBe(true);
    expect(sameOrigin('http://a.com:8081/x', 'http://a.com:8080')).toBe(false);
    expect(sameOrigin('https://a.com:8080/x', 'http://a.com:8080')).toBe(false);
    expect(sameOrigin('not a url', 'http://a.com')).toBe(false);
  });
});
