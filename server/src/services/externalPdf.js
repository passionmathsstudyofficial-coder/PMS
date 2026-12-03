import { lookup } from 'node:dns/promises';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { isIP } from 'node:net';
import { isPublicIpAddress, parseExternalPdfUrl } from '../utils/externalPdf.js';

const MAX_PDF_BYTES = 30 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const PDF_MAGIC = Buffer.from('%PDF-');

async function resolvePublicAddresses(url) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new Error('PDF host is not publicly routable');
  }
  return addresses;
}

function requestUpstream(url, addresses) {
  return new Promise((resolve, reject) => {
    const get = url.protocol === 'https:' ? httpsGet : httpGet;
    const request = get(url, {
      headers: { accept: 'application/pdf, application/octet-stream;q=0.9, */*;q=0.1' },
      signal: AbortSignal.timeout(30_000),
      lookup: (_hostname, options, callback) => {
        if (options?.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
    }, resolve);
    request.on('error', reject);
  });
}

export async function downloadExternalPdf(value) {
  let url = parseExternalPdfUrl(value);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const addresses = await resolvePublicAddresses(url);
    const response = await requestUpstream(url, addresses);
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      const location = response.headers.location;
      response.resume();
      if (!location || redirects === MAX_REDIRECTS) throw new Error('Too many PDF redirects');
      url = parseExternalPdfUrl(new URL(location, url).href);
      continue;
    }
    if (response.statusCode !== 200) {
      response.resume();
      throw new Error(`PDF host returned HTTP ${response.statusCode}`);
    }
    const contentLength = Number(response.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > MAX_PDF_BYTES) {
      response.destroy();
      throw new Error('PDF exceeds the download size limit');
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > MAX_PDF_BYTES) {
        response.destroy();
        throw new Error('PDF exceeds the download size limit');
      }
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks, size);
    if (!buffer.subarray(0, 1024).includes(PDF_MAGIC)) throw new Error('The requested file is not a PDF');
    return buffer;
  }
  throw new Error('Too many PDF redirects');
}
