import type { ApiRequest, ApiResponse } from '../_lib/emailService.js';
import { handleSendReceiptEmailRequest } from '../_lib/emailService.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  try {
    await handleSendReceiptEmailRequest(req, res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected receipt email server failure.';
    res.status(500).json({ error: message });
  }
}
