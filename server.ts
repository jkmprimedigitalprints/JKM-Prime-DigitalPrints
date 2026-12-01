import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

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

const EMAIL_OTP_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

interface PendingOtpEntry {
  otpHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

const pendingEmailOtps = new Map<string, PendingOtpEntry>();

function isValidEmailAddress(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 180 || /[\r\n]/.test(trimmed)) return false;
  return EMAIL_REGEX.test(trimmed);
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashOtpCode(email: string, code: string): string {
  return crypto
    .createHmac('sha256', EMAIL_OTP_SECRET)
    .update(`${email.toLowerCase().trim()}:${code}`)
    .digest('hex');
}

function getEmailProviderInfo(): { configured: boolean; provider: 'resend' | 'smtp' | 'preview' } {
  if (process.env.RESEND_API_KEY?.trim()) {
    return { configured: true, provider: 'resend' };
  }
  if (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    return { configured: true, provider: 'smtp' };
  }
  return { configured: false, provider: 'preview' };
}

async function dispatchEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ deliveryMode: 'email' | 'preview'; provider: 'resend' | 'smtp' | 'preview' }> {
  const { configured, provider } = getEmailProviderInfo();
  const cleanSubject = subject.replace(/[\r\n]+/g, ' ').trim();
  const fromAddress =
    process.env.SMTP_FROM?.trim() ||
    (process.env.SMTP_USER?.trim()
      ? `JKM Prime Digital Prints <${process.env.SMTP_USER.trim()}>`
      : 'JKM Prime Digital Prints <onboarding@resend.dev>');

  if (!configured) {
    return { deliveryMode: 'preview', provider: 'preview' };
  }

  if (provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [to],
        subject: cleanSubject,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Resend delivery error (${res.status}): ${errText.slice(0, 140)}`);
    }
    return { deliveryMode: 'email', provider: 'resend' };
  }

  const smtpPort = Number(process.env.SMTP_PORT) || 587;
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });

  await transporter.sendMail({
    from: fromAddress,
    to,
    subject: cleanSubject,
    text,
    html,
  });

  return { deliveryMode: 'email', provider: 'smtp' };
}

function buildVerificationEmailHtml(name: string, code: string): string {
  const safeName = escapeHtml(name || 'Valued Customer');
  const safeCode = escapeHtml(code);
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; background:#F6F8FB; padding:24px; color:#0F172A;">
      <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; overflow:hidden;">
        <div style="height:4px; background:linear-gradient(90deg,#38D4FC,#7E13F7,#F41F71,#FB6A11,#FCC302);"></div>
        <div style="padding:24px;">
          <h2 style="margin:0 0 8px; font-size:18px; color:#0F172A;">JKM Prime Digital Prints</h2>
          <p style="margin:0 0 16px; font-size:13px; color:#475569;">Customer Portal Email Verification</p>
          <p style="margin:0 0 16px; font-size:14px; line-height:1.5;">Hi <strong>${safeName}</strong>,<br/>Use the verification code below to verify your email address and receive official order receipts and transaction updates:</p>
          <div style="background:#F8FAFC; border:1px solid #CBD5E1; border-radius:12px; padding:16px; text-align:center; margin:16px 0;">
            <span style="font-family:monospace; font-size:28px; font-weight:800; letter-spacing:8px; color:#0F172A;">${safeCode}</span>
          </div>
          <p style="margin:0; font-size:12px; color:#64748B;">This code expires in 10 minutes. If you did not request this, you can safely ignore this email.</p>
        </div>
      </div>
    </div>
  `;
}

function formatPhpCurrency(value: unknown): string {
  const num = Number(value) || 0;
  return `₱${num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function buildReceiptNotificationEmailHtml(
  customerName: string,
  eventTitle: string,
  eventSummary: string,
  order: {
    id: string;
    date?: string;
    time?: string;
    status?: string;
    paymentType?: string;
    paymentMethod?: string;
    subtotal?: number;
    discount?: number;
    grandTotal?: number;
    amountPaid?: number;
    remainingBalance?: number;
    items?: Array<{ product?: { name?: string }; productName?: string; quantity?: number; subtotal?: number }>;
  }
): string {
  const safeName = escapeHtml(customerName || 'Customer');
  const safeTitle = escapeHtml(eventTitle);
  const safeSummary = escapeHtml(eventSummary);
  const safeOrderId = escapeHtml(order.id);
  const safeReceiptNo = `RCT-${safeOrderId}`;
  const safeStatus = escapeHtml(order.status || 'Pending');
  const safeDate = escapeHtml(`${order.date || ''}${order.time ? ` · ${order.time}` : ''}`);
  const safeMethod = escapeHtml(order.paymentMethod || 'GCash');

  const itemsRows = (Array.isArray(order.items) ? order.items : [])
    .slice(0, 30)
    .map((item) => {
      const itemName = escapeHtml(item?.product?.name || item?.productName || 'Custom Print Item');
      const qty = Number(item?.quantity) || 1;
      const amt = formatPhpCurrency(item?.subtotal);
      return `
        <tr>
          <td style="padding:8px; border-bottom:1px solid #E2E8F0; text-align:center; font-family:monospace;">${qty}</td>
          <td style="padding:8px; border-bottom:1px solid #E2E8F0;">${itemName}</td>
          <td style="padding:8px; border-bottom:1px solid #E2E8F0; text-align:right; font-family:monospace; font-weight:600;">${amt}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div style="font-family: Arial, Helvetica, sans-serif; background:#F6F8FB; padding:24px; color:#0F172A;">
      <div style="max-width:560px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; overflow:hidden;">
        <div style="height:4px; background:linear-gradient(90deg,#38D4FC,#7E13F7,#F41F71,#FB6A11,#FCC302);"></div>
        <div style="padding:24px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px;">
            <div>
              <h2 style="margin:0; font-size:17px; color:#0F172A;">JKM Prime Digital Prints</h2>
              <p style="margin:4px 0 0; font-size:12px; color:#0284C7; font-weight:700;">${safeTitle}</p>
            </div>
            <div style="text-align:right; font-family:monospace; font-size:12px;">
              <strong>${safeReceiptNo}</strong><br/>
              <span style="color:#64748B;">${safeDate}</span>
            </div>
          </div>

          <p style="margin:0 0 14px; font-size:13px; color:#334155; line-height:1.5;">
            Hi <strong>${safeName}</strong>,<br/>${safeSummary}
          </p>

          <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:12px; font-size:12px; margin-bottom:16px;">
            <strong>Order ID:</strong> <span style="font-family:monospace;">${safeOrderId}</span> &nbsp;|&nbsp;
            <strong>Status:</strong> ${safeStatus} &nbsp;|&nbsp;
            <strong>Method:</strong> ${safeMethod}
          </div>

          <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:16px;">
            <thead>
              <tr style="background:#0F172A; color:#FFFFFF; text-align:left;">
                <th style="padding:8px; width:44px; text-align:center;">QTY</th>
                <th style="padding:8px;">DESCRIPTION</th>
                <th style="padding:8px; width:100px; text-align:right;">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows || '<tr><td colspan="3" style="padding:10px; text-align:center; color:#64748B;">Custom print order items</td></tr>'}
            </tbody>
          </table>

          <div style="border-top:2px solid #0F172A; padding-top:10px; font-size:13px;">
            <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
              <span style="color:#64748B;">Subtotal</span>
              <span style="font-family:monospace;">${formatPhpCurrency(order.subtotal)}</span>
            </div>
            ${Number(order.discount) > 0 ? `<div style="display:flex; justify-content:space-between; margin-bottom:4px; color:#0284C7;"><span>Discount</span><span style="font-family:monospace;">-${formatPhpCurrency(order.discount)}</span></div>` : ''}
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-weight:700; font-size:14px;">
              <span>Total Amount</span>
              <span style="font-family:monospace;">${formatPhpCurrency(order.grandTotal)}</span>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:4px; color:#047857;">
              <span>Amount Paid</span>
              <span style="font-family:monospace; font-weight:600;">${formatPhpCurrency(order.amountPaid)}</span>
            </div>
            ${Number(order.remainingBalance) > 0 ? `<div style="display:flex; justify-content:space-between; color:#BE123C; font-weight:700;"><span>Remaining Balance</span><span style="font-family:monospace;">${formatPhpCurrency(order.remainingBalance)}</span></div>` : ''}
          </div>

          <p style="margin:18px 0 0; font-size:11px; color:#64748B; border-top:1px solid #E2E8F0; padding-top:12px;">
            You can view and download your A6 official receipt anytime from your JKM Prime Customer Portal.
          </p>
        </div>
      </div>
    </div>
  `;
}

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

  app.get('/api/email/status', (_req, res) => {
    res.json({
      ok: true,
      ...getEmailProviderInfo(),
    });
  });

  app.post('/api/customer/send-verification', async (req, res) => {
    try {
      const rawEmail = req.body?.email;
      const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : 'Customer';

      if (!isValidEmailAddress(rawEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const normalizedEmail = rawEmail.trim().toLowerCase();
      const existing = pendingEmailOtps.get(normalizedEmail);
      const now = Date.now();
      if (existing && now - existing.lastSentAt < 15000) {
        const waitSec = Math.ceil((15000 - (now - existing.lastSentAt)) / 1000);
        res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      pendingEmailOtps.set(normalizedEmail, {
        otpHash: hashOtpCode(normalizedEmail, code),
        expiresAt: now + 10 * 60 * 1000,
        attempts: 0,
        lastSentAt: now,
      });

      const result = await dispatchEmail({
        to: normalizedEmail,
        subject: 'JKM Prime Digital Prints - Email Verification Code',
        html: buildVerificationEmailHtml(rawName, code),
        text: `Hi ${rawName}, your JKM Prime Digital Prints verification code is ${code}. It expires in 10 minutes.`,
      });

      res.json({
        ok: true,
        deliveryMode: result.deliveryMode,
        provider: result.provider,
        expiresInMinutes: 10,
        ...(result.deliveryMode === 'preview' ? { previewCode: code } : {}),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to send verification email.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/customer/verify-code', (req, res) => {
    const rawEmail = req.body?.email;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Invalid email address.' });
      return;
    }
    if (!/^\d{6}$/.test(rawCode)) {
      res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
      return;
    }

    const normalizedEmail = rawEmail.trim().toLowerCase();
    const entry = pendingEmailOtps.get(normalizedEmail);
    if (!entry) {
      res.status(400).json({ error: 'No active verification code found. Please request a new code.' });
      return;
    }

    if (Date.now() > entry.expiresAt) {
      pendingEmailOtps.delete(normalizedEmail);
      res.status(400).json({ error: 'Verification code expired. Please request a new one.' });
      return;
    }

    if (entry.attempts >= 5) {
      pendingEmailOtps.delete(normalizedEmail);
      res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
      return;
    }

    const incomingHash = hashOtpCode(normalizedEmail, rawCode);
    const a = Buffer.from(entry.otpHash, 'hex');
    const b = Buffer.from(incomingHash, 'hex');
    const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!isMatch) {
      entry.attempts += 1;
      res.status(400).json({ error: 'Incorrect verification code. Please try again.' });
      return;
    }

    pendingEmailOtps.delete(normalizedEmail);
    res.json({
      ok: true,
      verified: true,
      verifiedEmail: normalizedEmail,
      verifiedAt: new Date().toISOString(),
    });
  });

  app.post('/api/notifications/send-receipt-email', async (req, res) => {
    try {
      const toEmail = req.body?.toEmail;
      const customerName =
        typeof req.body?.customerName === 'string' ? req.body.customerName.trim().slice(0, 100) : 'Customer';
      const eventType = typeof req.body?.eventType === 'string' ? req.body.eventType : 'order_created';
      const order = req.body?.order;

      if (!isValidEmailAddress(toEmail)) {
        res.status(400).json({ error: 'A valid registered recipient email address is required.' });
        return;
      }

      if (!order || typeof order.id !== 'string' || !order.id.trim()) {
        res.status(400).json({ error: 'Order details with an Order ID are required.' });
        return;
      }

      const safeOrderId = order.id.trim().slice(0, 60);
      const statusText = typeof order.status === 'string' ? order.status.trim() : 'Pending';
      let eventTitle = `Official Receipt • RCT-${safeOrderId}`;
      let eventSummary = `Thank you for your transaction with JKM Prime Digital Prints. Below is your official order receipt summary.`;

      if (eventType === 'status_updated') {
        eventTitle = `Order Status Update (${statusText}) • ${safeOrderId}`;
        eventSummary = `Your order ${safeOrderId} status has been updated to "${statusText}". Below is your latest transaction receipt summary.`;
      } else if (eventType === 'payment_updated') {
        eventTitle = `Payment Confirmation & Receipt • RCT-${safeOrderId}`;
        eventSummary = `Your payment record for order ${safeOrderId} has been updated. Remaining balance: ${formatPhpCurrency(order.remainingBalance)}.`;
      }

      const subject = `${eventTitle} - JKM Prime Digital Prints`;
      const html = buildReceiptNotificationEmailHtml(customerName, eventTitle, eventSummary, order);
      const text = [
        `JKM Prime Digital Prints - ${eventTitle}`,
        `Customer: ${customerName}`,
        `Order ID: ${safeOrderId} | Receipt: RCT-${safeOrderId}`,
        `Status: ${statusText}`,
        `Total: ${formatPhpCurrency(order.grandTotal)} | Paid: ${formatPhpCurrency(order.amountPaid)} | Balance: ${formatPhpCurrency(order.remainingBalance)}`,
      ].join('\n');

      const result = await dispatchEmail({
        to: toEmail.trim().toLowerCase(),
        subject,
        html,
        text,
      });

      res.json({
        ok: true,
        deliveryMode: result.deliveryMode,
        provider: result.provider,
        recipient: toEmail.trim().toLowerCase(),
        subject,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to send receipt notification email.';
      res.status(500).json({ error: message });
    }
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
