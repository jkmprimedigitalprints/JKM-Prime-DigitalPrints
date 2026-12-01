import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getEmailProviderInfo,
  handleSendReceiptEmailRequest,
  handleSendVerificationRequest,
  handleVerifyCodeRequest,
  verifyEmailTransport,
  type ApiRequest,
  type ApiResponse,
} from './api/_lib/emailService.js';
import { getManilaClockSnapshot } from './api/_lib/reconciliationClock.js';
import { handleDownloadProxyRequest } from './api/_lib/downloadProxy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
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

  app.get('/api/email/status', async (req, res) => {
    const info = getEmailProviderInfo();
    if (req.query?.verify === '1') {
      const connectionCheck = await verifyEmailTransport();
      res.json({
        ok: true,
        ...info,
        connectionCheck,
      });
      return;
    }
    res.json({
      ok: true,
      ...info,
    });
  });

  app.post('/api/customer/send-verification', async (req, res) => {
    await handleSendVerificationRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.post('/api/customer/verify-code', (req, res) => {
    handleVerifyCodeRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.post('/api/notifications/send-receipt-email', async (req, res) => {
    await handleSendReceiptEmailRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.get('/api/download-proxy', async (req, res) => {
    await handleDownloadProxyRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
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
