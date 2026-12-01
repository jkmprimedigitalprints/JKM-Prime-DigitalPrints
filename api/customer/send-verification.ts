import type { ApiRequest, ApiResponse } from '../_lib/emailService.js';
import { handleSendVerificationRequest } from '../_lib/emailService.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  try {
    await handleSendVerificationRequest(req, res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected verification server failure.';
    res.status(500).json({ error: message });
  }
}
