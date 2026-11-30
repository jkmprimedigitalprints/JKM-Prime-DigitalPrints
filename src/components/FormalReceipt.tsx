/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Order } from '../types';
import { BUSINESS_INFO } from '../utils/data';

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

  if (remaining <= 0 && (total === 0 || paid >= total || order.paymentType === 'Full Payment' || order.paymentType === 'Fully Paid' || order.paymentType === 'Payment Settled')) {
    return 'Fully Paid';
  }
  if (paid > 0 && remaining > 0) {
    return 'Partially Paid';
  }
  if (order.paymentType === 'Down Payment' || order.paymentType === 'Down Payment Received' || order.paymentType === 'Partially Paid') {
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

export const FormalReceipt: React.FC<FormalReceiptProps> = ({
  order,
  id = 'formal-printable-receipt',
}) => {
  const paymentStatus = resolveReceiptPaymentStatus(order);
  const receiptNumber = `RCT-${order.id}`;
  const customerContact =
    order.customerContact || order.customerEmail || '';
  const dueDate = order.estimatedCompletionDate || '';
  const hasDiscount = (Number(order.discount) || 0) > 0;
  const hasBalance = (Number(order.remainingBalance) || 0) > 0;
  const hasChange = (Number(order.change) || 0) > 0;

  return (
    <div
      id={id}
      className="bg-white text-slate-900 p-6 sm:p-10 w-full max-w-[794px] mx-auto border border-slate-200 rounded-xl font-sans"
    >
      {/* Top Formal Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5 pb-6 border-b-2 border-[#4840A3]">
        <div className="flex items-start gap-4">
          <img
            src="/logo.png"
            alt="JKM Prime Digital Prints Logo"
            className="w-16 h-16 object-contain shrink-0 rounded-lg border border-slate-200 bg-white p-1"
            crossOrigin="anonymous"
          />
          <div className="space-y-1">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-[#4840A3] uppercase">
              {BUSINESS_INFO.name}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {BUSINESS_INFO.address}
            </p>
            <p className="text-xs text-slate-600 font-mono">
              Tel: {BUSINESS_INFO.phone} | Email: {BUSINESS_INFO.email}
            </p>
          </div>
        </div>

        <div className="sm:text-right shrink-0">
          <span className="inline-block font-display font-extrabold text-2xl sm:text-3xl tracking-widest text-[#4840A3] uppercase">
            RECEIPT
          </span>
          <div className="mt-2 inline-flex sm:flex sm:justify-end">
            <span
              className={`px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded border ${
                paymentStatus === 'Fully Paid'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : paymentStatus === 'Partially Paid'
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-rose-50 text-rose-800 border-rose-300'
              }`}
            >
              {paymentStatus}
            </span>
          </div>
        </div>
      </div>

      {/* Customer & Transaction Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-b border-slate-200">
        {/* Bill To */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#4840A3]">
            Bill To
          </span>
          <p className="text-base font-bold text-[#352E82]">{order.customerName}</p>
          {customerContact ? (
            <p className="text-xs text-slate-600 font-mono">{customerContact}</p>
          ) : (
            <p className="text-xs text-slate-400">Walk-in / Counter Customer</p>
          )}
          {order.deliveryAddress && (
            <p className="text-xs text-slate-600 leading-relaxed pt-0.5">
              Address: {order.deliveryAddress}
            </p>
          )}
        </div>

        {/* Receipt Metadata */}
        <div className="bg-[#D8EFF7]/45 border border-[#9CBBFC]/50 rounded-lg p-4 space-y-2 text-xs">
          <div className="flex justify-between gap-4">
            <span className="text-slate-600 font-medium">Receipt Number</span>
            <span className="font-mono font-bold text-[#4840A3] tabular-nums">{receiptNumber}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-600 font-medium">Receipt Date</span>
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              {order.date}{order.time ? ` • ${order.time}` : ''}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-600 font-medium">Order Number</span>
            <span className="font-mono font-semibold text-slate-800 tabular-nums">{order.id}</span>
          </div>
          {dueDate && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-600 font-medium">Due Date</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">{dueDate}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span className="text-slate-600 font-medium">Payment Status</span>
            <span className="font-semibold text-[#4840A3]">{paymentStatus}</span>
          </div>
        </div>
      </div>

      {/* 4-Column Line Items Table */}
      <div className="py-6">
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#4840A3] text-white text-[11px] font-bold uppercase tracking-wider">
                <th className="py-3 px-4 w-20 text-center">QTY</th>
                <th className="py-3 px-4">DESCRIPTION</th>
                <th className="py-3 px-4 w-32 text-right">UNIT PRICE</th>
                <th className="py-3 px-4 w-32 text-right">AMOUNT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {order.items.map((item, idx) => {
                const itemName = item.product?.name || item.productName || 'Custom Print Item';
                const unitPrice = resolveReceiptUnitPrice(
                  item.quantity,
                  item.subtotal,
                  item.overridePrice,
                  item.product?.basePrice
                );
                return (
                  <tr key={item.id || idx} className="align-top bg-white">
                    <td className="py-3 px-4 text-center font-mono font-semibold text-slate-800 tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{itemName}</p>
                      {item.width && item.height && (
                        <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Dimensions: {item.width} x {item.height} ft
                        </p>
                      )}
                      {item.notes && (
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug break-words">
                          {item.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      ₱{unitPrice.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      ₱{(Number(item.subtotal) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals Summary */}
      <div className="flex flex-col sm:flex-row justify-between items-start gap-6 pb-6 border-b border-slate-200">
        <div className="space-y-1.5 text-xs text-slate-600 sm:max-w-xs">
          <p className="font-bold text-[#4840A3] uppercase tracking-wider text-[11px]">
            Payment Details
          </p>
          <p>
            Method: <span className="font-semibold text-slate-900">{order.paymentMethod}</span>
          </p>
          {order.deliveryMethod && (
            <p>
              Fulfillment: <span className="font-semibold text-slate-900">{order.deliveryMethod}</span>
            </p>
          )}
        </div>

        <div className="w-full sm:w-80 space-y-2 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono font-medium tabular-nums text-slate-900">
              ₱{(Number(order.subtotal) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          {hasDiscount && (
            <div className="flex justify-between text-[#4840A3] font-medium">
              <span>Discount</span>
              <span className="font-mono font-semibold tabular-nums">
                -₱{(Number(order.discount) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          )}

          <div className="flex justify-between items-center pt-2 border-t-2 border-[#4840A3] text-sm font-bold text-[#4840A3]">
            <span>Total Amount</span>
            <span className="font-mono text-base tabular-nums">
              ₱{(Number(order.grandTotal) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex justify-between text-slate-700 pt-1">
            <span>Amount Paid / Down Payment</span>
            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
              ₱{(Number(order.amountPaid) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          {hasBalance && (
            <div className="flex justify-between text-rose-700 font-bold">
              <span>Remaining Balance</span>
              <span className="font-mono tabular-nums">
                ₱{(Number(order.remainingBalance) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          )}

          {hasChange && (
            <div className="flex justify-between text-slate-700 font-semibold">
              <span>Change</span>
              <span className="font-mono tabular-nums">
                ₱{(Number(order.change) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Exact 5 Terms & Conditions */}
      <div className="pt-6 space-y-2.5">
        <h4 className="font-display font-bold text-xs uppercase tracking-wider text-[#4840A3]">
          Terms &amp; Conditions
        </h4>
        <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-600 leading-relaxed">
          {RECEIPT_TERMS.map((term, idx) => (
            <li key={idx}>{term}</li>
          ))}
        </ol>
      </div>
    </div>
  );
};
