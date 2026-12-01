import type { ApiRequest, ApiResponse } from '../_lib/emailService';
import { getManilaClockSnapshot } from '../_lib/reconciliationClock';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const snapshot = getManilaClockSnapshot();
  res.status(200).json({
    ok: true,
    triggeredAt: snapshot.checkedAtIso,
    ...snapshot,
  });
}
