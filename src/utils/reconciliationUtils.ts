/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Expense, MonthlyReconciliationArchive, Order } from '../types';

export const MANILA_TIMEZONE = 'Asia/Manila';

export interface ManilaDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dateString: string; // YYYY-MM-DD
  periodKey: string; // YYYY-MM
  timeString: string; // HH:MM:SS
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Extract exact calendar and clock components in Asia/Manila (UTC+8).
 */
export function getManilaDateParts(date: Date = new Date()): ManilaDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: MANILA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const pick = (type: string, fallback: string) =>
    parts.find((p) => p.type === type)?.value || fallback;

  const year = Number(pick('year', '2026'));
  const month = Number(pick('month', '01'));
  const day = Number(pick('day', '01'));
  const rawHour = Number(pick('hour', '00'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick('minute', '00'));
  const second = Number(pick('second', '00'));

  const monthPad = String(month).padStart(2, '0');
  const dayPad = String(day).padStart(2, '0');
  const hourPad = String(hour).padStart(2, '0');
  const minPad = String(minute).padStart(2, '0');
  const secPad = String(second).padStart(2, '0');

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateString: `${year}-${monthPad}-${dayPad}`,
    periodKey: `${year}-${monthPad}`,
    timeString: `${hourPad}:${minPad}:${secPad}`,
  };
}

/**
 * Returns the exact number of calendar days in a given year/month, handling leap years.
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Returns YYYY-MM-DD for the exact final day of the specified period (YYYY-MM).
 */
export function getLastDayOfPeriod(periodKey: string): string {
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) {
    return `${periodKey}-28`;
  }
  const lastDay = getDaysInMonth(year, month);
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Formats YYYY-MM as "Month Year" (e.g., "2026-05" -> "May 2026").
 */
export function formatPeriodLabel(periodKey: string): string {
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) return periodKey;
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function extractPeriodKey(dateStr: string | undefined): string | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})/.exec(trimmed);
  if (match) {
    return `${match[1]}-${match[2]}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getManilaDateParts(parsed).periodKey;
  }
  return null;
}

export function isMaintenanceExpense(expense: Expense): boolean {
  return (expense.category || '').toLowerCase().includes('maintenance');
}

export function isCancelledOrder(order: Order): boolean {
  return (order.status || '').toLowerCase() === 'cancelled';
}

/**
 * Builds a complete, non-destructive MonthlyReconciliationArchive record for a period (YYYY-MM).
 * Preserves all underlying orders & expenses in Firestore.
 */
export function buildMonthlyArchiveRecord(params: {
  periodKey: string;
  orders: Order[];
  expenses: Expense[];
  closedBy: string;
  triggerMode: 'auto' | 'manual';
}): MonthlyReconciliationArchive {
  const { periodKey, orders, expenses, closedBy, triggerMode } = params;
  const [yearStr, monthStr] = periodKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  const periodOrders = orders.filter(
    (o) => !isCancelledOrder(o) && extractPeriodKey(o.date) === periodKey
  );
  const periodExpenses = expenses.filter(
    (e) => extractPeriodKey(e.date) === periodKey
  );

  const totalSales = Math.round(
    periodOrders.reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0) * 100
  ) / 100;

  const totalMaintenanceExpenses = Math.round(
    periodExpenses
      .filter(isMaintenanceExpense)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0) * 100
  ) / 100;

  const totalGeneralExpenses = Math.round(
    periodExpenses
      .filter((e) => !isMaintenanceExpense(e))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0) * 100
  ) / 100;

  const totalExpenses = Math.round((totalGeneralExpenses + totalMaintenanceExpenses) * 100) / 100;
  const netProfit = Math.max(0, Math.round((totalSales - totalGeneralExpenses) * 100) / 100);

  const shareMark = Math.round(netProfit * 0.3 * 100) / 100;
  const shareKaye = Math.round(netProfit * 0.3 * 100) / 100;
  const shareJobelle = Math.round(netProfit * 0.3 * 100) / 100;
  const shareMaintenance = Math.round((netProfit * 0.1 - totalMaintenanceExpenses) * 100) / 100;

  return {
    id: periodKey,
    periodKey,
    month,
    year,
    monthYear: formatPeriodLabel(periodKey),
    totalSales,
    totalGeneralExpenses,
    totalMaintenanceExpenses,
    totalExpenses,
    netProfit,
    shareMark,
    shareKaye,
    shareJobelle,
    shareMaintenance,
    orderCount: periodOrders.length,
    expenseCount: periodExpenses.length,
    closingDate: getLastDayOfPeriod(periodKey),
    archivedAt: new Date().toISOString(),
    closedBy,
    status: 'Closed',
    triggerMode,
    adjustments: [],
  };
}

/**
 * Returns sorted list of completed historical periods (`YYYY-MM < currentManilaPeriod`)
 * that have transactions (`orders` or `expenses`) and have not yet been archived.
 */
export function getCompletedUnclosedPeriods(
  orders: Order[],
  expenses: Expense[],
  existingArchives: MonthlyReconciliationArchive[],
  now: Date = new Date()
): string[] {
  const { periodKey: currentPeriod } = getManilaDateParts(now);
  const archivedSet = new Set(existingArchives.map((a) => a.periodKey || a.id));
  const candidatePeriods = new Set<string>();

  for (const order of orders) {
    if (isCancelledOrder(order)) continue;
    const period = extractPeriodKey(order.date);
    if (period && period < currentPeriod && !archivedSet.has(period)) {
      candidatePeriods.add(period);
    }
  }

  for (const expense of expenses) {
    const period = extractPeriodKey(expense.date);
    if (period && period < currentPeriod && !archivedSet.has(period)) {
      candidatePeriods.add(period);
    }
  }

  return Array.from(candidatePeriods).sort();
}

export function formatPHP(amount: number): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return `₱${value.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
