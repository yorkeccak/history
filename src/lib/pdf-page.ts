import { lookup } from 'node:dns';
import { get } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import type { Page } from 'puppeteer';

const IMAGE_TIMEOUT_MS = 10_000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 5;
// Some image hosts refuse requests that do not name the app making them
const USER_AGENT = 'History/1.0 (https://history.valyu.ai)';

const reservedV4 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  reservedV4.addSubnet(network, prefix, 'ipv4');
}

// Public IPv6 is 2000::/3, minus the ranges that tunnel to IPv4 or are reserved
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const reservedV6 = new BlockList();
reservedV6.addSubnet('2001::', 23, 'ipv6');
reservedV6.addSubnet('2001:db8::', 32, 'ipv6');
reservedV6.addSubnet('2002::', 16, 'ipv6');
reservedV6.addSubnet('3fff::', 20, 'ipv6');

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !reservedV4.check(address, 'ipv4');
    case 6:
      return globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6');
    default:
      return false;
  }
}

// Checked while connecting, so the address checked is the address used
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    if (!addresses.length || !addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(new Error('Address not allowed'), '', 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

interface FetchedImage {
  contentType: string;
  body: Buffer;
}

export async function fetchPublicImage(
  source: string,
  redirects = MAX_REDIRECTS
): Promise<FetchedImage> {
  const url = new URL(source);
  if (url.protocol !== 'https:') throw new Error('Only https images are allowed');

  // The lookup is skipped when the host is already an IP address
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) throw new Error('Address not allowed');

  const result = await new Promise<FetchedImage | { location: string }>((resolve, reject) => {
    const request = get(
      url,
      {
        lookup: publicLookup,
        agent: false,
        signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
        headers: { accept: 'image/*', 'user-agent': USER_AGENT },
      },
      (response) => {
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          response.destroy();
          return resolve({ location: headers.location });
        }

        const contentType = headers['content-type'] ?? '';
        if (statusCode !== 200 || !contentType.startsWith('image/')) {
          response.destroy();
          return reject(new Error('Not an image'));
        }

        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_IMAGE_BYTES) return response.destroy(new Error('Image too large'));
          chunks.push(chunk);
        });
        response.on('end', () => resolve({ contentType, body: Buffer.concat(chunks) }));
        response.on('error', reject);
      }
    );
    request.on('error', reject);
  });

  if ('body' in result) return result;
  if (redirects === 0) throw new Error('Too many redirects');
  return fetchPublicImage(new URL(result.location, url).href, redirects - 1);
}

/** Loads report HTML with scripts off and only public https images fetched. */
export async function setReportContent(page: Page, html: string): Promise<void> {
  await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', async (request) => {
    try {
      if (request.url().startsWith('data:')) return await request.continue();
      if (request.resourceType() !== 'image') return await request.abort();

      const image = await fetchPublicImage(request.url());
      await request.respond({ status: 200, ...image });
    } catch {
      await request.abort().catch(() => {});
    }
  });
  await page.setContent(html, { waitUntil: 'networkidle0' });
}
