import type { ApiRequest, ApiResponse } from './_lib/emailService';
import { handleDownloadProxyRequest } from './_lib/downloadProxy';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  await handleDownloadProxyRequest(req, res);
}
