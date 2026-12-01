import type { ApiRequest, ApiResponse } from '../_lib/emailService.js';
import { handleVerifyCodeRequest } from '../_lib/emailService.js';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  try {
    handleVerifyCodeRequest(req, res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected code verification server failure.';
    res.status(500).json({ error: message });
  }
}
