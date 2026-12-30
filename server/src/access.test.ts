import { describe, expect, test } from 'bun:test';
import { isAllowedOrigin, isAllowedPeer, isAllowedRequest, isLanEnabled, isMisconfiguredClient, lanClientUrls, listLanAddresses } from './access';

const LAN = { clientUrl: 'http://localhost:4445', lan: [{ address: '192.168.1.42', cidr: '192.168.1.42/24' }] };
const LOCAL = { ...LAN, lan: [] };

function request(url: string, origin?: string): Request {
  return new Request(url, { headers: origin === undefined ? {} : { origin } });
}

describe('access rules', () => {
  test('lists only reachable IPv4 addresses', () => {
    const entry = (address: string, family: 'IPv4' | 'IPv6', internal = false) =>
      ({ address, family, internal, netmask: '', mac: '', cidr: `${address}/24`, scopeid: 0 }) as never;
    expect(listLanAddresses({
      lo0: [entry('127.0.0.1', 'IPv4', true)],
      en0: [entry('192.168.1.42', 'IPv4'), entry('fe80::1', 'IPv6')],
      en1: [entry('169.254.3.4', 'IPv4')],
      utun4: [entry('10.8.0.10', 'IPv4')],
      docker0: [entry('172.17.0.1', 'IPv4')],
      tailscale0: [entry('100.80.1.2', 'IPv4')],
    })).toEqual([{ address: '192.168.1.42', cidr: '192.168.1.42/24' }]);
  });

  test('LAN access is off unless turned on', () => {
    for (const on of ['1', 'true', 'YES', ' on ']) expect(isLanEnabled(on)).toBe(true);
    for (const off of [undefined, '', '0', 'false', 'maybe']) expect(isLanEnabled(off)).toBe(false);
  });

  test('the network URLs keep the port of the client', () => {
    expect(lanClientUrls({ clientUrl: 'http://localhost:5000', lan: [{ address: '10.0.0.7', cidr: '10.0.0.7/8' }] })).toEqual(['http://10.0.0.7:5000']);
  });

  test('accepts the village on this machine and on the network', () => {
    for (const origin of ['http://localhost:4445', 'http://127.0.0.1:4445', 'http://[::1]:4445', 'http://192.168.1.42:4445']) {
      expect(isAllowedOrigin(origin, LAN), origin).toBe(true);
    }
  });

  test('rejects any other page', () => {
    for (const origin of [
      'https://evil.example', 'http://evil.example:4445', 'http://localhost:3000', 'https://localhost:4445',
      'http://192.168.1.43:4445', 'http://localhost.evil.example:4445', 'null', '',
    ]) {
      expect(isAllowedOrigin(origin, LAN), origin).toBe(false);
    }
  });

  test('with LAN off the network address is rejected', () => {
    expect(isAllowedOrigin('http://192.168.1.42:4445', LOCAL)).toBe(false);
    expect(isAllowedRequest(request('http://192.168.1.42:4444/ws'), '192.168.1.50', LOCAL)).toBe(false);
  });

  test('a request without Origin passes only on a known host', () => {
    expect(isAllowedRequest(request('http://localhost:4444/api/health'), '::1', LAN)).toBe(true);
    expect(isAllowedRequest(request('http://192.168.1.42:4444/api/health'), '192.168.1.50', LAN)).toBe(true);
    expect(isAllowedRequest(request('http://evil.example:4444/api/agents'), '127.0.0.1', LAN)).toBe(false);
  });

  test('only this machine and devices on the same network may connect', () => {
    for (const peer of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '192.168.1.50', '::ffff:192.168.1.50']) {
      expect(isAllowedPeer(peer, LAN), peer).toBe(true);
    }
    for (const peer of ['10.8.0.3', '::ffff:10.8.0.3', '192.168.2.50', 'fe80::1', '']) expect(isAllowedPeer(peer, LAN), peer).toBe(false);
    expect(isAllowedPeer('192.168.1.50', LOCAL)).toBe(false);
    // Naming localhost as host does not help a VPN peer.
    expect(isAllowedRequest(request('http://localhost:4444/api/agents'), '10.8.0.3', LAN)).toBe(false);
  });

  test('tells a client on the wrong port from a foreign site', () => {
    expect(isMisconfiguredClient('http://localhost:4446', LAN)).toBe(true);
    expect(isMisconfiguredClient('http://localhost:4445', LAN)).toBe(false);
    expect(isMisconfiguredClient('https://evil.example', LAN)).toBe(false);
  });
});
