import { Order } from '../types';

export interface CustomerAccountRecord {
  id: string;
  username: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  points: number;
  isVIP: boolean;
  birthday: string;
  password?: string;
  emailVerified?: boolean;
  verifiedAt?: string;
  emailNotificationsEnabled?: boolean;
}

export type ReceiptEmailEventType =
  | 'order_created'
  | 'status_updated'
  | 'payment_updated'
  | 'manual_receipt';

export interface SendVerificationResult {
  ok: boolean;
  deliveryMode: 'email' | 'preview';
  provider: 'resend' | 'smtp' | 'preview';
  expiresInMinutes: number;
  verificationToken?: string;
  previewCode?: string;
}

export interface VerifyCodeResult {
  ok: boolean;
  verified: boolean;
  verifiedEmail: string;
  verifiedAt: string;
}

export interface ReceiptEmailResult {
  ok: boolean;
  deliveryMode: 'email' | 'preview';
  provider: 'resend' | 'smtp' | 'preview';
  recipient: string;
  subject: string;
}

const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function isValidEmail(email?: string | null): boolean {
  if (!email) return false;
  return EMAIL_PATTERN.test(email.trim());
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const buffer = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) return false;
  let diff = 0;
  for (let i = 0; i < aHex.length; i++) {
    diff |= aHex.charCodeAt(i) ^ bHex.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(plain),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyPassword(plain: string, stored?: string): Promise<boolean> {
  if (!stored) return false;
  if (!stored.startsWith('pbkdf2$')) {
    return plain === stored;
  }
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const [, saltHex, expectedHashHex] = parts;
  if (!saltHex || !expectedHashHex) return false;

  const salt = hexToBytes(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(plain),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const actualHex = bytesToHex(new Uint8Array(derivedBits));
  return constantTimeEqualHex(actualHex, expectedHashHex);
}

async function parseApiJsonResponse(res: Response, fallbackError: string): Promise<Record<string, unknown>> {
  const rawText = await res.text().catch(() => '');
  let parsed: Record<string, unknown> = {};
  if (rawText) {
    try {
      const candidate = JSON.parse(rawText);
      if (candidate && typeof candidate === 'object') {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
  }
  if (!res.ok) {
    const serverMessage = typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error.trim() : '';
    throw new Error(serverMessage || `${fallbackError} (HTTP ${res.status})`);
  }
  return parsed;
}

export async function requestEmailVerificationCode(
  email: string,
  name?: string
): Promise<SendVerificationResult> {
  const res = await fetch('/api/customer/send-verification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), name: (name || 'Customer').trim() }),
  });
  const data = await parseApiJsonResponse(res, 'Failed to send verification code.');
  return data as unknown as SendVerificationResult;
}

export async function verifyEmailCode(
  email: string,
  code: string,
  verificationToken?: string
): Promise<VerifyCodeResult> {
  const res = await fetch('/api/customer/verify-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim(),
      code: code.trim(),
      verificationToken: verificationToken || undefined,
    }),
  });
  const data = await parseApiJsonResponse(res, 'Failed to verify email code.');
  return data as unknown as VerifyCodeResult;
}

export async function sendTransactionReceiptEmail({
  toEmail,
  customerName,
  eventType,
  order,
  previousStatus,
  latestUpdate,
}: {
  toEmail: string;
  customerName: string;
  eventType: ReceiptEmailEventType;
  order: Order;
  previousStatus?: string;
  latestUpdate?: { status?: string; timestamp?: string; note?: string };
}): Promise<ReceiptEmailResult> {
  const fallbackLatest =
    latestUpdate ||
    (Array.isArray(order.trackingUpdates) && order.trackingUpdates.length > 0
      ? order.trackingUpdates[order.trackingUpdates.length - 1]
      : undefined);

  const res = await fetch('/api/notifications/send-receipt-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      toEmail: toEmail.trim(),
      customerName,
      eventType,
      order: {
        id: order.id,
        trackingNumber: order.trackingNumber || order.id,
        date: order.date,
        time: order.time,
        status: order.status,
        previousStatus,
        paymentType: order.paymentType,
        paymentMethod: order.paymentMethod,
        deliveryMethod: order.deliveryMethod,
        deliveryStatus: order.deliveryStatus,
        selectedCourier: order.selectedCourier,
        estimatedCompletionDate: order.estimatedCompletionDate,
        latestUpdate: fallbackLatest
          ? {
              status: fallbackLatest.status,
              timestamp: fallbackLatest.timestamp,
              note: fallbackLatest.note,
            }
          : undefined,
        subtotal: order.subtotal,
        discount: order.discount,
        grandTotal: order.grandTotal,
        amountPaid: order.amountPaid,
        remainingBalance: order.remainingBalance,
        items: (order.items || []).map((item) => ({
          productName: item.product?.name || item.productName || 'Custom Print Item',
          quantity: item.quantity,
          subtotal: item.subtotal,
        })),
      },
    }),
  });
  const data = await parseApiJsonResponse(res, 'Failed to send receipt email notification.');
  return data as unknown as ReceiptEmailResult;
}

export function loadStoredCustomerAccounts(): CustomerAccountRecord[] {
  try {
    const raw = localStorage.getItem('jkm_customer_accounts_v2');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomerAccountRecord[]) : [];
  } catch {
    return [];
  }
}

export function resolveCustomerAccountForOrder(
  order: Pick<Order, 'customerName' | 'customerContact' | 'customerEmail'>,
  accountsList?: CustomerAccountRecord[]
): CustomerAccountRecord | null {
  const accounts = accountsList ?? loadStoredCustomerAccounts();
  if (!accounts.length) return null;

  const cleanEmail = order.customerEmail?.trim().toLowerCase();
  if (cleanEmail) {
    const byEmail = accounts.find((a) => a.email?.trim().toLowerCase() === cleanEmail);
    if (byEmail) return byEmail;
  }

  const orderPhone = order.customerContact?.trim();
  if (orderPhone && orderPhone !== 'N/A') {
    const byPhone = accounts.find(
      (a) => a.phone && a.phone !== 'N/A' && (orderPhone.includes(a.phone) || a.phone.includes(orderPhone))
    );
    if (byPhone) return byPhone;
  }

  const orderNameLower = order.customerName?.trim().toLowerCase();
  if (orderNameLower) {
    const byName = accounts.find((a) => {
      const accName = a.name?.trim().toLowerCase();
      return Boolean(accName && (accName === orderNameLower || accName.includes(orderNameLower) || orderNameLower.includes(accName)));
    });
    if (byName) return byName;
  }

  return null;
}

export function resolveCustomerRegisteredEmail(
  order: Pick<Order, 'customerName' | 'customerContact' | 'customerEmail'>,
  accountsList?: CustomerAccountRecord[]
): string | null {
  const account = resolveCustomerAccountForOrder(order, accountsList);
  if (account && account.emailNotificationsEnabled === false) {
    return null;
  }

  const ordEmail = order.customerEmail?.trim().toLowerCase();
  if (ordEmail && ordEmail !== 'guest@jkmprime.com' && isValidEmail(ordEmail)) {
    return ordEmail;
  }

  if (account) {
    const accEmail = account.email?.trim().toLowerCase();
    if (accEmail && accEmail !== 'guest@jkmprime.com' && isValidEmail(accEmail)) {
      return accEmail;
    }
  }

  return null;
}

function findNewlyAddedTrackingUpdate(
  prevOrder: Order | undefined,
  nextOrder: Order
): { status?: string; timestamp?: string; note?: string } | undefined {
  const nextList = Array.isArray(nextOrder.trackingUpdates) ? nextOrder.trackingUpdates : [];
  if (nextList.length === 0) return undefined;
  if (!prevOrder || !Array.isArray(prevOrder.trackingUpdates)) {
    return nextList[nextList.length - 1];
  }
  const prevKeys = new Set(
    prevOrder.trackingUpdates.map((u) => `${u.status || ''}|${u.timestamp || ''}|${u.note || ''}`)
  );
  const added = nextList.find(
    (u) => !prevKeys.has(`${u.status || ''}|${u.timestamp || ''}|${u.note || ''}`)
  );
  return added || nextList[nextList.length - 1];
}

export function detectOrderEmailEvent(
  prevOrder: Order | undefined,
  nextOrder: Order
): {
  eventType: ReceiptEmailEventType;
  latestUpdate?: { status?: string; timestamp?: string; note?: string };
} | null {
  if (!prevOrder) {
    return {
      eventType: 'order_created',
      latestUpdate: findNewlyAddedTrackingUpdate(undefined, nextOrder),
    };
  }

  const statusChanged = prevOrder.status !== nextOrder.status;
  const trackingChanged =
    JSON.stringify(prevOrder.trackingUpdates || []) !== JSON.stringify(nextOrder.trackingUpdates || []);
  const deliveryChanged =
    prevOrder.deliveryStatus !== nextOrder.deliveryStatus ||
    prevOrder.estimatedCompletionDate !== nextOrder.estimatedCompletionDate ||
    prevOrder.dateShipped !== nextOrder.dateShipped;

  if (statusChanged || trackingChanged || deliveryChanged) {
    return {
      eventType: 'status_updated',
      latestUpdate: findNewlyAddedTrackingUpdate(prevOrder, nextOrder),
    };
  }

  const paymentChanged =
    prevOrder.remainingBalance !== nextOrder.remainingBalance ||
    prevOrder.amountPaid !== nextOrder.amountPaid ||
    prevOrder.paymentType !== nextOrder.paymentType ||
    JSON.stringify(prevOrder.paymentSubmissions || []) !== JSON.stringify(nextOrder.paymentSubmissions || []);

  if (paymentChanged) {
    return {
      eventType: 'payment_updated',
      latestUpdate: findNewlyAddedTrackingUpdate(prevOrder, nextOrder),
    };
  }

  return null;
}

export function notifyOrderUpdateByEmail({
  prevOrder,
  nextOrder,
  onResult,
  onError,
}: {
  prevOrder?: Order;
  nextOrder: Order;
  onResult?: (res: ReceiptEmailResult, eventType: ReceiptEmailEventType) => void;
  onError?: (message: string, eventType: ReceiptEmailEventType) => void;
}): void {
  const detected = detectOrderEmailEvent(prevOrder, nextOrder);
  if (!detected) return;

  const recipientEmail = resolveCustomerRegisteredEmail(nextOrder);
  if (!recipientEmail) return;

  void sendTransactionReceiptEmail({
    toEmail: recipientEmail,
    customerName: nextOrder.customerName,
    eventType: detected.eventType,
    order: nextOrder,
    previousStatus: prevOrder?.status,
    latestUpdate: detected.latestUpdate,
  })
    .then((res) => {
      onResult?.(res, detected.eventType);
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unable to send order email update.';
      onError?.(msg, detected.eventType);
    });
}

