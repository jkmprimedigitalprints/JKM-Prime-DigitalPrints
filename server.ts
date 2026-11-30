import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

function getManilaClockSnapshot(now: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const pick = (type: string, fallback: string) =>
    parts.find((p) => p.type === type)?.value || fallback;

  const year = Number(pick('year', '2026'));
  const month = Number(pick('month', '01'));
  const day = Number(pick('day', '01'));
  const rawHour = Number(pick('hour', '00'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick('minute', '00'));
  const second = Number(pick('second', '00'));

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonthDate = new Date(Date.UTC(year, month - 2, 1));
  const prevYear = prevMonthDate.getUTCFullYear();
  const prevMonth = prevMonthDate.getUTCMonth() + 1;
  const lastCompletedPeriodKey = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
  const lastCompletedClosingDate = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(
    new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate()
  ).padStart(2, '0')}`;

  return {
    timezone: 'Asia/Manila',
    year,
    month,
    day,
    hour,
    minute,
    second,
    daysInMonth,
    isLastDayOfMonth: day === daysInMonth,
    isMonthEndWindow: day === daysInMonth && hour === 23 && minute >= 50,
    currentDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    currentPeriodKey: `${year}-${String(month).padStart(2, '0')}`,
    currentMonthClosingDate: `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`,
    lastCompletedPeriodKey,
    lastCompletedClosingDate,
    checkedAtIso: now.toISOString(),
  };
}

async function createServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  let lastReconciliationCheck = getManilaClockSnapshot();

  // Hourly Asia/Manila month-end reconciliation boundary monitor
  const reconciliationTimer = setInterval(() => {
    lastReconciliationCheck = getManilaClockSnapshot();
    if (lastReconciliationCheck.day === 1 || lastReconciliationCheck.isMonthEndWindow) {
      console.log(
        `[Reconciliation Scheduler] Asia/Manila check at ${lastReconciliationCheck.currentDate} ` +
          `${String(lastReconciliationCheck.hour).padStart(2, '0')}:${String(lastReconciliationCheck.minute).padStart(2, '0')} | ` +
          `lastCompleted=${lastReconciliationCheck.lastCompletedPeriodKey}`
      );
    }
  }, 60 * 60 * 1000);
  reconciliationTimer.unref();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/reconciliation/status', (_req, res) => {
    const snapshot = getManilaClockSnapshot();
    res.json({
      ok: true,
      schedule: 'Monthly on last day of month at 23:55 Asia/Manila (plus catch-up on completed periods)',
      nonDestructive: true,
      ...snapshot,
      lastBackgroundCheckAt: lastReconciliationCheck.checkedAtIso,
    });
  });

  app.post('/api/reconciliation/check', (_req, res) => {
    lastReconciliationCheck = getManilaClockSnapshot();
    res.json({
      ok: true,
      triggeredAt: lastReconciliationCheck.checkedAtIso,
      ...lastReconciliationCheck,
    });
  });

  app.get('/api/download-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const requestedName = typeof req.query.filename === 'string' ? req.query.filename : undefined;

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
      res.send(buffer);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Download proxy failed';
      res.status(400).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JKM Prime Digital Prints server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
