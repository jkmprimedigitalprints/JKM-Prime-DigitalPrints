import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import type { ApiRequest, ApiResponse } from './emailService.js';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
  'application/octet-stream': '',
};

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(normalized.slice(7));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80:')) return true;
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid download URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS URLs are supported');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Blocked destination host');
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Blocked private IP address');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) {
    throw new Error('Unable to resolve remote host');
  }
  for (const entry of resolved) {
    if (isPrivateOrBlockedIp(entry.address)) {
      throw new Error('Blocked private resolved address');
    }
  }
  return parsed;
}

function sanitizeDownloadFilename(rawName: string | undefined, contentType: string, sourceUrl: URL): string {
  const mimeBase = contentType.split(';')[0].trim().toLowerCase();
  const mimeExt = MIME_TO_EXT[mimeBase] || '';
  const urlExt = path.extname(sourceUrl.pathname || '').toLowerCase();

  const rawBase = (rawName || path.basename(sourceUrl.pathname) || 'jkm-print-asset')
    .replace(/[\r\n"/\\:*?<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const currentExt = path.extname(rawBase).toLowerCase();
  const stem = currentExt ? rawBase.slice(0, -currentExt.length) : rawBase;
  const safeStem = stem.slice(0, 80) || 'jkm-print-asset';

  const resolvedExt = mimeExt || currentExt || urlExt || '.bin';
  return `${safeStem}${resolvedExt}`;
}

export async function handleDownloadProxyRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const rawQueryUrl = req.query?.url;
  const rawQueryFilename = req.query?.filename;
  const rawUrl = typeof rawQueryUrl === 'string' ? rawQueryUrl : '';
  const requestedName = typeof rawQueryFilename === 'string' ? rawQueryFilename : undefined;

  if (!rawUrl) {
    res.status(400).json({ error: 'Missing url parameter' });
    return;
  }

  try {
    let currentUrl = await assertSafeExternalUrl(rawUrl);
    let upstream: globalThis.Response | null = null;

    for (let hops = 0; hops < 4; hops++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            Accept: 'image/*,application/pdf,application/octet-stream,*/*',
          },
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) {
            throw new Error('Redirect without location');
          }
          const nextUrl = new URL(location, currentUrl);
          currentUrl = await assertSafeExternalUrl(nextUrl.toString());
          continue;
        }

        upstream = response;
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!upstream || !upstream.ok) {
      res.status(upstream?.status || 502).json({
        error: `Unable to fetch source file (status ${upstream?.status || 502})`,
      });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    if (contentType.toLowerCase().includes('text/html')) {
      res.status(422).json({ error: 'Remote URL returned HTML instead of a downloadable asset' });
      return;
    }

    const contentLength = Number(upstream.headers.get('content-length') || '0');
    if (contentLength > 50 * 1024 * 1024) {
      res.status(413).json({ error: 'File exceeds 50MB download limit' });
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (buffer.byteLength > 50 * 1024 * 1024) {
      res.status(413).json({ error: 'File exceeds 50MB download limit' });
      return;
    }

    const safeFilename = sanitizeDownloadFilename(requestedName, contentType, currentUrl);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(buffer.byteLength));
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Download proxy failed';
    res.status(400).json({ error: message });
  }
}
