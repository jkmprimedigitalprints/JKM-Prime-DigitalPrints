import type { ApiRequest, ApiResponse } from '../_lib/emailService.js';
import { getEmailProviderInfo, verifyEmailTransport } from '../_lib/emailService.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const info = getEmailProviderInfo();
  if (req.query?.verify === '1') {
    const check = await verifyEmailTransport();
    res.status(200).json({
      ok: true,
      ...info,
      connectionCheck: check,
    });
    return;
  }
  res.status(200).json({
    ok: true,
    ...info,
  });
}
