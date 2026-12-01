import type { ApiRequest, ApiResponse } from '../_lib/emailService';
import { handleSendVerificationRequest } from '../_lib/emailService';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  await handleSendVerificationRequest(req, res);
}
