export function getManilaClockSnapshot(now: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const pick = (type: string, fallback: string) =>
    parts.find((p) => p.type === type)?.value || fallback;

  const year = Number(pick('year', '2026'));
  const month = Number(pick('month', '01'));
  const day = Number(pick('day', '01'));
  const rawHour = Number(pick('hour', '00'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick('minute', '00'));
  const second = Number(pick('second', '00'));

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonthDate = new Date(Date.UTC(year, month - 2, 1));
  const prevYear = prevMonthDate.getUTCFullYear();
  const prevMonth = prevMonthDate.getUTCMonth() + 1;
  const lastCompletedPeriodKey = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
  const lastCompletedClosingDate = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(
    new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate()
  ).padStart(2, '0')}`;

  return {
    timezone: 'Asia/Manila',
    year,
    month,
    day,
    hour,
    minute,
    second,
    daysInMonth,
    isLastDayOfMonth: day === daysInMonth,
    isMonthEndWindow: day === daysInMonth && hour === 23 && minute >= 50,
    currentDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    currentPeriodKey: `${year}-${String(month).padStart(2, '0')}`,
    currentMonthClosingDate: `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`,
    lastCompletedPeriodKey,
    lastCompletedClosingDate,
    checkedAtIso: now.toISOString(),
  };
}
