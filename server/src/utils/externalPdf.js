import { isIP } from 'node:net';

const IPV4_RESTRICTED_RANGES = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

function ipv4Number(address) {
  return address.split('.').reduce((result, octet) => (result * 256) + Number(octet), 0);
}

function inIpv4Range(address, network, prefix) {
  const shift = 32 - prefix;
  return Math.floor(ipv4Number(address) / (2 ** shift)) === Math.floor(ipv4Number(network) / (2 ** shift));
}

export function isPublicIpAddress(address) {
  const family = isIP(address);
  if (family === 4) return !IPV4_RESTRICTED_RANGES.some(([network, prefix]) => inIpv4Range(address, network, prefix));
  if (family !== 6) return false;
  const normalized = address.toLowerCase();
  return !(
    normalized === '::' ||
    normalized === '::1' ||
    normalized.startsWith('::') ||
    /^f[cd]/.test(normalized) ||
    /^fe[89ab]/.test(normalized) ||
    normalized.startsWith('ff') ||
    normalized.startsWith('2001:db8:')
  );
}

export function parseExternalPdfUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid PDF URL');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const family = isIP(hostname);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !hostname ||
    url.username ||
    url.password ||
    (family && !isPublicIpAddress(hostname)) ||
    (url.protocol === 'https:' && url.port && url.port !== '443') ||
    (url.protocol === 'http:' && url.port && url.port !== '80') ||
    ['localhost', 'local', 'internal', 'lan'].some(suffix => hostname === suffix || hostname.endsWith(`.${suffix}`))
  ) {
    throw new Error('Invalid PDF URL');
  }
  return url;
}
