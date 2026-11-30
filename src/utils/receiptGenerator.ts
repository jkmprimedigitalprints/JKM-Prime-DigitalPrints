/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import { Order } from '../types';
import { BUSINESS_INFO } from './data';
import { exportElementAsImage } from './exportUtils';
import {
  RECEIPT_TERMS,
  resolveReceiptPaymentStatus,
  resolveReceiptUnitPrice,
} from '../components/FormalReceipt';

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
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 160;
        canvas.height = img.naturalHeight || 160;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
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

/**
 * Generates and saves a crisp, multi-page-safe A4 vector PDF receipt customized for JKM Prime Digital Prints.
 */
export async function downloadFormalReceiptPDF(order: Order): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  const navy: [number, number, number] = [72, 64, 163]; // #4840A3 Deep Indigo
  const terracotta: [number, number, number] = [53, 46, 130]; // #352E82 Indigo Accent
  const slateDark: [number, number, number] = [30, 41, 59];
  const slateMuted: [number, number, number] = [100, 116, 139];
  const borderLight: [number, number, number] = [156, 187, 252]; // #9CBBFC
  const rowAltBg: [number, number, number] = [234, 245, 251]; // Soft Ice Mist tint

  const logoDataUrl = await loadLogoDataUrl();

  let y = 16;

  // --- HEADER ---
  if (logoDataUrl) {
    pdf.addImage(logoDataUrl, 'PNG', marginX, y, 18, 18, undefined, 'FAST');
  }

  const brandX = logoDataUrl ? marginX + 22 : marginX;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(...navy);
  pdf.text(BUSINESS_INFO.name.toUpperCase(), brandX, y + 6);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...slateMuted);
  pdf.text(BUSINESS_INFO.address, brandX, y + 11.5);
  pdf.text(`Tel: ${BUSINESS_INFO.phone}  |  Email: ${BUSINESS_INFO.email}`, brandX, y + 16);

  // Upper-right RECEIPT title + Payment status
  const paymentStatus = resolveReceiptPaymentStatus(order);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.setTextColor(...navy);
  pdf.text('RECEIPT', pageWidth - marginX, y + 7, { align: 'right' });

  pdf.setFontSize(8.5);
  const statusRgb: [number, number, number] = paymentStatus === 'Fully Paid' ? [5, 150, 105] : terracotta;
  pdf.setTextColor(...statusRgb);
  pdf.text(paymentStatus.toUpperCase(), pageWidth - marginX, y + 13.5, { align: 'right' });

  y += 23;
  pdf.setDrawColor(...navy);
  pdf.setLineWidth(0.7);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // --- CUSTOMER & RECEIPT METADATA ---
  const leftColWidth = contentWidth * 0.5;
  const rightBoxX = marginX + leftColWidth + 6;
  const rightBoxWidth = contentWidth - leftColWidth - 6;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(...terracotta);
  pdf.text('BILL TO', marginX, y);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(...navy);
  const nameLines = pdf.splitTextToSize(order.customerName || 'Customer', leftColWidth);
  pdf.text(nameLines, marginX, y + 5.5);

  let leftY = y + 5.5 + nameLines.length * 4.5;
  const contactText = order.customerContact || order.customerEmail || 'Walk-in / Counter Customer';
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...slateMuted);
  pdf.text(contactText, marginX, leftY);
  leftY += 4.5;

  if (order.deliveryAddress) {
    const addrLines = pdf.splitTextToSize(`Address: ${order.deliveryAddress}`, leftColWidth);
    pdf.text(addrLines, marginX, leftY);
    leftY += addrLines.length * 4;
  }

  // Right metadata box
  const metaRows: [string, string][] = [
    ['Receipt Number', `RCT-${order.id}`],
    ['Receipt Date', `${order.date}${order.time ? ` ${order.time}` : ''}`],
    ['Order Number', order.id],
  ];
  if (order.estimatedCompletionDate) {
    metaRows.push(['Due Date', order.estimatedCompletionDate]);
  }
  metaRows.push(['Payment Status', paymentStatus]);

  const boxHeight = metaRows.length * 5.2 + 5;
  pdf.setFillColor(...rowAltBg);
  pdf.setDrawColor(...borderLight);
  pdf.setLineWidth(0.25);
  pdf.roundedRect(rightBoxX, y - 3, rightBoxWidth, boxHeight, 1.5, 1.5, 'FD');

  let metaY = y + 2;
  for (const [label, val] of metaRows) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...slateMuted);
    pdf.text(label, rightBoxX + 3.5, metaY);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...navy);
    pdf.text(String(val), rightBoxX + rightBoxWidth - 3.5, metaY, { align: 'right' });
    metaY += 5.2;
  }

  y = Math.max(leftY + 4, y - 3 + boxHeight + 7);

  // --- 4-COLUMN ITEMS TABLE ---
  const colQtyW = 18;
  const colUnitW = 34;
  const colAmtW = 34;
  const colDescW = contentWidth - colQtyW - colUnitW - colAmtW;

  const drawTableHeader = (startY: number) => {
    pdf.setFillColor(...navy);
    pdf.rect(marginX, startY, contentWidth, 8, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(255, 255, 255);
    pdf.text('QTY', marginX + colQtyW / 2, startY + 5.2, { align: 'center' });
    pdf.text('DESCRIPTION', marginX + colQtyW + 3, startY + 5.2);
    pdf.text('UNIT PRICE', marginX + colQtyW + colDescW + colUnitW - 3, startY + 5.2, { align: 'right' });
    pdf.text('AMOUNT', marginX + contentWidth - 3, startY + 5.2, { align: 'right' });
    return startY + 8;
  };

  y = drawTableHeader(y);

  for (let idx = 0; idx < order.items.length; idx++) {
    const item = order.items[idx];
    const itemName = item.product?.name || item.productName || 'Custom Print Item';
    const unitPrice = resolveReceiptUnitPrice(
      item.quantity,
      item.subtotal,
      item.overridePrice,
      item.product?.basePrice
    );

    const nameWrapped = pdf.splitTextToSize(itemName, colDescW - 6);
    const detailLines: string[] = [];
    if (item.width && item.height) {
      detailLines.push(`Dimensions: ${item.width} x ${item.height} ft`);
    }
    if (item.notes) {
      detailLines.push(...pdf.splitTextToSize(item.notes, colDescW - 6));
    }

    const rowHeight = Math.max(9, nameWrapped.length * 4 + detailLines.length * 3.6 + 4.5);

    if (y + rowHeight > bottomLimit) {
      pdf.addPage();
      y = 16;
      y = drawTableHeader(y);
    }

    if (idx % 2 === 1) {
      pdf.setFillColor(...rowAltBg);
      pdf.rect(marginX, y, contentWidth, rowHeight, 'F');
    }

    pdf.setDrawColor(...borderLight);
    pdf.setLineWidth(0.2);
    pdf.line(marginX, y + rowHeight, marginX + contentWidth, y + rowHeight);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...slateDark);
    pdf.text(String(item.quantity), marginX + colQtyW / 2, y + 5, { align: 'center' });

    pdf.text(nameWrapped, marginX + colQtyW + 3, y + 5);
    if (detailLines.length > 0) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(...slateMuted);
      pdf.text(detailLines, marginX + colQtyW + 3, y + 5 + nameWrapped.length * 4);
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...slateDark);
    pdf.text(
      formatPdfMoney(unitPrice),
      marginX + colQtyW + colDescW + colUnitW - 3,
      y + 5,
      { align: 'right' }
    );

    pdf.setFont('helvetica', 'bold');
    pdf.text(
      formatPdfMoney(Number(item.subtotal) || 0),
      marginX + contentWidth - 3,
      y + 5,
      { align: 'right' }
    );

    y += rowHeight;
  }

  y += 6;

  // Ensure summary and terms have room on the page
  if (y + 66 > bottomLimit) {
    pdf.addPage();
    y = 18;
  }

  // --- SUMMARY & PAYMENT DETAILS ---
  const summaryStartY = y;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(...navy);
  pdf.text('PAYMENT DETAILS', marginX, summaryStartY + 4);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...slateMuted);
  pdf.text(`Payment Method: ${order.paymentMethod}`, marginX, summaryStartY + 9);
  if (order.deliveryMethod) {
    pdf.text(`Fulfillment: ${order.deliveryMethod}`, marginX, summaryStartY + 14);
  }

  const totalsX = pageWidth - marginX - 78;
  let totY = summaryStartY + 4;

  const drawSummaryRow = (
    label: string,
    val: string,
    opts?: { bold?: boolean; color?: [number, number, number]; topRule?: boolean }
  ) => {
    if (opts?.topRule) {
      pdf.setDrawColor(...navy);
      pdf.setLineWidth(0.5);
      pdf.line(totalsX, totY - 3, pageWidth - marginX, totY - 3);
      totY += 1.5;
    }
    pdf.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    pdf.setFontSize(opts?.bold ? 9.5 : 8.5);
    pdf.setTextColor(...(opts?.color || slateDark));
    pdf.text(label, totalsX, totY);
    pdf.text(val, pageWidth - marginX, totY, { align: 'right' });
    totY += opts?.bold ? 6 : 5;
  };

  drawSummaryRow('Subtotal', formatPdfMoney(Number(order.subtotal) || 0));
  if ((Number(order.discount) || 0) > 0) {
    drawSummaryRow('Discount', `-${formatPdfMoney(Number(order.discount) || 0)}`, {
      color: terracotta,
    });
  }
  drawSummaryRow('Total Amount', formatPdfMoney(Number(order.grandTotal) || 0), {
    bold: true,
    color: navy,
    topRule: true,
  });
  drawSummaryRow('Amount Paid / Down Payment', formatPdfMoney(Number(order.amountPaid) || 0), {
    color: [5, 150, 105],
  });
  if ((Number(order.remainingBalance) || 0) > 0) {
    drawSummaryRow('Remaining Balance', formatPdfMoney(Number(order.remainingBalance) || 0), {
      bold: true,
      color: terracotta,
    });
  }
  if ((Number(order.change) || 0) > 0) {
    drawSummaryRow('Change', formatPdfMoney(Number(order.change) || 0));
  }

  y = Math.max(summaryStartY + 22, totY + 6);

  // --- TERMS & CONDITIONS ---
  pdf.setDrawColor(...borderLight);
  pdf.setLineWidth(0.3);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...navy);
  pdf.text('TERMS & CONDITIONS', marginX, y);
  y += 4.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(...slateMuted);
  RECEIPT_TERMS.forEach((term, idx) => {
    const wrapped = pdf.splitTextToSize(`${idx + 1}. ${term}`, contentWidth);
    pdf.text(wrapped, marginX, y);
    y += wrapped.length * 4;
  });

  pdf.save(`JKM-Receipt-${order.id}.pdf`);
}

export async function downloadFormalReceiptImage(
  element: HTMLElement,
  order: Order
): Promise<void> {
  await exportElementAsImage(element, {
    fileName: `JKM-Receipt-${order.id}`,
    scale: 2.5,
    backgroundColor: '#ffffff',
  });
}
