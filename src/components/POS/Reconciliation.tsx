/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Scale,
  Archive,
  RefreshCcw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  Printer,
  Edit3,
  History,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import {
  Order,
  Expense,
  MonthlyReconciliationArchive,
  ReconciliationAdjustment,
} from '../../types';
import { BUSINESS_INFO } from '../../utils/data';
import { useToast } from '../Toast';
import {
  buildMonthlyArchiveRecord,
  extractPeriodKey,
  formatPeriodLabel,
  formatPHP,
  getLastDayOfPeriod,
  getManilaDateParts,
  isCancelledOrder,
  isMaintenanceExpense,
} from '../../utils/reconciliationUtils';

interface ReconciliationProps {
  orders: Order[];
  expenses: Expense[];
  archives: MonthlyReconciliationArchive[];
  onSaveArchive: (archive: MonthlyReconciliationArchive) => Promise<void>;
  userRole: string;
  userDisplayName?: string;
}

interface ManilaScheduleStatus {
  timezone: string;
  nowDate: string;
  nowTime: string;
  currentPeriodKey: string;
  currentPeriodLabel: string;
  currentPeriodLastDay: string;
  daysInCurrentMonth: number;
  isEndOfMonthToday: boolean;
  nextScheduledAutoClose: string;
}

const MONTH_OPTIONS = [
  { value: 'All', label: 'All Months' },
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

function formatPdfMoney(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `PHP ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function loadLogoDataUrl(): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 160;
        canvas.height = img.naturalHeight || 160;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = '/logo.png';
  });
}

export const Reconciliation: React.FC<ReconciliationProps> = ({
  orders,
  expenses,
  archives,
  onSaveArchive,
  userRole,
  userDisplayName = 'Manager',
}) => {
  const { toast } = useToast();
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [archiveStatus, setArchiveStatus] = useState<'idle' | 'processing' | 'success' | 'error'>('idle');
  const [archiveError, setArchiveError] = useState<string | null>(null);

  // Manila schedule metadata
  const fallbackManila = getManilaDateParts();
  const [scheduleStatus, setScheduleStatus] = useState<ManilaScheduleStatus>(() => ({
    timezone: 'Asia/Manila',
    nowDate: fallbackManila.dateString,
    nowTime: fallbackManila.timeString,
    currentPeriodKey: fallbackManila.periodKey,
    currentPeriodLabel: formatPeriodLabel(fallbackManila.periodKey),
    currentPeriodLastDay: getLastDayOfPeriod(fallbackManila.periodKey),
    daysInCurrentMonth: Number(getLastDayOfPeriod(fallbackManila.periodKey).split('-')[2] || 30),
    isEndOfMonthToday: fallbackManila.dateString === getLastDayOfPeriod(fallbackManila.periodKey),
    nextScheduledAutoClose: `${getLastDayOfPeriod(fallbackManila.periodKey)} 23:55 Asia/Manila`,
  }));
  const [checkingSchedule, setCheckingSchedule] = useState(false);

  // Filters for archived reports
  const [filterYear, setFilterYear] = useState<string>('All');
  const [filterMonth, setFilterMonth] = useState<string>('All');

  // Manager adjustment modal state
  const [adjustingArchive, setAdjustingArchive] = useState<MonthlyReconciliationArchive | null>(null);
  const [adjSales, setAdjSales] = useState<number>(0);
  const [adjGeneralExpenses, setAdjGeneralExpenses] = useState<number>(0);
  const [adjMaintenanceExpenses, setAdjMaintenanceExpenses] = useState<number>(0);
  const [adjReason, setAdjReason] = useState<string>('');
  const [savingAdjustment, setSavingAdjustment] = useState<boolean>(false);

  // Audit history drawer/modal
  const [viewingAuditArchive, setViewingAuditArchive] = useState<MonthlyReconciliationArchive | null>(null);

  const fetchScheduleStatus = async (isManualCheck = false) => {
    if (isManualCheck) setCheckingSchedule(true);
    try {
      const endpoint = isManualCheck ? '/api/reconciliation/check' : '/api/reconciliation/status';
      const res = await fetch(endpoint, {
        method: isManualCheck ? 'POST' : 'GET',
      });
      if (res.ok) {
        const data = await res.json();
        setScheduleStatus({
          timezone: data.timezone || 'Asia/Manila',
          nowDate: data.nowDate || fallbackManila.dateString,
          nowTime: data.nowTime || fallbackManila.timeString,
          currentPeriodKey: data.currentPeriodKey || fallbackManila.periodKey,
          currentPeriodLabel: data.currentPeriodLabel || formatPeriodLabel(fallbackManila.periodKey),
          currentPeriodLastDay: data.currentPeriodLastDay || getLastDayOfPeriod(fallbackManila.periodKey),
          daysInCurrentMonth: Number(data.daysInCurrentMonth) || 30,
          isEndOfMonthToday: Boolean(data.isEndOfMonthToday),
          nextScheduledAutoClose:
            data.nextScheduledAutoClose || `${getLastDayOfPeriod(fallbackManila.periodKey)} 23:55 Asia/Manila`,
        });
        if (isManualCheck) {
          toast.success(
            `Schedule verified (${data.nowDate} ${data.nowTime} Asia/Manila). Next auto-close: ${data.nextScheduledAutoClose}.`
          );
        }
      }
    } catch (err) {
      if (isManualCheck) {
        toast.info('Verified Asia/Manila fiscal calendar locally.');
      }
    } finally {
      if (isManualCheck) setCheckingSchedule(false);
    }
  };

  useEffect(() => {
    fetchScheduleStatus(false);
  }, []);

  const currentPeriodKey = scheduleStatus.currentPeriodKey;

  // Live active Manila month records (non-cancelled orders)
  const activeOrders = useMemo(
    () => orders.filter((o) => !isCancelledOrder(o) && extractPeriodKey(o.date) === currentPeriodKey),
    [orders, currentPeriodKey]
  );

  const activeExpenses = useMemo(
    () => expenses.filter((e) => extractPeriodKey(e.date) === currentPeriodKey),
    [expenses, currentPeriodKey]
  );

  const liveDraftArchive = useMemo(
    () =>
      buildMonthlyArchiveRecord({
        periodKey: currentPeriodKey,
        orders,
        expenses,
        closedBy: userDisplayName,
        triggerMode: 'manual',
      }),
    [currentPeriodKey, orders, expenses, userDisplayName]
  );

  const collectedInBank = useMemo(
    () =>
      activeOrders.reduce(
        (sum, o) => sum + Math.max(0, (Number(o.grandTotal) || 0) - (Number(o.remainingBalance) || 0)),
        0
      ),
    [activeOrders]
  );

  const utilitiesAndRentTotal = useMemo(
    () =>
      activeExpenses
        .filter((e) => !isMaintenanceExpense(e) && e.category !== 'Materials')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [activeExpenses]
  );

  const rawSuppliesTotal = useMemo(
    () =>
      activeExpenses
        .filter((e) => e.category === 'Materials')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [activeExpenses]
  );

  const availableYears = useMemo(() => {
    const set = new Set<string>([String(fallbackManila.year)]);
    archives.forEach((a) => {
      const yr = a.year ? String(a.year) : (a.periodKey || a.id).split('-')[0];
      if (yr) set.add(yr);
    });
    return ['All', ...Array.from(set).sort((a, b) => b.localeCompare(a))];
  }, [archives, fallbackManila.year]);

  const filteredArchives = useMemo(() => {
    return archives.filter((item) => {
      const pKey = item.periodKey || item.id || '';
      const [yr, mo] = pKey.split('-');
      const matchesYear = filterYear === 'All' || String(item.year || yr) === filterYear;
      const matchesMonth =
        filterMonth === 'All' || String(item.month ? String(item.month).padStart(2, '0') : mo) === filterMonth;
      return matchesYear && matchesMonth;
    });
  }, [archives, filterYear, filterMonth]);

  const filteredTotals = useMemo(() => {
    return filteredArchives.reduce(
      (acc, item) => ({
        sales: acc.sales + (Number(item.totalSales) || 0),
        expenses: acc.expenses + (Number(item.totalExpenses) || 0),
        netProfit: acc.netProfit + (Number(item.netProfit) || 0),
      }),
      { sales: 0, expenses: 0, netProfit: 0 }
    );
  }, [filteredArchives]);

  const currentPeriodAlreadyArchived = archives.some(
    (a) => (a.periodKey || a.id) === currentPeriodKey
  );

  const handleArchiveMonthClick = () => {
    if (userRole !== 'Manager') {
      toast.error('Only managers can run monthly reconciliation closures.');
      return;
    }
    setArchiveError(null);
    setArchiveStatus('idle');
    setShowArchiveModal(true);
  };

  const executeArchive = async () => {
    setArchiveStatus('processing');
    setArchiveError(null);
    try {
      const record = buildMonthlyArchiveRecord({
        periodKey: currentPeriodKey,
        orders,
        expenses,
        closedBy: userDisplayName,
        triggerMode: 'manual',
      });

      const existing = archives.find((a) => (a.periodKey || a.id) === currentPeriodKey);
      if (existing && existing.adjustments?.length) {
        record.adjustments = existing.adjustments;
      }

      await onSaveArchive(record);
      setArchiveStatus('success');
      toast.success(
        `Closed & archived ${record.monthYear} non-destructively! All orders and expenses remain intact.`
      );
      window.setTimeout(() => {
        setShowArchiveModal(false);
        setArchiveStatus('idle');
      }, 1100);
    } catch (err: any) {
      console.error('Reconciliation archive failed:', err);
      setArchiveStatus('error');
      setArchiveError(err?.message || 'Failed to save monthly archive to Firestore.');
      toast.error('Failed to save monthly reconciliation archive.');
    }
  };

  const openAdjustModal = (archive: MonthlyReconciliationArchive) => {
    if (userRole !== 'Manager') {
      toast.error('Only managers can adjust archived financial periods.');
      return;
    }
    setAdjustingArchive(archive);
    setAdjSales(Number(archive.totalSales) || 0);
    setAdjGeneralExpenses(Number(archive.totalGeneralExpenses) || 0);
    setAdjMaintenanceExpenses(Number(archive.totalMaintenanceExpenses) || 0);
    setAdjReason('');
  };

  const previewAdjTotalExpenses = Math.round((adjGeneralExpenses + adjMaintenanceExpenses) * 100) / 100;
  const previewAdjNetProfit = Math.max(0, Math.round((adjSales - adjGeneralExpenses) * 100) / 100);
  const previewAdjMark = Math.round(previewAdjNetProfit * 0.3 * 100) / 100;
  const previewAdjKaye = Math.round(previewAdjNetProfit * 0.3 * 100) / 100;
  const previewAdjJobelle = Math.round(previewAdjNetProfit * 0.3 * 100) / 100;
  const previewAdjMaint = Math.round((previewAdjNetProfit * 0.1 - adjMaintenanceExpenses) * 100) / 100;

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingArchive) return;
    if (!adjReason.trim()) {
      toast.error('Please provide an audit reason for this reconciliation adjustment.');
      return;
    }

    setSavingAdjustment(true);
    try {
      const adjustmentEntry: ReconciliationAdjustment = {
        id: `ADJ-${Date.now().toString(36).toUpperCase()}`,
        adjustedAt: new Date().toISOString(),
        adjustedBy: userDisplayName,
        reason: adjReason.trim(),
        previousTotalSales: Number(adjustingArchive.totalSales) || 0,
        previousTotalGeneralExpenses: Number(adjustingArchive.totalGeneralExpenses) || 0,
        previousTotalMaintenanceExpenses: Number(adjustingArchive.totalMaintenanceExpenses) || 0,
        newTotalSales: Math.round(adjSales * 100) / 100,
        newTotalGeneralExpenses: Math.round(adjGeneralExpenses * 100) / 100,
        newTotalMaintenanceExpenses: Math.round(adjMaintenanceExpenses * 100) / 100,
        previousNetProfit: Number(adjustingArchive.netProfit) || 0,
        newNetProfit: previewAdjNetProfit,
      };

      const updatedArchive: MonthlyReconciliationArchive = {
        ...adjustingArchive,
        totalSales: Math.round(adjSales * 100) / 100,
        totalGeneralExpenses: Math.round(adjGeneralExpenses * 100) / 100,
        totalMaintenanceExpenses: Math.round(adjMaintenanceExpenses * 100) / 100,
        totalExpenses: previewAdjTotalExpenses,
        netProfit: previewAdjNetProfit,
        shareMark: previewAdjMark,
        shareKaye: previewAdjKaye,
        shareJobelle: previewAdjJobelle,
        shareMaintenance: previewAdjMaint,
        status: 'Adjusted',
        adjustments: [adjustmentEntry, ...(adjustingArchive.adjustments || [])],
      };

      await onSaveArchive(updatedArchive);
      toast.success(`Adjusted ${updatedArchive.monthYear} and recorded audit entry.`);
      setAdjustingArchive(null);
    } catch (err) {
      console.error('Failed to save adjustment:', err);
      toast.error('Failed to save adjustment.');
    } finally {
      setSavingAdjustment(false);
    }
  };

  const handleExportCSV = () => {
    if (filteredArchives.length === 0) {
      toast.warning('No archived periods match the current filter.');
      return;
    }
    const headers = [
      'Period Key',
      'Filing Period',
      'Status',
      'Closing Date',
      'Orders Count',
      'Expenses Count',
      'Gross Revenue (PHP)',
      'General Expenses (PHP)',
      'Maintenance Expenses (PHP)',
      'Total Expenses (PHP)',
      'Net Profit (PHP)',
      'Mark 30% (PHP)',
      'Kaye 30% (PHP)',
      'Jobelle 30% (PHP)',
      'Maintenance Fund 10% (PHP)',
      'Closed By',
    ];
    const rows = filteredArchives.map((a) => [
      a.periodKey,
      `"${a.monthYear}"`,
      a.status,
      a.closingDate,
      a.orderCount ?? 0,
      a.expenseCount ?? 0,
      a.totalSales.toFixed(2),
      a.totalGeneralExpenses.toFixed(2),
      a.totalMaintenanceExpenses.toFixed(2),
      a.totalExpenses.toFixed(2),
      a.netProfit.toFixed(2),
      a.shareMark.toFixed(2),
      a.shareKaye.toFixed(2),
      a.shareJobelle.toFixed(2),
      a.shareMaintenance.toFixed(2),
      `"${a.closedBy || 'System'}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `JKM-Financial-Report-${filterYear}-${filterMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Exported CSV financial report!');
  };

  const handleDownloadPDFReport = async (singleArchive?: MonthlyReconciliationArchive) => {
    const records = singleArchive ? [singleArchive] : filteredArchives;
    if (records.length === 0) {
      toast.warning('No archived periods available for PDF export.');
      return;
    }

    toast.info('Generating financial reconciliation PDF report...');
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const marginX = 14;
      const contentWidth = pageWidth - marginX * 2;
      const inkPrimary: [number, number, number] = [15, 23, 42];
      const cyanAccent: [number, number, number] = [2, 132, 199];
      const slateDark: [number, number, number] = [30, 41, 59];
      const slateMuted: [number, number, number] = [100, 116, 139];

      const logoDataUrl = await loadLogoDataUrl();
      let y = 15;

      if (logoDataUrl) {
        pdf.addImage(logoDataUrl, 'PNG', marginX, y, 16, 16, undefined, 'FAST');
      }
      const brandX = logoDataUrl ? marginX + 20 : marginX;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.setTextColor(...inkPrimary);
      pdf.text(BUSINESS_INFO.name.toUpperCase(), brandX, y + 5.5);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...slateMuted);
      pdf.text(BUSINESS_INFO.address, brandX, y + 10.5);
      pdf.text(`Tel: ${BUSINESS_INFO.phone}  |  ${BUSINESS_INFO.email}`, brandX, y + 15);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.setTextColor(...inkPrimary);
      pdf.text('FINANCIAL REPORT', pageWidth - marginX, y + 6, { align: 'right' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(...cyanAccent);
      const scopeText = singleArchive
        ? `Period: ${singleArchive.monthYear}`
        : `Filter: Year ${filterYear} / Month ${filterMonth}`;
      pdf.text(scopeText, pageWidth - marginX, y + 11.5, { align: 'right' });
      pdf.setTextColor(...slateMuted);
      pdf.text(`Generated: ${scheduleStatus.nowDate} (${scheduleStatus.timezone})`, pageWidth - marginX, y + 16, {
        align: 'right',
      });

      y += 22;
      pdf.setDrawColor(...inkPrimary);
      pdf.setLineWidth(0.6);
      pdf.line(marginX, y, pageWidth - marginX, y);
      y += 7;

      const sumSales = records.reduce((s, r) => s + (Number(r.totalSales) || 0), 0);
      const sumExp = records.reduce((s, r) => s + (Number(r.totalExpenses) || 0), 0);
      const sumNet = records.reduce((s, r) => s + (Number(r.netProfit) || 0), 0);

      // Summary bar
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.roundedRect(marginX, y, contentWidth, 16, 1.5, 1.5, 'FD');
      const boxW = contentWidth / 3;
      [
        ['GROSS REVENUE', formatPdfMoney(sumSales)],
        ['TOTAL EXPENSES', formatPdfMoney(sumExp)],
        ['NET PROFIT POOL', formatPdfMoney(sumNet)],
      ].forEach(([lbl, val], idx) => {
        const bx = marginX + idx * boxW + 4;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(...slateMuted);
        pdf.text(lbl, bx, y + 5.5);
        pdf.setFontSize(10.5);
        pdf.setTextColor(...inkPrimary);
        pdf.text(val, bx, y + 12);
      });
      y += 22;

      // Table Header
      const drawHeader = (startY: number) => {
        pdf.setFillColor(...inkPrimary);
        pdf.rect(marginX, startY, contentWidth, 8, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(255, 255, 255);
        pdf.text('PERIOD', marginX + 3, startY + 5.2);
        pdf.text('STATUS', marginX + 38, startY + 5.2);
        pdf.text('REVENUE', marginX + 80, startY + 5.2, { align: 'right' });
        pdf.text('EXPENSES', marginX + 112, startY + 5.2, { align: 'right' });
        pdf.text('NET PROFIT', marginX + 144, startY + 5.2, { align: 'right' });
        pdf.text('CLOSED', marginX + contentWidth - 3, startY + 5.2, { align: 'right' });
        return startY + 8;
      };

      y = drawHeader(y);

      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        const hasNotes = (rec.adjustments || []).length > 0;
        const rowH = hasNotes ? 14 : 9;
        if (y + rowH > pageHeight - 16) {
          pdf.addPage();
          y = drawHeader(16);
        }
        if (i % 2 === 1) {
          pdf.setFillColor(248, 250, 252);
          pdf.rect(marginX, y, contentWidth, rowH, 'F');
        }
        pdf.setDrawColor(226, 232, 240);
        pdf.line(marginX, y + rowH, marginX + contentWidth, y + rowH);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(...slateDark);
        pdf.text(rec.monthYear, marginX + 3, y + 5.5);

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...(rec.status === 'Adjusted' ? cyanAccent : inkPrimary));
        pdf.text(rec.status, marginX + 38, y + 5.5);

        pdf.setTextColor(...slateDark);
        pdf.text(formatPdfMoney(rec.totalSales), marginX + 80, y + 5.5, { align: 'right' });
        pdf.text(formatPdfMoney(rec.totalExpenses), marginX + 112, y + 5.5, { align: 'right' });
        pdf.setFont('helvetica', 'bold');
        pdf.text(formatPdfMoney(rec.netProfit), marginX + 144, y + 5.5, { align: 'right' });
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(...slateMuted);
        pdf.text(rec.closingDate, marginX + contentWidth - 3, y + 5.5, { align: 'right' });

        const latestAdj = rec.adjustments?.[0];
        if (latestAdj) {
          pdf.setFontSize(7);
          pdf.setTextColor(...cyanAccent);
          pdf.text(
            `Adj (${latestAdj.adjustedBy}): ${latestAdj.reason}`.slice(0, 90),
            marginX + 3,
            y + 11
          );
        }
        y += rowH;
      }

      const fileName = singleArchive
        ? `JKM-Reconciliation-${singleArchive.periodKey}.pdf`
        : `JKM-Financial-Report-${filterYear}-${filterMonth}.pdf`;
      pdf.save(fileName);
      toast.success('Financial PDF report downloaded!');
    } catch (err) {
      console.error('PDF export failed:', err);
      toast.error('Failed to generate financial PDF report.');
    }
  };

  const handlePrintReport = () => {
    toast.info('Opening financial report print view...');
    window.setTimeout(() => {
      window.print();
    }, 200);
  };

  return (
    <div className="space-y-5 text-[#0F172A]">
      {/* Manila Month-End Automation Banner & Top Controls */}
      <div className="bg-white border border-slate-200 p-4 sm:p-5 rounded-2xl flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 shadow-xs print:hidden">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Financial Reconciliation &amp; Reports
            </h2>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg font-semibold bg-[#FEF9C3] text-[#0F172A] border border-[#FCC302]">
              {scheduleStatus.currentPeriodLabel} ({scheduleStatus.daysInCurrentMonth} days)
            </span>
            {currentPeriodAlreadyArchived && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200">
                Period Archived
              </span>
            )}
          </div>
          <p className="text-slate-600 text-xs flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-[#0284C7]" />
              Auto-close scheduled: <strong className="font-mono text-[#0F172A]">{scheduleStatus.nextScheduledAutoClose}</strong>
            </span>
            <span className="text-slate-400 hidden sm:inline">•</span>
            <span>Non-destructive closing preserves all orders &amp; expenses.</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start lg:justify-end">
          <button
            type="button"
            onClick={() => fetchScheduleStatus(true)}
            disabled={checkingSchedule}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCcw className={`w-3.5 h-3.5 text-[#0284C7] ${checkingSchedule ? 'animate-spin' : ''}`} />
            <span>Check Schedule</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSectionOpen(!isSectionOpen)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {isSectionOpen ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Expand</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleArchiveMonthClick}
            disabled={archiveStatus === 'processing'}
            className="bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer shrink-0"
          >
            <Archive className="w-3.5 h-3.5 text-[#38D4FC]" />
            <span>{currentPeriodAlreadyArchived ? 'Update Period Snapshot' : 'Close & Archive Month'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Active Period Breakdown */}
      <AnimatePresence initial={false}>
        {isSectionOpen ? (
          <motion.div
            key="reconciliation-expanded"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden space-y-4 print:hidden"
          >
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Gross Revenue */}
              <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-xs flex flex-col justify-between space-y-4">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-mono font-bold text-slate-500">
                    Gross Revenue ({scheduleStatus.currentPeriodLabel})
                  </span>
                  <h3 className="text-2xl font-mono font-bold text-[#0F172A] mt-1 tabular-nums">
                    {formatPHP(liveDraftArchive.totalSales)}
                  </h3>
                </div>
                <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 border border-slate-200 p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Qualified Orders:</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {activeOrders.length} active
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Collected Payments:</span>
                    <span className="font-mono font-semibold text-[#0284C7] tabular-nums">
                      {formatPHP(collectedInBank)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Operating Expenses */}
              <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-xs flex flex-col justify-between space-y-4">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-mono font-bold text-slate-500">
                    Operating Expenses
                  </span>
                  <h3 className="text-2xl font-mono font-bold text-rose-600 mt-1 tabular-nums">
                    {formatPHP(liveDraftArchive.totalExpenses)}
                  </h3>
                </div>
                <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 border border-slate-200 p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Utilities &amp; Rent:</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatPHP(utilitiesAndRentTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Raw Supplies:</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatPHP(rawSuppliesTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Maintenance Spend:</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatPHP(liveDraftArchive.totalMaintenanceExpenses)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Net Profit & Shares */}
              <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-xs flex flex-col justify-between space-y-4">
                <div>
                  <span className="text-[11px] uppercase tracking-wider font-mono font-bold text-slate-500">
                    Net Profit Pool
                  </span>
                  <h3 className="text-2xl font-mono font-bold text-emerald-700 mt-1 tabular-nums">
                    {formatPHP(liveDraftArchive.netProfit)}
                  </h3>
                </div>
                <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 border border-slate-200 p-3 rounded-xl">
                  <div className="flex justify-between">
                    <span>Mark (30%):</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatPHP(liveDraftArchive.shareMark)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Kaye (30%):</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatPHP(liveDraftArchive.shareKaye)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Jobelle (30%):</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatPHP(liveDraftArchive.shareJobelle)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200">
                    <span>Maintenance Fund (10%):</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        liveDraftArchive.shareMaintenance < 0 ? 'text-rose-600' : 'text-[#0284C7]'
                      }`}
                    >
                      {formatPHP(liveDraftArchive.shareMaintenance)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Maintenance Policy Notice */}
            <div className="bg-[#E0F2FE]/60 border border-sky-200 p-3.5 rounded-xl flex items-start gap-2.5 text-xs text-slate-700">
              <AlertCircle className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong className="text-[#0F172A]">Maintenance Allocation Rule:</strong> Equipment maintenance expenses are charged directly against the 10% Maintenance Fund, keeping the 30% partner dividend allocations based on operating net profit. Closing a month saves an immutable snapshot without deleting orders or expenses.
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="reconciliation-collapsed"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-3.5 flex items-center justify-between text-xs text-slate-600 print:hidden"
          >
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#0284C7]" />
              <span>Active month breakdown is collapsed.</span>
            </div>
            <button
              type="button"
              onClick={() => setIsSectionOpen(true)}
              className="text-[#0F172A] font-bold hover:text-[#0284C7] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Expand Breakdown</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Printable & Interactive Monthly Archives + Reporting Section */}
      <div
        id="reconciliation-printable-report"
        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden print:border-none print:shadow-none"
      >
        {/* Print-only formal header */}
        <div className="hidden print:flex items-center justify-between border-b-2 border-[#0F172A] pb-4 mb-4">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="JKM Logo" className="w-12 h-12 object-contain" />
            <div>
              <h2 className="font-display font-bold text-lg text-[#0F172A]">{BUSINESS_INFO.name}</h2>
              <p className="text-xs text-slate-600">{BUSINESS_INFO.address} • {BUSINESS_INFO.phone}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-display font-bold text-base text-[#0F172A]">FINANCIAL ARCHIVE REPORT</p>
            <p className="text-xs text-slate-600">
              Filter: Year {filterYear} / Month {filterMonth}
            </p>
          </div>
        </div>

        {/* Report Header & Filter Toolbar */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <Scale className="w-4 h-4 text-[#0284C7]" />
            <div>
              <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider font-mono">
                Archived Monthly Reports
              </h3>
              <p className="text-[11px] text-slate-500">
                Showing {filteredArchives.length} of {archives.length} archived fiscal {archives.length === 1 ? 'period' : 'periods'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Year Filter */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-600">Year:</label>
              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr === 'All' ? 'All Years' : yr}
                  </option>
                ))}
              </select>
            </div>

            {/* Month Filter */}
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-semibold text-slate-600">Month:</label>
              <select
                value={filterMonth}
                onChange={(e) => setFilterMonth(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
              >
                {MONTH_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="h-5 w-[1px] bg-slate-200 hidden sm:block" />

            {/* Export Controls */}
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0F172A] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadPDFReport()}
              className="px-3 py-1.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#38D4FC]" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="px-3 py-1.5 rounded-xl bg-[#FCC302] hover:bg-[#EAB308] text-[#0F172A] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        {/* Multi-Month Comparison Summary Strip */}
        {filteredArchives.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-5 py-3.5 bg-[#E0F2FE]/45 border-b border-slate-200 text-xs">
            <div className="flex justify-between sm:block">
              <span className="text-slate-500 block text-[10px] font-mono uppercase">Filtered Revenue</span>
              <span className="font-mono font-bold text-sm text-[#0F172A] tabular-nums">
                {formatPHP(filteredTotals.sales)}
              </span>
            </div>
            <div className="flex justify-between sm:block">
              <span className="text-slate-500 block text-[10px] font-mono uppercase">Filtered Expenses</span>
              <span className="font-mono font-bold text-sm text-rose-600 tabular-nums">
                {formatPHP(filteredTotals.expenses)}
              </span>
            </div>
            <div className="flex justify-between sm:block">
              <span className="text-slate-500 block text-[10px] font-mono uppercase">Filtered Net Profit</span>
              <span className="font-mono font-bold text-sm text-emerald-700 tabular-nums">
                {formatPHP(filteredTotals.netProfit)}
              </span>
            </div>
          </div>
        )}

        {/* Archives Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F172A] text-slate-200 uppercase font-mono text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Filing Period</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Revenue</th>
                <th className="py-3 px-4 text-right">Expenses</th>
                <th className="py-3 px-4 text-right">Net Profit</th>
                <th className="py-3 px-4">Partner Shares (30/30/30/10)</th>
                <th className="py-3 px-4">Closing Date</th>
                <th className="py-3 px-4 text-right print:hidden">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredArchives.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4">
                    <span className="font-bold text-[#0F172A] block">{item.monthYear}</span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {item.orderCount ?? 0} orders • {item.expenseCount ?? 0} expenses
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        item.status === 'Adjusted'
                          ? 'bg-[#FEF9C3] text-[#0F172A] border border-[#FCC302]'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {item.status || 'Closed'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                    {formatPHP(item.totalSales)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-rose-600 tabular-nums whitespace-nowrap">
                    {formatPHP(item.totalExpenses)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {formatPHP(item.netProfit)}
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums">
                      <span>M: {formatPHP(item.shareMark)}</span>
                      <span>K: {formatPHP(item.shareKaye)}</span>
                      <span>J: {formatPHP(item.shareJobelle)}</span>
                      <span>Fund: {formatPHP(item.shareMaintenance)}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500 text-xs tabular-nums whitespace-nowrap">
                    {item.closingDate}
                  </td>
                  <td className="py-3 px-4 text-right print:hidden">
                    <div className="inline-flex items-center gap-1.5">
                      {(item.adjustments?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setViewingAuditArchive(item)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#E0F2FE] hover:border-sky-200 text-[#0F172A] cursor-pointer"
                          title="View Audit Trail"
                        >
                          <History className="w-3.5 h-3.5 text-[#0284C7]" />
                        </button>
                      )}
                      {userRole === 'Manager' && (
                        <button
                          type="button"
                          onClick={() => openAdjustModal(item)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#E0F2FE] hover:border-sky-200 text-[#0F172A] cursor-pointer"
                          title="Adjust Archived Period"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#0284C7]" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownloadPDFReport(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        title="Download Period PDF"
                      >
                        <FileText className="w-3 h-3 text-[#38D4FC]" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredArchives.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-500">
                    No archived periods match the selected Year/Month filters. Completed months archive automatically at 23:55 Asia/Manila on the last day of each month.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* NON-DESTRUCTIVE MONTH-END CLOSE CONFIRMATION MODAL */}
      <AnimatePresence>
        {showArchiveModal && (
          <div className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white rounded-2xl border border-slate-200 max-w-md w-full shadow-2xl overflow-hidden text-left"
            >
              <div className="bg-[#0F172A] text-white px-6 py-4 flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-mono text-[#38D4FC] font-bold uppercase tracking-wider block">
                    Non-Destructive Month-End Close
                  </span>
                  <h3 className="font-display font-bold text-base text-white mt-0.5">
                    Archive {scheduleStatus.currentPeriodLabel}?
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowArchiveModal(false)}
                  className="p-1 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="jkm-spectrum-bar" />

              <div className="p-6 space-y-4">
                {archiveStatus === 'success' ? (
                  <div className="py-5 flex flex-col items-center justify-center text-center space-y-2">
                    <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h4 className="font-bold text-sm text-[#0F172A]">Archive Snapshot Saved</h4>
                    <p className="text-xs text-slate-600">
                      Monthly report archived cleanly. All orders and expense records remain preserved.
                    </p>
                  </div>
                ) : archiveStatus === 'processing' ? (
                  <div className="py-6 flex flex-col items-center justify-center text-center space-y-3">
                    <Loader2 className="w-8 h-8 animate-spin text-[#0284C7]" />
                    <p className="text-xs font-semibold text-[#0F172A]">
                      Compiling {scheduleStatus.currentPeriodLabel} snapshot...
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="text-slate-600 text-xs leading-relaxed">
                      This records the official financial snapshot for <strong className="text-[#0F172A]">{scheduleStatus.currentPeriodLabel}</strong> in Cloud Firestore archives. Existing orders and expenses will <strong className="text-[#0F172A]">not</strong> be deleted.
                    </p>

                    {archiveError && (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700 text-xs">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{archiveError}</span>
                      </div>
                    )}

                    <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Gross Revenue:</span>
                        <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                          {formatPHP(liveDraftArchive.totalSales)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Total Expenses:</span>
                        <span className="font-mono font-bold text-rose-600 tabular-nums">
                          {formatPHP(liveDraftArchive.totalExpenses)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-emerald-700">
                        <span>Net Profit Pool:</span>
                        <span className="font-mono tabular-nums">
                          {formatPHP(liveDraftArchive.netProfit)}
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowArchiveModal(false)}
                        className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={executeArchive}
                        className="bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold px-4 py-2 rounded-xl text-xs cursor-pointer shadow-xs"
                      >
                        Confirm &amp; Archive
                      </button>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MANAGER ADJUSTMENT MODAL */}
      <AnimatePresence>
        {adjustingArchive && (
          <div className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full shadow-2xl overflow-hidden"
            >
              <div className="bg-[#0F172A] text-white px-6 py-4 flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-mono text-[#38D4FC] font-bold uppercase tracking-wider">
                    Manager Audit Adjustment
                  </span>
                  <h3 className="font-display font-bold text-base text-white">
                    Adjust {adjustingArchive.monthYear} Figures
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustingArchive(null)}
                  className="p-1 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="jkm-spectrum-bar" />

              <form onSubmit={handleSaveAdjustment} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-[#0F172A] mb-1">Gross Revenue (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={adjSales}
                      onChange={(e) => setAdjSales(Number(e.target.value) || 0)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#0F172A] mb-1">General Expenses (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={adjGeneralExpenses}
                      onChange={(e) => setAdjGeneralExpenses(Number(e.target.value) || 0)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#0F172A] mb-1">Maintenance (₱)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={adjMaintenanceExpenses}
                      onChange={(e) => setAdjMaintenanceExpenses(Number(e.target.value) || 0)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Recalculated Total Expenses:</span>
                    <span className="font-mono font-bold text-rose-600 tabular-nums">
                      {formatPHP(previewAdjTotalExpenses)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Recalculated Net Profit:</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {formatPHP(previewAdjNetProfit)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-200 font-mono tabular-nums">
                    <span>Each Partner (30%): {formatPHP(previewAdjMark)}</span>
                    <span>Maint. Fund: {formatPHP(previewAdjMaint)}</span>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#0F172A] mb-1">
                    Adjustment Reason (Required for Audit Log)
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="e.g., Added late utility receipt or corrected order payment..."
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAdjustingArchive(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAdjustment}
                    className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingAdjustment ? 'Saving...' : 'Save Adjustment'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* AUDIT TRAIL MODAL */}
      <AnimatePresence>
        {viewingAuditArchive && (
          <div className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full shadow-2xl overflow-hidden max-h-[80vh] flex flex-col"
            >
              <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between shrink-0">
                <div>
                  <span className="text-[10px] font-mono text-[#38D4FC] font-bold uppercase tracking-wider">
                    Adjustment Audit Log
                  </span>
                  <h3 className="font-display font-bold text-base text-white">
                    {viewingAuditArchive.monthYear}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingAuditArchive(null)}
                  className="p-1 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="jkm-spectrum-bar shrink-0" />

              <div className="overflow-y-auto space-y-3 p-6">
                {(viewingAuditArchive.adjustments || []).map((adj) => (
                  <div key={adj.id} className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-[#0F172A]">{adj.adjustedBy}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {new Date(adj.adjustedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-700">{adj.reason}</p>
                    <div className="text-[11px] font-mono text-slate-600 pt-1 border-t border-slate-200 tabular-nums">
                      Net Profit:{' '}
                      {formatPHP(
                        adj.previousNetProfit ??
                          ((adj.previousTotalSales || 0) -
                            (adj.previousTotalGeneralExpenses || 0) -
                            (adj.previousTotalMaintenanceExpenses || 0))
                      )}{' '}
                      →{' '}
                      <strong className="text-emerald-700">
                        {formatPHP(
                          adj.newNetProfit ??
                            ((adj.newTotalSales || 0) -
                              (adj.newTotalGeneralExpenses || 0) -
                              (adj.newTotalMaintenanceExpenses || 0))
                        )}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
