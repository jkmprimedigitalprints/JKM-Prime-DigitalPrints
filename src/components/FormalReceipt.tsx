/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Order } from '../types';
import { BUSINESS_INFO } from '../utils/data';

export const A6_WIDTH_MM = 105;
export const A6_HEIGHT_MM = 148;
export const A6_CANVAS_WIDTH_PX = 420; // 105mm * 4px/mm
export const A6_CANVAS_HEIGHT_PX = 592; // 148mm * 4px/mm

export const RECEIPT_TERMS = [
  'A 50% down payment is required to confirm the order.',
  'Production will only begin after the down payment has been received.',
  'The remaining balance must be fully paid before delivery or release of the order.',
  'Payments may be made through GCash or bank transfer.',
  'Customers must settle the remaining balance before receiving their orders.',
];

export function resolveReceiptPaymentStatus(order: Order): 'Fully Paid' | 'Partially Paid' | 'Pending' {
  const remaining = Number(order.remainingBalance) || 0;
  const paid = Number(order.amountPaid) || 0;
  const total = Number(order.grandTotal) || 0;

  if (
    remaining <= 0 &&
    (total === 0 ||
      paid >= total ||
      order.paymentType === 'Full Payment' ||
      order.paymentType === 'Fully Paid' ||
      order.paymentType === 'Payment Settled')
  ) {
    return 'Fully Paid';
  }
  if (paid > 0 && remaining > 0) {
    return 'Partially Paid';
  }
  if (
    order.paymentType === 'Down Payment' ||
    order.paymentType === 'Down Payment Received' ||
    order.paymentType === 'Partially Paid'
  ) {
    return remaining <= 0 ? 'Fully Paid' : 'Partially Paid';
  }
  return 'Pending';
}

export function resolveReceiptUnitPrice(
  quantity: number,
  subtotal: number,
  overridePrice?: number,
  basePrice?: number
): number {
  if (typeof overridePrice === 'number' && !Number.isNaN(overridePrice)) {
    return overridePrice;
  }
  if (quantity > 0 && subtotal > 0) {
    const computed = subtotal / quantity;
    if (typeof basePrice === 'number' && Math.abs(computed - basePrice) < 0.01) {
      return basePrice;
    }
    return Math.round(computed * 100) / 100;
  }
  return typeof basePrice === 'number' ? basePrice : 0;
}

interface FormalReceiptProps {
  order: Order;
  id?: string;
}

/**
 * Canonical A6 Portrait (105 mm × 148 mm) receipt rendered at fixed 420×592 logical px.
 * Used identically for live preview, PDF export, PNG export, and print output.
 */
export const FormalReceipt: React.FC<FormalReceiptProps> = ({
  order,
  id = 'formal-printable-receipt',
}) => {
  const paymentStatus = resolveReceiptPaymentStatus(order);
  const receiptNumber = `RCT-${order.id}`;
  const customerContact = order.customerContact || order.customerEmail || '';
  const dueDate = order.estimatedCompletionDate || '';
  const hasDiscount = (Number(order.discount) || 0) > 0;
  const hasBalance = (Number(order.remainingBalance) || 0) > 0;
  const hasChange = (Number(order.change) || 0) > 0;

  const itemCount = order.items.length;
  const isCompact = itemCount > 4;
  const isDense = itemCount > 7;

  return (
    <div
      id={id}
      style={{
        width: `${A6_CANVAS_WIDTH_PX}px`,
        height: `${A6_CANVAS_HEIGHT_PX}px`,
      }}
      className="bg-white text-[#0F172A] px-[18px] py-[15px] flex flex-col justify-between font-sans border border-slate-200 overflow-hidden box-border select-text shrink-0"
    >
      {/* Top Section: Header + Metadata + Line Items */}
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Formal Brand Header */}
        <div className="flex items-start justify-between gap-2.5 pb-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt="JKM Prime Digital Prints Logo"
              className="w-10 h-10 object-contain shrink-0 rounded-md border border-slate-200 bg-white p-0.5"
              crossOrigin="anonymous"
            />
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-[11px] tracking-tight text-[#0F172A] uppercase leading-[1.3]">
                {BUSINESS_INFO.name}
              </h2>
              <p className="text-[7.5px] text-slate-600 leading-[1.35] mt-0.5 break-words">
                {BUSINESS_INFO.address}
              </p>
              <p className="text-[7.5px] text-slate-600 font-mono leading-[1.35] break-words">
                Tel: {BUSINESS_INFO.phone} · {BUSINESS_INFO.email}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 flex flex-col items-end">
            <span className="block font-display font-extrabold text-[14px] tracking-[0.14em] text-[#0F172A] uppercase leading-[1.2]">
              RECEIPT
            </span>
            <span
              className={`mt-1.5 inline-flex items-center justify-center px-2 py-[3px] text-[7.5px] font-bold uppercase tracking-wide leading-normal rounded border whitespace-nowrap ${
                paymentStatus === 'Fully Paid'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : paymentStatus === 'Partially Paid'
                  ? 'bg-[#FEF9C3] text-[#854D0E] border-[#FCC302]'
                  : 'bg-rose-50 text-rose-800 border-rose-300'
              }`}
            >
              {paymentStatus}
            </span>
          </div>
        </div>

        {/* Official Logo Spectrum Rule */}
        <div className="h-[2.5px] w-full jkm-spectrum-bar rounded-full shrink-0" />

        {/* Customer & Transaction Metadata Grid (fixed 2-col A6 layout) */}
        <div className="grid grid-cols-12 gap-2.5 py-2.5 border-b border-slate-200 shrink-0 items-start">
          <div className="col-span-5 space-y-0.5 min-w-0">
            <span className="block text-[7.5px] font-bold uppercase tracking-wider text-[#0284C7] leading-[1.3]">
              Bill To
            </span>
            <p className="text-[10px] font-bold text-[#0F172A] leading-[1.3] break-words">
              {order.customerName}
            </p>
            {customerContact ? (
              <p className="text-[7.5px] text-slate-600 font-mono leading-[1.35] break-all">
                {customerContact}
              </p>
            ) : (
              <p className="text-[7.5px] text-slate-400 leading-[1.35]">Walk-in / Counter Customer</p>
            )}
            {order.deliveryAddress && (
              <p className="text-[7.5px] text-slate-600 leading-[1.35] break-words">
                {order.deliveryAddress}
              </p>
            )}
          </div>

          <div className="col-span-7 bg-[#F8FAFC] border border-slate-200 rounded-md px-2.5 py-1.5 space-y-1 text-[7.5px] leading-[1.35] min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500 font-medium shrink-0">Receipt No.</span>
              <span className="font-mono font-bold text-[#0F172A] tabular-nums text-right break-all">
                {receiptNumber}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500 font-medium shrink-0">Date</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums text-right">
                {order.date}{order.time ? ` · ${order.time}` : ''}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-slate-500 font-medium shrink-0">Order No.</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums text-right break-all">
                {order.id}
              </span>
            </div>
            {dueDate && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-500 font-medium shrink-0">Due Date</span>
                <span className="font-mono font-semibold text-slate-800 tabular-nums text-right">
                  {dueDate}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 4-Column Line Items Table */}
        <div className="py-2 flex-1 min-h-0">
          <div className="border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className="bg-[#0F172A] text-white text-[7.5px] font-bold uppercase tracking-wider leading-[1.3]">
                  <th className="py-1.5 px-1.5 w-[34px] text-center">QTY</th>
                  <th className="py-1.5 px-2">DESCRIPTION</th>
                  <th className="py-1.5 px-2 w-[74px] text-right">UNIT</th>
                  <th className="py-1.5 px-2 w-[80px] text-right">AMOUNT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {order.items.map((item, idx) => {
                  const itemName = item.product?.name || item.productName || 'Custom Print Item';
                  const unitPrice = resolveReceiptUnitPrice(
                    item.quantity,
                    item.subtotal,
                    item.overridePrice,
                    item.product?.basePrice
                  );
                  return (
                    <tr
                      key={item.id || idx}
                      className={`align-top ${idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}`}
                    >
                      <td
                        className={`${
                          isDense ? 'py-1' : isCompact ? 'py-1.5' : 'py-2'
                        } px-1.5 text-center font-mono font-semibold text-[#0F172A] tabular-nums leading-[1.35] ${
                          isDense ? 'text-[8px]' : 'text-[8.5px]'
                        }`}
                      >
                        {item.quantity}
                      </td>
                      <td
                        className={`${
                          isDense ? 'py-1' : isCompact ? 'py-1.5' : 'py-2'
                        } px-2 min-w-0`}
                      >
                        <p
                          className={`font-semibold text-[#0F172A] leading-[1.35] break-words ${
                            isDense ? 'text-[8px]' : 'text-[8.5px]'
                          }`}
                        >
                          {itemName}
                        </p>
                        {item.width && item.height && (
                          <p className="text-[7px] text-slate-500 font-mono leading-[1.35] mt-0.5">
                            Size: {item.width} x {item.height} ft
                          </p>
                        )}
                        {item.notes && !isDense && (
                          <p className="text-[7px] text-slate-500 leading-[1.35] mt-0.5 break-words">
                            {item.notes}
                          </p>
                        )}
                      </td>
                      <td
                        className={`${
                          isDense ? 'py-1' : isCompact ? 'py-1.5' : 'py-2'
                        } px-2 text-right font-mono text-slate-700 tabular-nums leading-[1.35] ${
                          isDense ? 'text-[7.5px]' : 'text-[8px]'
                        }`}
                      >
                        ₱{unitPrice.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td
                        className={`${
                          isDense ? 'py-1' : isCompact ? 'py-1.5' : 'py-2'
                        } px-2 text-right font-mono font-semibold text-[#0F172A] tabular-nums leading-[1.35] ${
                          isDense ? 'text-[7.5px]' : 'text-[8px]'
                        }`}
                      >
                        ₱{(Number(item.subtotal) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Section: Payment Summary + Terms */}
      <div className="shrink-0 pt-2 border-t border-slate-200 space-y-2">
        {/* Totals Summary */}
        <div className="grid grid-cols-12 gap-3 items-start pb-2 border-b border-slate-200">
          <div className="col-span-5 space-y-0.5 text-[7.5px] leading-[1.35] text-slate-600 min-w-0">
            <p className="font-bold text-[#0F172A] uppercase tracking-wider text-[7.5px] mb-0.5">
              Payment Details
            </p>
            <p className="break-words">
              Method: <span className="font-semibold text-[#0F172A]">{order.paymentMethod}</span>
            </p>
            {order.deliveryMethod && (
              <p className="break-words">
                Fulfillment: <span className="font-semibold text-[#0F172A]">{order.deliveryMethod}</span>
              </p>
            )}
          </div>

          <div className="col-span-7 space-y-1 text-[8px] leading-[1.35] min-w-0">
            <div className="flex items-baseline justify-between gap-2 text-slate-600">
              <span className="shrink-0">Subtotal</span>
              <span className="font-mono font-medium tabular-nums text-[#0F172A] text-right">
                ₱{(Number(order.subtotal) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            {hasDiscount && (
              <div className="flex items-baseline justify-between gap-2 text-[#0284C7] font-medium">
                <span className="shrink-0">Discount</span>
                <span className="font-mono font-semibold tabular-nums text-right">
                  -₱{(Number(order.discount) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}

            <div className="flex items-baseline justify-between gap-2 pt-1 border-t-[1.5px] border-[#0F172A] text-[9.5px] font-bold text-[#0F172A]">
              <span className="shrink-0">Total Amount</span>
              <span className="font-mono text-[10.5px] tabular-nums text-right">
                ₱{(Number(order.grandTotal) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 text-slate-700">
              <span className="shrink-0">Amount Paid</span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums text-right">
                ₱{(Number(order.amountPaid) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            {hasBalance && (
              <div className="flex items-baseline justify-between gap-2 text-rose-700 font-bold">
                <span className="shrink-0">Remaining Balance</span>
                <span className="font-mono tabular-nums text-right">
                  ₱{(Number(order.remainingBalance) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}

            {hasChange && (
              <div className="flex items-baseline justify-between gap-2 text-slate-700 font-semibold">
                <span className="shrink-0">Change</span>
                <span className="font-mono tabular-nums text-right">
                  ₱{(Number(order.change) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Exact 5 Terms & Conditions */}
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="font-display font-bold text-[7.5px] uppercase tracking-wider text-[#0F172A] leading-[1.3]">
              Terms &amp; Conditions
            </h4>
            <span className="text-[7px] font-mono text-slate-400 leading-[1.3] shrink-0">
              A6 Portrait · 105×148mm
            </span>
          </div>
          <div className="space-y-0.5 text-[7px] text-slate-600 leading-[1.35]">
            {RECEIPT_TERMS.map((term, idx) => (
              <div key={idx} className="flex items-start gap-1">
                <span className="shrink-0 w-2.5 text-slate-500 font-mono">{idx + 1}.</span>
                <span className="min-w-0 break-words">{term}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface A6ReceiptPreviewProps {
  order: Order;
  id?: string;
}

/**
 * Responsive proportional viewport-fit preview for the exact A6 Portrait receipt.
 * Displays the entire receipt at once without internal scrollbars.
 */
export const A6ReceiptPreview: React.FC<A6ReceiptPreviewProps> = ({
  order,
  id = 'formal-printable-receipt',
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const computeScale = () => {
      const rect = stage.getBoundingClientRect();
      const padX = 24;
      const padY = 24;
      const availW = Math.max(200, rect.width - padX);
      const availH = Math.max(260, rect.height - padY);
      const next = Math.min(
        availW / A6_CANVAS_WIDTH_PX,
        availH / A6_CANVAS_HEIGHT_PX,
        1.22
      );
      setScale(Math.max(0.42, Number(next.toFixed(4))));
    };

    computeScale();
    const ro = new ResizeObserver(computeScale);
    ro.observe(stage);
    window.addEventListener('resize', computeScale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', computeScale);
    };
  }, []);

  const scaledW = Math.round(A6_CANVAS_WIDTH_PX * scale);
  const scaledH = Math.round(A6_CANVAS_HEIGHT_PX * scale);

  return (
    <div
      ref={stageRef}
      className="flex-1 min-h-0 w-full flex items-center justify-center p-3 overflow-hidden bg-[#E2E8F0]/75 print:p-0 print:bg-white print:overflow-visible"
    >
      <div
        style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
        className="relative shrink-0 shadow-xl rounded-sm overflow-hidden bg-white print:shadow-none print:rounded-none print:w-[105mm] print:h-[148mm]"
      >
        <div
          data-receipt-scale-wrapper
          style={{
            width: `${A6_CANVAS_WIDTH_PX}px`,
            height: `${A6_CANVAS_HEIGHT_PX}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <FormalReceipt order={order} id={id} />
        </div>
      </div>
    </div>
  );
};
