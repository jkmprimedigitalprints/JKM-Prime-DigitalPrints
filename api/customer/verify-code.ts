import type { ApiRequest, ApiResponse } from '../_lib/emailService';
import { handleVerifyCodeRequest } from '../_lib/emailService';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }
  handleVerifyCodeRequest(req, res);
}
