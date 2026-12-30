import { BlockList } from 'node:net';
import { networkInterfaces } from 'node:os';

type Interfaces = ReturnType<typeof networkInterfaces>;

/** An IPv4 address of this machine on the local network, and the range of the devices that share it. */
export interface LanAddress { address: string; cidr: string }

/** VPNs, containers and virtual machines: not the network the phone is on. */
const VIRTUAL_INTERFACE = /^(utun|tun|tap|ppp|wg|ipsec|tailscale|zt|docker|br-|bridge|veth|virbr|vmnet|vboxnet)/i;

export function listLanAddresses(interfaces: Interfaces = networkInterfaces()): LanAddress[] {
  return Object.entries(interfaces)
    .flatMap(([name, entries]) => (VIRTUAL_INTERFACE.test(name) ? [] : entries ?? []))
    .filter((e) => e.family === 'IPv4' && !e.internal && !e.address.startsWith('169.254.'))
    .map((e) => ({ address: e.address, cidr: e.cidr ?? `${e.address}/32` }));
}

/** Off unless turned on explicitly. */
export function isLanEnabled(value: string | undefined): boolean {
  return /^(1|true|yes|on)$/i.test(value?.trim() ?? '');
}

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

export interface AccessRules {
  clientUrl: string;
  /** Empty when LAN access is off. */
  lan: readonly LanAddress[];
}

function isOwnHost(hostname: string, { lan }: AccessRules): boolean {
  return LOOPBACK.includes(hostname) || lan.some((l) => l.address === hostname);
}

export function lanClientUrls({ clientUrl, lan }: AccessRules): string[] {
  return lan.map(({ address }) => {
    const url = new URL(clientUrl);
    url.hostname = address;
    return url.origin;
  });
}

/** Only the village's own pages: the configured client, or the same port on this machine or its LAN addresses. */
export function isAllowedOrigin(origin: string, rules: AccessRules): boolean {
  const client = new URL(rules.clientUrl);
  if (origin === client.origin) return true;
  const url = URL.parse(origin);
  if (url === null || url.protocol !== client.protocol || url.port !== client.port) return false;
  return isOwnHost(url.hostname, rules);
}

/** This machine or a device on the same network; anything else, such as a VPN peer, is refused. */
export function isAllowedPeer(peer: string, { lan }: Pick<AccessRules, 'lan'>): boolean {
  const address = peer.replace(/^::ffff:/i, '');
  if (address === '::1' || address.startsWith('127.')) return true;
  if (address.includes(':')) return false;
  const network = new BlockList();
  for (const { cidr } of lan) {
    const [base, prefix] = cidr.split('/');
    network.addSubnet(base!, Number(prefix), 'ipv4');
  }
  return network.check(address, 'ipv4');
}

/**
 * Browsers always send Origin on a WebSocket, so a missing one is a local tool such as curl.
 * The Host check stops a foreign site whose name was pointed at this machine.
 */
export function isAllowedRequest(req: Request, peer: string, rules: AccessRules): boolean {
  const { hostname } = new URL(req.url);
  const knownHost = isOwnHost(hostname, rules) || hostname === new URL(rules.clientUrl).hostname;
  const origin = req.headers.get('origin');
  return knownHost && isAllowedPeer(peer, rules) && (origin === null || isAllowedOrigin(origin, rules));
}

/** The village served on another port: CLIENT_PORT was changed without CLIENT_URL. */
export function isMisconfiguredClient(origin: string, rules: AccessRules): boolean {
  const url = URL.parse(origin);
  return url !== null && isOwnHost(url.hostname, rules) && !isAllowedOrigin(origin, rules);
}
