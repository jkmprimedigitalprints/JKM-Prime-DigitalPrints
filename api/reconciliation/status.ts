import type { ApiRequest, ApiResponse } from '../_lib/emailService.js';
import { getManilaClockSnapshot } from '../_lib/reconciliationClock.js';

export default function handler(req: ApiRequest, res: ApiResponse): void {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const snapshot = getManilaClockSnapshot();
  res.status(200).json({
    ok: true,
    schedule: 'Monthly on last day of month at 23:55 Asia/Manila (plus catch-up on completed periods)',
    nonDestructive: true,
    ...snapshot,
    lastBackgroundCheckAt: snapshot.checkedAtIso,
  });
}
