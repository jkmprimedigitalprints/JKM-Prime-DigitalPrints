/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import { Order } from '../types';
import { BUSINESS_INFO } from './data';
import { exportElementAsImage, renderElementToCanvas } from './exportUtils';
import {
  A6_HEIGHT_MM,
  A6_WIDTH_MM,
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
 * Generates and saves an exact A6 Portrait (105 mm × 148 mm) PDF receipt matching the live preview.
 */
export async function downloadFormalReceiptPDF(
  order: Order,
  sourceElement?: HTMLElement | null
): Promise<void> {
  const targetElement =
    sourceElement ||
    document.getElementById('formal-printable-receipt') ||
    document.getElementById('customer-formal-printable-receipt');

  if (targetElement) {
    try {
      const canvas = await renderElementToCanvas(targetElement, {
        fileName: `JKM-Receipt-${order.id}`,
        scale: 4,
        backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/png', 1.0);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [A6_WIDTH_MM, A6_HEIGHT_MM],
        compress: true,
      });

      pdf.addImage(imgData, 'PNG', 0, 0, A6_WIDTH_MM, A6_HEIGHT_MM, undefined, 'FAST');
      pdf.save(`JKM-Receipt-${order.id}.pdf`);
      return;
    } catch (err) {
      console.warn('DOM-to-A6 PDF capture failed, using A6 vector fallback:', err);
    }
  }

  // Exact A6 Portrait (105 mm × 148 mm) vector fallback
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [A6_WIDTH_MM, A6_HEIGHT_MM],
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 105mm
  const marginX = 5;
  const contentWidth = pageWidth - marginX * 2; // 95mm

  const ink: [number, number, number] = [15, 23, 42]; // #0F172A
  const cyanDeep: [number, number, number] = [2, 132, 199]; // #0284C7
  const slateMuted: [number, number, number] = [100, 116, 139];
  const borderLight: [number, number, number] = [203, 213, 225];
  const rowAltBg: [number, number, number] = [248, 250, 252];

  const logoDataUrl = await loadLogoDataUrl();

  let y = 6;

  if (logoDataUrl) {
    pdf.addImage(logoDataUrl, 'PNG', marginX, y, 10, 10, undefined, 'FAST');
  }

  const brandX = logoDataUrl ? marginX + 12 : marginX;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...ink);
  pdf.text(BUSINESS_INFO.name.toUpperCase(), brandX, y + 3.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(...slateMuted);
  pdf.text(BUSINESS_INFO.address, brandX, y + 6.5);
  pdf.text(`Tel: ${BUSINESS_INFO.phone} | ${BUSINESS_INFO.email}`, brandX, y + 9.5);

  const paymentStatus = resolveReceiptPaymentStatus(order);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(...ink);
  pdf.text('RECEIPT', pageWidth - marginX, y + 4, { align: 'right' });

  pdf.setFontSize(6);
  const statusRgb: [number, number, number] =
    paymentStatus === 'Fully Paid'
      ? [5, 150, 105]
      : paymentStatus === 'Partially Paid'
      ? [180, 83, 9]
      : [190, 18, 60];
  pdf.setTextColor(...statusRgb);
  pdf.text(paymentStatus.toUpperCase(), pageWidth - marginX, y + 8, { align: 'right' });

  y += 12.5;
  pdf.setDrawColor(...ink);
  pdf.setLineWidth(0.5);
  pdf.line(marginX, y, pageWidth - marginX, y);
  y += 3.5;

  const leftColWidth = contentWidth * 0.48;
  const rightBoxX = marginX + leftColWidth + 2;
  const rightBoxWidth = contentWidth - leftColWidth - 2;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6);
  pdf.setTextColor(...cyanDeep);
  pdf.text('BILL TO', marginX, y);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(...ink);
  const nameLines = pdf.splitTextToSize(order.customerName || 'Customer', leftColWidth);
  pdf.text(nameLines, marginX, y + 3.2);

  let leftY = y + 3.2 + nameLines.length * 3;
  const contactText = order.customerContact || order.customerEmail || 'Walk-in / Counter Customer';
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(...slateMuted);
  pdf.text(contactText, marginX, leftY);
  leftY += 3;

  if (order.deliveryAddress) {
    const addrLines = pdf.splitTextToSize(order.deliveryAddress, leftColWidth);
    pdf.text(addrLines, marginX, leftY);
    leftY += addrLines.length * 2.8;
  }

  const metaRows: [string, string][] = [
    ['Receipt No.', `RCT-${order.id}`],
    ['Date', `${order.date}${order.time ? ` ${order.time}` : ''}`],
    ['Order No.', order.id],
  ];
  if (order.estimatedCompletionDate) {
    metaRows.push(['Due Date', order.estimatedCompletionDate]);
  }

  const boxHeight = metaRows.length * 3.4 + 2.5;
  pdf.setFillColor(...rowAltBg);
  pdf.setDrawColor(...borderLight);
  pdf.setLineWidth(0.2);
  pdf.roundedRect(rightBoxX, y - 1.5, rightBoxWidth, boxHeight, 1, 1, 'FD');

  let metaY = y + 1.5;
  for (const [label, val] of metaRows) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5.8);
    pdf.setTextColor(...slateMuted);
    pdf.text(label, rightBoxX + 2, metaY);

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...ink);
    pdf.text(String(val), rightBoxX + rightBoxWidth - 2, metaY, { align: 'right' });
    metaY += 3.4;
  }

  y = Math.max(leftY + 2, y - 1.5 + boxHeight + 3.5);

  const colQtyW = 9;
  const colUnitW = 19;
  const colAmtW = 20;
  const colDescW = contentWidth - colQtyW - colUnitW - colAmtW;

  pdf.setFillColor(...ink);
  pdf.rect(marginX, y, contentWidth, 5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(5.8);
  pdf.setTextColor(255, 255, 255);
  pdf.text('QTY', marginX + colQtyW / 2, y + 3.4, { align: 'center' });
  pdf.text('DESCRIPTION', marginX + colQtyW + 1.5, y + 3.4);
  pdf.text('UNIT', marginX + colQtyW + colDescW + colUnitW - 1.5, y + 3.4, { align: 'right' });
  pdf.text('AMOUNT', marginX + contentWidth - 1.5, y + 3.4, { align: 'right' });
  y += 5;

  for (let idx = 0; idx < order.items.length; idx++) {
    const item = order.items[idx];
    const itemName = item.product?.name || item.productName || 'Custom Print Item';
    const unitPrice = resolveReceiptUnitPrice(
      item.quantity,
      item.subtotal,
      item.overridePrice,
      item.product?.basePrice
    );

    const nameWrapped = pdf.splitTextToSize(itemName, colDescW - 3);
    const rowHeight = Math.max(5.5, nameWrapped.length * 2.8 + 2.4);

    if (idx % 2 === 1) {
      pdf.setFillColor(...rowAltBg);
      pdf.rect(marginX, y, contentWidth, rowHeight, 'F');
    }

    pdf.setDrawColor(...borderLight);
    pdf.setLineWidth(0.15);
    pdf.line(marginX, y + rowHeight, marginX + contentWidth, y + rowHeight);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.2);
    pdf.setTextColor(...ink);
    pdf.text(String(item.quantity), marginX + colQtyW / 2, y + 3.5, { align: 'center' });
    pdf.text(nameWrapped, marginX + colQtyW + 1.5, y + 3.5);

    pdf.setFont('helvetica', 'normal');
    pdf.text(
      formatPdfMoney(unitPrice),
      marginX + colQtyW + colDescW + colUnitW - 1.5,
      y + 3.5,
      { align: 'right' }
    );

    pdf.setFont('helvetica', 'bold');
    pdf.text(
      formatPdfMoney(Number(item.subtotal) || 0),
      marginX + contentWidth - 1.5,
      y + 3.5,
      { align: 'right' }
    );

    y += rowHeight;
  }

  // Anchor bottom block safely inside 148mm A6 height
  const termsBlockY = 119;
  const summaryY = Math.min(y + 4, termsBlockY - 22);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6);
  pdf.setTextColor(...ink);
  pdf.text('PAYMENT DETAILS', marginX, summaryY);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6);
  pdf.setTextColor(...slateMuted);
  pdf.text(`Method: ${order.paymentMethod}`, marginX, summaryY + 3.5);
  if (order.deliveryMethod) {
    pdf.text(`Fulfillment: ${order.deliveryMethod}`, marginX, summaryY + 7);
  }

  const totalsX = pageWidth - marginX - 50;
  let totY = summaryY;
  const drawSummaryRow = (
    label: string,
    val: string,
    opts?: { bold?: boolean; color?: [number, number, number]; topRule?: boolean }
  ) => {
    if (opts?.topRule) {
      pdf.setDrawColor(...ink);
      pdf.setLineWidth(0.35);
      pdf.line(totalsX, totY - 2, pageWidth - marginX, totY - 2);
      totY += 1;
    }
    pdf.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    pdf.setFontSize(opts?.bold ? 7 : 6);
    pdf.setTextColor(...(opts?.color || ink));
    pdf.text(label, totalsX, totY);
    pdf.text(val, pageWidth - marginX, totY, { align: 'right' });
    totY += opts?.bold ? 3.8 : 3.2;
  };

  drawSummaryRow('Subtotal', formatPdfMoney(Number(order.subtotal) || 0));
  if ((Number(order.discount) || 0) > 0) {
    drawSummaryRow('Discount', `-${formatPdfMoney(Number(order.discount) || 0)}`, {
      color: cyanDeep,
    });
  }
  drawSummaryRow('Total Amount', formatPdfMoney(Number(order.grandTotal) || 0), {
    bold: true,
    color: ink,
    topRule: true,
  });
  drawSummaryRow('Amount Paid', formatPdfMoney(Number(order.amountPaid) || 0), {
    color: [5, 150, 105],
  });
  if ((Number(order.remainingBalance) || 0) > 0) {
    drawSummaryRow('Remaining Balance', formatPdfMoney(Number(order.remainingBalance) || 0), {
      bold: true,
      color: [190, 18, 60],
    });
  }

  pdf.setDrawColor(...borderLight);
  pdf.setLineWidth(0.2);
  pdf.line(marginX, termsBlockY, pageWidth - marginX, termsBlockY);

  let termY = termsBlockY + 3.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6);
  pdf.setTextColor(...ink);
  pdf.text('TERMS & CONDITIONS', marginX, termY);
  termY += 3.2;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(5.5);
  pdf.setTextColor(...slateMuted);
  RECEIPT_TERMS.forEach((term, idx) => {
    const wrapped = pdf.splitTextToSize(`${idx + 1}. ${term}`, contentWidth);
    pdf.text(wrapped, marginX, termY);
    termY += wrapped.length * 2.7;
  });

  pdf.save(`JKM-Receipt-${order.id}.pdf`);
}

export async function downloadFormalReceiptImage(
  element: HTMLElement,
  order: Order
): Promise<void> {
  await exportElementAsImage(element, {
    fileName: `JKM-Receipt-${order.id}`,
    scale: 4,
    backgroundColor: '#ffffff',
  });
}
