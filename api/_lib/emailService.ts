import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 15 * 1000;
const MAX_VERIFY_ATTEMPTS = 5;

const FALLBACK_DEV_SECRET = crypto.randomBytes(32).toString('hex');

interface PendingOtpEntry {
  jti: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

interface SignedChallengePayload {
  jti: string;
  email: string;
  otpHash: string;
  exp: number;
}

export interface ApiRequest {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(data: unknown): void;
  send(body: unknown): void;
  setHeader(name: string, value: string | string[]): void;
  end?(chunk?: unknown): void;
}

const pendingEmailOtps = new Map<string, PendingOtpEntry>();
const consumedChallengeIds = new Map<string, number>();

function cleanupExpiredState(now: number): void {
  for (const [email, entry] of pendingEmailOtps.entries()) {
    if (now > entry.expiresAt) {
      pendingEmailOtps.delete(email);
    }
  }
  for (const [jti, exp] of consumedChallengeIds.entries()) {
    if (now > exp) {
      consumedChallengeIds.delete(jti);
    }
  }
}

function readEnvVar(name: string): string {
  const raw = process.env[name];
  if (!raw) return '';
  return raw.trim().replace(/^['"]|['"]$/g, '').trim();
}

function getOtpSigningKey(): string {
  const dedicated = readEnvVar('OTP_SECRET') || readEnvVar('SESSION_SECRET');
  if (dedicated) {
    return dedicated;
  }
  const providerSecret = readEnvVar('RESEND_API_KEY') || readEnvVar('SMTP_PASS');
  if (providerSecret) {
    // Derive an isolated signing key from server-side email credentials so stateless serverless
    // instances share verification keys without exposing the credential or storing it in tokens.
    return crypto.createHmac('sha256', 'jkm-otp-signing-key-v1').update(providerSecret).digest('hex');
  }
  return FALLBACK_DEV_SECRET;
}

function hashOtpCode(jti: string, email: string, code: string): string {
  return crypto
    .createHmac('sha256', getOtpSigningKey())
    .update(`otp:${jti}:${email.toLowerCase().trim()}:${code}`)
    .digest('hex');
}

function signChallengeToken(payload: SignedChallengePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOtpSigningKey())
    .update(`challenge:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyChallengeToken(token: string): SignedChallengePayload | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getOtpSigningKey())
    .update(`challenge:${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedChallengePayload;
    if (
      typeof parsed?.jti !== 'string' ||
      typeof parsed?.email !== 'string' ||
      typeof parsed?.otpHash !== 'string' ||
      typeof parsed?.exp !== 'number'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseJsonBody(req: ApiRequest): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  return {};
}

export function isValidEmailAddress(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 180 || /[\r\n]/.test(trimmed)) return false;
  return EMAIL_REGEX.test(trimmed);
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatFromHeader(addressOrHeader: string): string {
  const clean = addressOrHeader.replace(/[\r\n]+/g, ' ').trim();
  if (clean.includes('<') && clean.includes('>')) {
    return clean;
  }
  return `JKM Prime Digital Prints <${clean.replace(/[<>]+/g, '').trim()}>`;
}

function extractEmailFromHeader(headerValue: string): string {
  const match = headerValue.match(/<([^>]+)>/);
  return (match ? match[1] : headerValue).trim().toLowerCase();
}

export function getResendFromAddress(): string {
  const smtpHost = readEnvVar('SMTP_HOST').toLowerCase();
  const smtpFrom = !smtpHost || smtpHost === 'smtp.resend.com' ? readEnvVar('SMTP_FROM') : '';
  const configured = readEnvVar('RESEND_FROM') || smtpFrom || 'onboarding@resend.dev';
  return formatFromHeader(configured);
}

function resolveEmailTransport(): {
  provider: 'resend' | 'smtp' | 'preview';
  fromAddress: string;
  canSendToAllRecipients: boolean;
  smtpConfig?: {
    host: string;
    port: number;
    secure: boolean;
    requireTLS: boolean;
    user: string;
    pass: string;
  };
  resendApiKey?: string;
} {
  const smtpHost = readEnvVar('SMTP_HOST');
  const smtpUser = readEnvVar('SMTP_USER');
  const smtpPassRaw = readEnvVar('SMTP_PASS');
  const smtpPortRaw = Number(readEnvVar('SMTP_PORT') || '465');
  const smtpPort = Number.isFinite(smtpPortRaw) && smtpPortRaw > 0 ? smtpPortRaw : 465;
  const isDirectSmtp =
    Boolean(smtpHost) &&
    smtpHost.toLowerCase() !== 'smtp.resend.com' &&
    Boolean(smtpUser) &&
    Boolean(smtpPassRaw);

  // 1. Prioritize direct SMTP (e.g., Gmail SMTP smtp.gmail.com) when configured
  if (isDirectSmtp) {
    const isGmail = smtpHost.toLowerCase().includes('gmail');
    const smtpPass = isGmail ? smtpPassRaw.replace(/\s+/g, '') : smtpPassRaw;
    const smtpFromRaw = readEnvVar('SMTP_FROM') || smtpUser;
    return {
      provider: 'smtp',
      fromAddress: formatFromHeader(smtpFromRaw),
      canSendToAllRecipients: true,
      smtpConfig: {
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        requireTLS: smtpPort === 587,
        user: smtpUser,
        pass: smtpPass,
      },
    };
  }

  const resendApiKey = readEnvVar('RESEND_API_KEY');
  const resendFromAddress = getResendFromAddress();
  const resendSenderEmail = extractEmailFromHeader(resendFromAddress);
  const isResendSandbox = resendSenderEmail === 'onboarding@resend.dev';

  // 2. Fallback to Resend SDK when RESEND_API_KEY is configured
  if (resendApiKey) {
    return {
      provider: 'resend',
      fromAddress: resendFromAddress,
      canSendToAllRecipients: !isResendSandbox,
      resendApiKey,
    };
  }

  return {
    provider: 'preview',
    fromAddress: resendFromAddress,
    canSendToAllRecipients: false,
  };
}

interface SmtpAttemptConfig {
  connectHost: string;
  servername?: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
}

export interface SmtpAttemptDiagnostic {
  connectHost: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  ok: boolean;
  elapsedMs: number;
  error?: string;
}

async function resolveSmtpConnectTargets(host: string): Promise<{
  targets: string[];
  servername?: string;
}> {
  if (net.isIP(host) !== 0) {
    return { targets: [host] };
  }

  const ipv4Set = new Set<string>();

  try {
    const records = await dns.resolve4(host);
    for (const addr of records) {
      if (net.isIPv4(addr)) {
        ipv4Set.add(addr);
      }
    }
  } catch {
    // Ignore resolve4 error and try OS dns.lookup below
  }

  try {
    // Vercel / AWS Lambda containers often lack outbound IPv6 routing while dns.lookup returns AAAA first.
    const lookupAll = await dns.lookup(host, { family: 4, all: true });
    for (const item of lookupAll) {
      if (item?.address && net.isIPv4(item.address)) {
        ipv4Set.add(item.address);
      }
    }
  } catch {
    // Fallback to hostname if IPv4 lookup fails
  }

  const targets = Array.from(ipv4Set);
  if (targets.length === 0) {
    return { targets: [host], servername: host };
  }
  return { targets, servername: host };
}

function buildSmtpAttempts(
  primaryPort: number,
  targets: string[],
  servername?: string
): SmtpAttemptConfig[] {
  const primaryHost = targets[0];
  const secondaryHost = targets[1] || targets[0];

  const ports: number[] = [primaryPort];
  if (primaryPort === 465) {
    ports.push(587);
  } else if (primaryPort === 587) {
    ports.push(465);
  } else {
    ports.push(465, 587);
  }

  return ports.map((port, idx) => ({
    connectHost: idx === 0 ? primaryHost : secondaryHost,
    servername,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    connectionTimeout: idx === 0 ? 5500 : 3800,
    greetingTimeout: idx === 0 ? 5000 : 3800,
    socketTimeout: idx === 0 ? 8000 : 6000,
  }));
}

function isSmtpAuthError(rawMessage: string): boolean {
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('invalid login') ||
    lower.includes('username and password not accepted') ||
    lower.includes('authentication failed') ||
    lower.includes('eauth') ||
    lower.includes('535')
  );
}

function isSmtpRetryableNetworkError(err: unknown): boolean {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code.toUpperCase()
      : '';
  const lower = rawMessage.toLowerCase();
  if (isSmtpAuthError(rawMessage)) return false;
  return (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKET' ||
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ENETUNREACH' ||
    code === 'EHOSTUNREACH' ||
    code === 'EPIPE' ||
    lower.includes('timeout') ||
    lower.includes('econnrefused') ||
    lower.includes('enetunreach') ||
    lower.includes('ehostunreach') ||
    lower.includes('greeting never received') ||
    lower.includes('connection closed')
  );
}

function createSmtpTransporter(params: SmtpAttemptConfig & { user: string; pass: string }) {
  return nodemailer.createTransport({
    host: params.connectHost,
    port: params.port,
    secure: params.secure,
    requireTLS: params.requireTLS,
    auth: { user: params.user, pass: params.pass },
    ...(params.servername ? { tls: { servername: params.servername } } : {}),
    connectionTimeout: params.connectionTimeout,
    greetingTimeout: params.greetingTimeout,
    socketTimeout: params.socketTimeout,
    dnsTimeout: 3000,
  });
}

export async function verifyEmailTransport(): Promise<{
  verified: boolean;
  provider: 'resend' | 'smtp' | 'preview';
  strategy: string;
  resolvedIpv4s?: string[];
  attempts?: SmtpAttemptDiagnostic[];
  message: string;
}> {
  const transport = resolveEmailTransport();
  if (transport.provider === 'smtp' && transport.smtpConfig) {
    const { host, port, user, pass } = transport.smtpConfig;
    const { targets, servername } = await resolveSmtpConnectTargets(host);
    const attempts = buildSmtpAttempts(port, targets, servername);
    const attemptLogs: SmtpAttemptDiagnostic[] = [];
    let lastErrorMessage = 'SMTP verification failed.';

    for (let idx = 0; idx < attempts.length; idx++) {
      const attempt = attempts[idx];
      const startedAt = Date.now();
      const transporter = createSmtpTransporter({
        ...attempt,
        user,
        pass,
      });
      try {
        await transporter.verify();
        attemptLogs.push({
          connectHost: attempt.connectHost,
          port: attempt.port,
          secure: attempt.secure,
          requireTLS: attempt.requireTLS,
          ok: true,
          elapsedMs: Date.now() - startedAt,
        });
        return {
          verified: true,
          provider: 'smtp',
          strategy: 'ipv4-465-587-fallback',
          resolvedIpv4s: targets,
          attempts: attemptLogs,
          message: `SMTP connection verified (${host} [${attempt.connectHost}:${attempt.port}] via IPv4).`,
        };
      } catch (err: unknown) {
        lastErrorMessage = err instanceof Error ? err.message : 'SMTP verification failed.';
        attemptLogs.push({
          connectHost: attempt.connectHost,
          port: attempt.port,
          secure: attempt.secure,
          requireTLS: attempt.requireTLS,
          ok: false,
          elapsedMs: Date.now() - startedAt,
          error: lastErrorMessage,
        });
        if (isSmtpAuthError(lastErrorMessage)) {
          return {
            verified: false,
            provider: 'smtp',
            strategy: 'ipv4-465-587-fallback',
            resolvedIpv4s: targets,
            attempts: attemptLogs,
            message: 'SMTP authentication failed. Check SMTP_USER and your 16-character Google App Password in SMTP_PASS.',
          };
        }
        const canRetry = idx < attempts.length - 1 && isSmtpRetryableNetworkError(err);
        if (!canRetry) {
          break;
        }
      } finally {
        transporter.close();
      }
    }

    const triedSummary = attemptLogs.map((a) => `${a.connectHost}:${a.port}`).join(', ');
    return {
      verified: false,
      provider: 'smtp',
      strategy: 'ipv4-465-587-fallback',
      resolvedIpv4s: targets,
      attempts: attemptLogs,
      message: `SMTP connection check failed (${host} tried ${triedSummary}): ${lastErrorMessage}`,
    };
  }
  if (transport.provider === 'resend') {
    return {
      verified: true,
      provider: 'resend',
      strategy: 'resend-https',
      message: transport.canSendToAllRecipients
        ? 'Resend API key and custom domain sender configured.'
        : 'Resend API key configured (sandbox onboarding@resend.dev mode).',
    };
  }
  return {
    verified: false,
    provider: 'preview',
    strategy: 'preview',
    message: 'No live SMTP or Resend credentials configured.',
  };
}

export function getEmailProviderInfo(): {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'preview';
  fromAddress: string;
  canSendToAllRecipients: boolean;
  strategy: string;
} {
  const resolved = resolveEmailTransport();
  return {
    configured: resolved.provider !== 'preview',
    provider: resolved.provider,
    fromAddress: resolved.fromAddress,
    canSendToAllRecipients: resolved.canSendToAllRecipients,
    strategy: resolved.provider === 'smtp' ? 'ipv4-465-587-fallback' : resolved.provider,
  };
}

function getRecipientDomain(email: string): string {
  const atIndex = email.indexOf('@');
  return atIndex >= 0 ? email.slice(atIndex + 1).toLowerCase() : 'unknown';
}

function formatResendDeliveryError(rawError: {
  message?: string;
  name?: string;
  statusCode?: number | null;
}): { statusCode: number; clientMessage: string } {
  const rawMsg = rawError.message || 'Email delivery failed via Resend.';
  const lower = rawMsg.toLowerCase();

  if (lower.includes('api key is invalid') || rawError.statusCode === 401) {
    return {
      statusCode: 502,
      clientMessage: 'Email service authentication failed. Please check RESEND_API_KEY in server environment variables.',
    };
  }

  if (
    lower.includes('only send testing emails') ||
    lower.includes('verify a domain') ||
    lower.includes('not verified')
  ) {
    const emailMatch = rawMsg.match(/\(([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\)/);
    const allowedRecipient = emailMatch ? emailMatch[1] : null;
    return {
      statusCode: 403,
      clientMessage: allowedRecipient
        ? `Resend sandbox (onboarding@resend.dev) can only send to ${allowedRecipient}. To send to all customer emails, either verify a custom domain at resend.com/domains and set RESEND_FROM, or configure Gmail SMTP (SMTP_HOST=smtp.gmail.com).`
        : 'Resend testing mode only sends to your Resend account email when using onboarding@resend.dev. Verify a domain in Resend (RESEND_FROM) or configure Gmail SMTP (SMTP_HOST=smtp.gmail.com) to send to any customer email.',
    };
  }

  if (
    lower.includes('invalid `to`') ||
    lower.includes('example.com') ||
    rawError.name === 'validation_error' ||
    rawError.statusCode === 400 ||
    rawError.statusCode === 422
  ) {
    return {
      statusCode: 400,
      clientMessage: lower.includes('example.com')
        ? 'Reserved test domains like example.com cannot receive verification emails. Please enter a real email address.'
        : `Invalid email delivery request: ${rawMsg}`,
    };
  }

  if (rawError.statusCode === 429 || lower.includes('rate limit')) {
    return {
      statusCode: 429,
      clientMessage: 'Email rate limit reached. Please wait a moment and try again.',
    };
  }

  return {
    statusCode: 502,
    clientMessage: `Email delivery error: ${rawMsg}`,
  };
}

export async function dispatchEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ deliveryMode: 'email' | 'preview'; provider: 'resend' | 'smtp' | 'preview'; messageId?: string }> {
  const cleanSubject = subject.replace(/[\r\n]+/g, ' ').trim();
  const recipientDomain = getRecipientDomain(to);
  const transport = resolveEmailTransport();

  if (transport.provider === 'preview') {
    const isProductionRuntime =
      process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
    if (isProductionRuntime) {
      console.error(
        `[Email Service] Missing email credentials in production environment. from=${transport.fromAddress} domain=${recipientDomain}`
      );
      throw Object.assign(
        new Error('Email service is not configured: set RESEND_API_KEY or SMTP credentials on the server.'),
        { statusCode: 500 }
      );
    }
    console.info(`[Email Service] Preview mode active (no email provider configured locally). domain=${recipientDomain}`);
    return { deliveryMode: 'preview', provider: 'preview' };
  }

  if (transport.provider === 'smtp' && transport.smtpConfig) {
    const { host, port, user, pass } = transport.smtpConfig;
    const { targets, servername } = await resolveSmtpConnectTargets(host);
    const attempts = buildSmtpAttempts(port, targets, servername);
    const senderEmail = extractEmailFromHeader(transport.fromAddress);

    let lastErr: unknown = null;
    const triedEndpoints: string[] = [];

    for (let idx = 0; idx < attempts.length; idx++) {
      const attempt = attempts[idx];
      triedEndpoints.push(`${attempt.connectHost}:${attempt.port}`);
      const transporter = createSmtpTransporter({
        ...attempt,
        user,
        pass,
      });

      try {
        const info = await transporter.sendMail({
          from: transport.fromAddress,
          replyTo: senderEmail,
          to,
          subject: cleanSubject,
          html,
          text,
        });

        const acceptedList = Array.isArray(info.accepted) ? info.accepted : [];
        const rejectedList = Array.isArray(info.rejected) ? info.rejected : [];
        if (acceptedList.length === 0 && rejectedList.length > 0) {
          throw new Error('Recipient address was rejected by the SMTP mail server.');
        }

        console.info(
          `[SMTP Delivery Success] messageId=${info.messageId || 'n/a'} host=${host} target=${attempt.connectHost}:${attempt.port} domain=${recipientDomain}`
        );
        return {
          deliveryMode: 'email',
          provider: 'smtp',
          messageId: info.messageId,
        };
      } catch (smtpErr: unknown) {
        lastErr = smtpErr;
        const rawMessage = smtpErr instanceof Error ? smtpErr.message : 'SMTP delivery failed.';
        const authIssue = isSmtpAuthError(rawMessage);
        const canRetry = idx < attempts.length - 1 && isSmtpRetryableNetworkError(smtpErr);

        console.error(
          `[SMTP Delivery Failure] host=${host} target=${attempt.connectHost}:${attempt.port} authIssue=${authIssue} retrying=${canRetry} domain=${recipientDomain}`
        );

        if (!canRetry) {
          break;
        }
      } finally {
        transporter.close();
      }
    }

    // If Resend HTTPS API is ALSO configured with a verified custom domain (not sandbox),
    // automatically fail over to port 443 HTTPS delivery when SMTP TCP ports time out.
    const fallbackResendKey = readEnvVar('RESEND_API_KEY');
    const fallbackResendFrom = getResendFromAddress();
    const fallbackResendEmail = extractEmailFromHeader(fallbackResendFrom);
    if (
      fallbackResendKey &&
      fallbackResendEmail !== 'onboarding@resend.dev' &&
      isSmtpRetryableNetworkError(lastErr)
    ) {
      try {
        const resend = new Resend(fallbackResendKey);
        const { data, error } = await resend.emails.send({
          from: fallbackResendFrom,
          to: [to],
          subject: cleanSubject,
          html,
          text,
        });
        if (!error) {
          console.info(
            `[Resend Failover Success] messageId=${data?.id || 'n/a'} domain=${recipientDomain}`
          );
          return {
            deliveryMode: 'email',
            provider: 'resend',
            messageId: data?.id,
          };
        }
      } catch {
        // Surface the primary SMTP error below
      }
    }

    const rawMessage = lastErr instanceof Error ? lastErr.message : 'SMTP delivery failed.';
    const authIssue = isSmtpAuthError(rawMessage);
    const isNetworkTimeout = isSmtpRetryableNetworkError(lastErr);
    throw Object.assign(
      new Error(
        authIssue
          ? 'Gmail SMTP authentication failed. Verify SMTP_USER and use a valid 16-character Google App Password in SMTP_PASS.'
          : isNetworkTimeout
            ? `SMTP email delivery failed (${host} tried ${triedEndpoints.join(' -> ')}): ${rawMessage}. Vercel serverless outbound SMTP ports (465/587) may be timing out or restricted from this deployment.`
            : `SMTP email delivery failed (${host} tried ${triedEndpoints.join(' -> ')}): ${rawMessage}`
      ),
      { statusCode: 502 }
    );
  }

  const resend = new Resend(transport.resendApiKey!);
  const { data, error } = await resend.emails.send({
    from: transport.fromAddress,
    to: [to],
    subject: cleanSubject,
    html,
    text,
  });

  if (error) {
    const errWithStatus = error as { message?: string; name?: string; statusCode?: number | null };
    const formatted = formatResendDeliveryError(errWithStatus);
    const statusCode = errWithStatus.statusCode ?? formatted.statusCode;
    if (formatted.statusCode >= 500) {
      console.error(
        `[Resend Delivery Failure] status=${statusCode} code=${errWithStatus.name || 'provider_issue'} from=${transport.fromAddress} domain=${recipientDomain}`
      );
    } else {
      console.info(
        `[Email Service] Provider declined recipient (status=${statusCode}, from=${transport.fromAddress}, domain=${recipientDomain})`
      );
    }
    throw Object.assign(new Error(formatted.clientMessage), {
      statusCode: formatted.statusCode,
    });
  }

  console.info(
    `[Resend Delivery Success] messageId=${data?.id || 'n/a'} from=${transport.fromAddress} domain=${recipientDomain}`
  );

  return {
    deliveryMode: 'email',
    provider: 'resend',
    messageId: data?.id,
  };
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
          <p style="margin:0 0 16px; font-size:13px; color:#475569;">Customer Account Email Verification</p>
          <p style="margin:0 0 16px; font-size:14px; line-height:1.5;">Hi <strong>${safeName}</strong>,<br/>Use the verification code below to verify your email address and receive official order receipts and transaction updates:</p>
          <div style="background:#F8FAFC; border:1px solid #CBD5E1; border-radius:12px; padding:16px; text-align:center; margin:16px 0;">
            <span style="font-family:monospace; font-size:28px; font-weight:800; letter-spacing:8px; color:#0F172A;">${safeCode}</span>
          </div>
          <p style="margin:0; font-size:12px; color:#64748B;">This code expires in 10 minutes and can only be used once. If you did not request this, you can safely ignore this email.</p>
        </div>
      </div>
    </div>
  `;
}

export function formatPhpCurrency(value: unknown): string {
  const num = Number(value) || 0;
  return `₱${num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildStatusUpdateEmailHtml(
  customerName: string,
  trackingNumber: string,
  order: {
    id: string;
    status?: string;
    previousStatus?: string;
    deliveryMethod?: string;
    deliveryStatus?: string;
    selectedCourier?: string;
    estimatedCompletionDate?: string;
    latestUpdate?: { status?: string; timestamp?: string; note?: string };
  }
): string {
  const safeName = escapeHtml(customerName || 'Customer');
  const safeTracking = escapeHtml(trackingNumber || order.id);
  const safeOrderId = escapeHtml(order.id);
  const safeStatus = escapeHtml(order.status || 'Pending');
  const safeDeliveryMethod = order.deliveryMethod ? escapeHtml(order.deliveryMethod) : '';
  const safeDeliveryStatus = order.deliveryStatus ? escapeHtml(order.deliveryStatus) : '';
  const safeCourier = order.selectedCourier ? escapeHtml(order.selectedCourier) : '';
  const safeEta = order.estimatedCompletionDate ? escapeHtml(order.estimatedCompletionDate) : '';

  const showDifferentOrderId = safeOrderId && safeOrderId !== safeTracking;
  const isReadyForPickup = (order.status || '').trim().toLowerCase() === 'ready for pickup';

  return `
    <div style="font-family: Arial, Helvetica, sans-serif; background:#F6F8FB; padding:24px; color:#0F172A;">
      <div style="max-width:540px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; overflow:hidden;">
        <div style="height:4px; background:linear-gradient(90deg,#38D4FC,#7E13F7,#F41F71,#FB6A11,#FCC302);"></div>
        <div style="padding:24px;">
          <h2 style="margin:0 0 4px; font-size:18px; color:#0F172A;">JKM Prime Digital Prints</h2>
          <p style="margin:0 0 18px; font-size:12px; color:#0284C7; font-weight:700; text-transform:uppercase; letter-spacing:0.06em;">Order Status Update</p>

          <p style="margin:0 0 14px; font-size:14px; color:#334155; line-height:1.55;">
            Hi <strong>${safeName}</strong>,<br/>
            Your order is now <strong>${safeStatus}</strong>.
          </p>

          <div style="background:#F0F9FF; border:1px solid #BAE6FD; border-left:4px solid #0284C7; border-radius:12px; padding:14px 16px; margin-bottom:16px;">
            <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#0369A1; font-weight:700; margin-bottom:4px;">
              Tracking Number
            </div>
            <div style="font-family:monospace; font-size:17px; font-weight:800; color:#0F172A; letter-spacing:0.04em;">
              ${safeTracking}
            </div>
            ${showDifferentOrderId ? `<div style="margin-top:4px; font-size:11px; color:#64748B;">Order ID: <span style="font-family:monospace;">${safeOrderId}</span></div>` : ''}
          </div>

          ${(safeDeliveryMethod || safeDeliveryStatus || safeCourier || safeEta)
            ? `<div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:12px; padding:12px 14px; margin-bottom:16px; font-size:12px; color:#334155; line-height:1.5;">
                ${safeDeliveryMethod ? `<div><strong>Delivery Method:</strong> ${safeDeliveryMethod}</div>` : ''}
                ${safeCourier ? `<div><strong>Courier:</strong> ${safeCourier}</div>` : ''}
                ${safeDeliveryStatus ? `<div><strong>Delivery Status:</strong> ${safeDeliveryStatus}</div>` : ''}
                ${safeEta ? `<div><strong>Est. Completion:</strong> ${safeEta}</div>` : ''}
              </div>`
            : ''}

          ${isReadyForPickup
            ? `<div style="background:#FFFBEB; border:1px solid #FDE68A; border-left:4px solid #F59E0B; border-radius:12px; padding:14px 16px; margin-bottom:16px; font-size:12px; color:#0F172A; line-height:1.6;">
                <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.08em; color:#B45309; font-weight:700; margin-bottom:6px;">
                  Pickup Details
                </div>
                <div><strong>Name:</strong> JKM PRIME</div>
                <div><strong>Number:</strong> 09687605420</div>
                <div><strong>Add:</strong> 32 GHQ Road South Signal Taguig (32 GHQ Road only in lalamove)</div>
                <div><strong>Add Notes:</strong> Corner Herbs St., White House Gray Gate</div>
              </div>`
            : ''}

          <p style="margin:18px 0 0; font-size:13px; font-weight:700; color:#0F172A; border-top:1px solid #E2E8F0; padding-top:14px;">
            Thank you for ordering in JKM PRIME DIGITAL PRINTS.
          </p>
        </div>
      </div>
    </div>
  `;
}

export function buildReceiptNotificationEmailHtml(
  customerName: string,
  eventTitle: string,
  eventSummary: string,
  order: {
    id: string;
    trackingNumber?: string;
    date?: string;
    time?: string;
    status?: string;
    previousStatus?: string;
    paymentType?: string;
    paymentMethod?: string;
    deliveryMethod?: string;
    deliveryStatus?: string;
    selectedCourier?: string;
    estimatedCompletionDate?: string;
    latestUpdate?: { status?: string; timestamp?: string; note?: string };
    subtotal?: number;
    discount?: number;
    grandTotal?: number;
    amountPaid?: number;
    remainingBalance?: number;
    items?: Array<{ product?: { name?: string }; productName?: string; quantity?: number; subtotal?: number }>;
  },
  eventType = 'order_created'
): string {
  const safeName = escapeHtml(customerName || 'Customer');
  const safeTitle = escapeHtml(eventTitle);
  const safeSummary = escapeHtml(eventSummary);
  const safeOrderId = escapeHtml(order.id);
  const safeReceiptNo = `RCT-${safeOrderId}`;
  const safeStatus = escapeHtml(order.status || 'Pending');
  const safePrevStatus = order.previousStatus ? escapeHtml(order.previousStatus) : '';
  const safeDate = escapeHtml(`${order.date || ''}${order.time ? ` · ${order.time}` : ''}`);
  const safeMethod = escapeHtml(order.paymentMethod || 'GCash');
  const safeDeliveryMethod = order.deliveryMethod ? escapeHtml(order.deliveryMethod) : '';
  const safeDeliveryStatus = order.deliveryStatus ? escapeHtml(order.deliveryStatus) : '';
  const safeCourier = order.selectedCourier ? escapeHtml(order.selectedCourier) : '';
  const safeEta = order.estimatedCompletionDate ? escapeHtml(order.estimatedCompletionDate) : '';
  const safeUpdateNote = order.latestUpdate?.note ? escapeHtml(order.latestUpdate.note) : '';
  const safeUpdateTime = order.latestUpdate?.timestamp ? escapeHtml(order.latestUpdate.timestamp) : '';

  const showStatusCard =
    eventType === 'status_updated' || Boolean(safeUpdateNote) || Boolean(safeDeliveryStatus) || Boolean(safeEta);

  const statusCardHtml = showStatusCard
    ? `
      <div style="background:#F0F9FF; border:1px solid #BAE6FD; border-left:4px solid #0284C7; border-radius:10px; padding:12px 14px; margin-bottom:16px;">
        <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.06em; color:#0369A1; font-weight:700; margin-bottom:4px;">
          Current Order Status
        </div>
        <div style="font-size:15px; font-weight:800; color:#0F172A;">
          ${safeStatus}${safePrevStatus && safePrevStatus !== safeStatus ? ` <span style="font-size:12px; font-weight:500; color:#64748B;">(from ${safePrevStatus})</span>` : ''}
        </div>
        ${safeUpdateNote ? `<p style="margin:6px 0 0; font-size:12px; color:#1E293B; line-height:1.45;">${safeUpdateNote}${safeUpdateTime ? ` <span style="color:#64748B; font-family:monospace;">(${safeUpdateTime})</span>` : ''}</p>` : ''}
        ${(safeDeliveryMethod || safeDeliveryStatus || safeCourier || safeEta)
          ? `<div style="margin-top:8px; padding-top:8px; border-top:1px solid #BAE6FD; font-size:11px; color:#334155;">
              ${safeDeliveryMethod ? `<strong>Fulfillment:</strong> ${safeDeliveryMethod} &nbsp;` : ''}
              ${safeCourier ? `<strong>Courier:</strong> ${safeCourier} &nbsp;` : ''}
              ${safeDeliveryStatus ? `<strong>Delivery State:</strong> ${safeDeliveryStatus} &nbsp;` : ''}
              ${safeEta ? `<strong>Est. Completion:</strong> ${safeEta}` : ''}
            </div>`
          : ''}
      </div>
    `
    : '';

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

          ${statusCardHtml}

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
            You can view and download your official receipt anytime by logging in to your JKM Prime account.
          </p>
        </div>
      </div>
    </div>
  `;
}

export async function handleSendVerificationRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    const body = parseJsonBody(req);
    const rawEmail = body.email;
    const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : 'Customer';

    if (!isValidEmailAddress(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const now = Date.now();
    cleanupExpiredState(now);

    const normalizedEmail = rawEmail.trim().toLowerCase();
    const existing = pendingEmailOtps.get(normalizedEmail);
    if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const jti = crypto.randomUUID();
    const expiresAt = now + OTP_TTL_MS;
    const otpHash = hashOtpCode(jti, normalizedEmail, code);

    const verificationToken = signChallengeToken({
      jti,
      email: normalizedEmail,
      otpHash,
      exp: expiresAt,
    });

    const result = await dispatchEmail({
      to: normalizedEmail,
      subject: 'JKM Prime Digital Prints - Email Verification Code',
      html: buildVerificationEmailHtml(rawName, code),
      text: `Hi ${rawName}, your JKM Prime Digital Prints verification code is ${code}. It expires in 10 minutes and can only be used once.`,
    });

    pendingEmailOtps.set(normalizedEmail, {
      jti,
      otpHash,
      expiresAt,
      attempts: 0,
      lastSentAt: now,
    });

    res.status(200).json({
      ok: true,
      deliveryMode: result.deliveryMode,
      provider: result.provider,
      expiresInMinutes: 10,
      verificationToken,
      ...(result.deliveryMode === 'preview' ? { previewCode: code } : {}),
    });
  } catch (err: unknown) {
    const statusCode =
      err && typeof err === 'object' && 'statusCode' in err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    const message = err instanceof Error ? err.message : 'Unable to send verification email.';
    if (statusCode >= 500) {
      console.error(`[Send Verification Failure] status=${statusCode} message=${message}`);
    } else {
      console.info(`[Send Verification Notice] status=${statusCode} message=${message}`);
    }
    res.status(statusCode).json({ error: message });
  }
}

export function handleVerifyCodeRequest(req: ApiRequest, res: ApiResponse): void {
  const body = parseJsonBody(req);
  const rawEmail = body.email;
  const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
  const rawToken = typeof body.verificationToken === 'string' ? body.verificationToken.trim() : '';

  if (!isValidEmailAddress(rawEmail)) {
    res.status(400).json({ error: 'Invalid email address.' });
    return;
  }
  if (!/^\d{6}$/.test(rawCode)) {
    res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
    return;
  }

  const now = Date.now();
  cleanupExpiredState(now);
  const normalizedEmail = rawEmail.trim().toLowerCase();

  const memEntry = pendingEmailOtps.get(normalizedEmail);
  const tokenPayload = rawToken ? verifyChallengeToken(rawToken) : null;

  if (!memEntry && !tokenPayload) {
    res.status(400).json({ error: 'No active verification code found. Please request a new code.' });
    return;
  }

  if (tokenPayload && tokenPayload.email !== normalizedEmail) {
    res.status(400).json({ error: 'Verification token does not match this email address.' });
    return;
  }

  const activeJti = tokenPayload?.jti || memEntry!.jti;
  const activeExpiresAt = tokenPayload?.exp || memEntry!.expiresAt;
  const expectedHashHex = tokenPayload?.otpHash || memEntry!.otpHash;

  if (consumedChallengeIds.has(activeJti)) {
    res.status(400).json({ error: 'This verification code has already been used. Please request a new code.' });
    return;
  }

  if (now > activeExpiresAt) {
    pendingEmailOtps.delete(normalizedEmail);
    res.status(400).json({ error: 'Verification code expired. Please request a new one.' });
    return;
  }

  if (memEntry && memEntry.attempts >= MAX_VERIFY_ATTEMPTS) {
    pendingEmailOtps.delete(normalizedEmail);
    res.status(429).json({ error: 'Too many invalid attempts. Please request a new code.' });
    return;
  }

  const incomingHash = hashOtpCode(activeJti, normalizedEmail, rawCode);
  const a = Buffer.from(expectedHashHex, 'hex');
  const b = Buffer.from(incomingHash, 'hex');
  const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!isMatch) {
    if (memEntry) {
      memEntry.attempts += 1;
    }
    res.status(400).json({ error: 'Incorrect verification code. Please try again.' });
    return;
  }

  pendingEmailOtps.delete(normalizedEmail);
  consumedChallengeIds.set(activeJti, activeExpiresAt);

  res.status(200).json({
    ok: true,
    verified: true,
    verifiedEmail: normalizedEmail,
    verifiedAt: new Date().toISOString(),
  });
}

export async function handleSendReceiptEmailRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    const body = parseJsonBody(req);
    const toEmail = body.toEmail;
    const customerName =
      typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 100) : 'Customer';
    const eventType = typeof body.eventType === 'string' ? body.eventType : 'order_created';
    const order = body.order as
      | {
          id?: unknown;
          trackingNumber?: string;
          date?: string;
          time?: string;
          status?: string;
          previousStatus?: string;
          paymentType?: string;
          paymentMethod?: string;
          deliveryMethod?: string;
          deliveryStatus?: string;
          selectedCourier?: string;
          estimatedCompletionDate?: string;
          latestUpdate?: { status?: string; timestamp?: string; note?: string };
          subtotal?: number;
          discount?: number;
          grandTotal?: number;
          amountPaid?: number;
          remainingBalance?: number;
          items?: Array<{ product?: { name?: string }; productName?: string; quantity?: number; subtotal?: number }>;
        }
      | undefined;

    if (!isValidEmailAddress(toEmail)) {
      res.status(400).json({ error: 'A valid registered recipient email address is required.' });
      return;
    }

    if (!order || typeof order.id !== 'string' || !order.id.trim()) {
      res.status(400).json({ error: 'Order details with an Order ID are required.' });
      return;
    }

    const safeOrderId = order.id.trim().slice(0, 60);
    const trackingNumber =
      typeof order.trackingNumber === 'string' && order.trackingNumber.trim()
        ? order.trackingNumber.trim().slice(0, 60)
        : safeOrderId;
    const statusText = typeof order.status === 'string' && order.status.trim() ? order.status.trim() : 'Pending';
    const latestNote = typeof order.latestUpdate?.note === 'string' ? order.latestUpdate.note.trim() : '';

    let subject = '';
    let html = '';
    let text = '';

    if (eventType === 'status_updated') {
      subject = `Order Status Update: ${statusText} (Tracking: ${trackingNumber}) - JKM Prime Digital Prints`;
      html = buildStatusUpdateEmailHtml(customerName, trackingNumber, {
        id: safeOrderId,
        status: statusText,
        previousStatus: order.previousStatus,
        deliveryMethod: order.deliveryMethod,
        deliveryStatus: order.deliveryStatus,
        selectedCourier: order.selectedCourier,
        estimatedCompletionDate: order.estimatedCompletionDate,
        latestUpdate: order.latestUpdate,
      });
      const isReadyForPickup = statusText.trim().toLowerCase() === 'ready for pickup';
      text = [
        `JKM Prime Digital Prints - Order Status Update`,
        `Hi ${customerName},`,
        `Your order is now ${statusText}.`,
        `Tracking Number: ${trackingNumber}`,
        ...(order.deliveryMethod ? [`Delivery Method: ${order.deliveryMethod}`] : []),
        ...(order.selectedCourier ? [`Courier: ${order.selectedCourier}`] : []),
        ...(order.deliveryStatus ? [`Delivery Status: ${order.deliveryStatus}`] : []),
        ...(order.estimatedCompletionDate ? [`Est. Completion: ${order.estimatedCompletionDate}`] : []),
        ...(isReadyForPickup
          ? [
              ``,
              `Pickup Details:`,
              `Name: JKM PRIME`,
              `Number: 09687605420`,
              `Add: 32 GHQ Road South Signal Taguig (32 GHQ Road only in lalamove)`,
              `Add Notes: Corner Herbs St., White House Gray Gate`,
            ]
          : []),
        `Thank you for ordering in JKM PRIME DIGITAL PRINTS.`,
      ].join('\n');
    } else {
      let eventTitle = `Official Receipt • RCT-${safeOrderId}`;
      let eventSummary = `Thank you for your transaction with JKM Prime Digital Prints. Below is your official order receipt summary.`;

      if (eventType === 'payment_updated') {
        eventTitle = `Payment Confirmation & Receipt • RCT-${safeOrderId}`;
        eventSummary = `Your payment record for order ${safeOrderId} has been updated. Remaining balance: ${formatPhpCurrency(order.remainingBalance)}.`;
      }

      subject = `${eventTitle} - JKM Prime Digital Prints`;
      html = buildReceiptNotificationEmailHtml(
        customerName,
        eventTitle,
        eventSummary,
        {
          ...order,
          id: safeOrderId,
          trackingNumber,
        },
        eventType
      );
      text = [
        `JKM Prime Digital Prints - ${eventTitle}`,
        `Customer: ${customerName}`,
        `Tracking Number: ${trackingNumber} | Order ID: ${safeOrderId}`,
        `Status: ${statusText}`,
        ...(latestNote ? [`Update Note: ${latestNote}`] : []),
        ...(order.deliveryStatus ? [`Delivery State: ${order.deliveryStatus}`] : []),
        `Total: ${formatPhpCurrency(order.grandTotal)} | Paid: ${formatPhpCurrency(order.amountPaid)} | Balance: ${formatPhpCurrency(order.remainingBalance)}`,
        `Thank you for ordering in JKM PRIME DIGITAL PRINTS.`,
      ].join('\n');
    }

    const result = await dispatchEmail({
      to: toEmail.trim().toLowerCase(),
      subject,
      html,
      text,
    });

    res.status(200).json({
      ok: true,
      deliveryMode: result.deliveryMode,
      provider: result.provider,
      recipient: toEmail.trim().toLowerCase(),
      subject,
    });
  } catch (err: unknown) {
    const statusCode =
      err && typeof err === 'object' && 'statusCode' in err && typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    const message = err instanceof Error ? err.message : 'Failed to send receipt notification email.';
    if (statusCode >= 500) {
      console.error(`[Receipt Email Failure] status=${statusCode} message=${message}`);
    } else {
      console.info(`[Receipt Email Notice] status=${statusCode} message=${message}`);
    }
    res.status(statusCode).json({ error: message });
  }
}
