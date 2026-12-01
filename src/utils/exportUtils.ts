/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

export interface ExportOptions {
  fileName: string;
  pdfWidthMm?: number;
  scale?: number;
  backgroundColor?: string;
}

const UNSUPPORTED_COLOR_FN_RE = /\b(oklch|oklab|lch|lab|color-mix|color)\(/i;
const UNSUPPORTED_COLOR_FN_GLOBAL_RE = /\b(oklch|oklab|lch|lab|color-mix|color)\(/gi;

const HTML2CANVAS_COLOR_PROPERTIES = [
  'color',
  'background-color',
  'background-image',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
  'text-decoration-color',
  'box-shadow',
  'text-shadow',
  '-webkit-text-stroke-color',
  'list-style-image',
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
];

let cachedColorCtx: CanvasRenderingContext2D | null = null;

function getColorProbeContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!cachedColorCtx) {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    cachedColorCtx = canvas.getContext('2d', { willReadFrequently: true });
  }
  return cachedColorCtx;
}

function hasUnsupportedColorFunction(value: string): boolean {
  return Boolean(value && UNSUPPORTED_COLOR_FN_RE.test(value));
}

function resolveColorToRgba(rawColor: string): string {
  const trimmed = rawColor.trim();
  if (!trimmed || typeof document === 'undefined') return trimmed;
  if (/^rgba?\(/i.test(trimmed) || /^#[0-9a-f]{3,8}$/i.test(trimmed)) {
    return trimmed;
  }

  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && !CSS.supports('color', trimmed)) {
    return trimmed;
  }

  const ctx = getColorProbeContext();
  if (!ctx) return 'rgb(0, 0, 0)';

  ctx.fillStyle = 'rgba(0, 0, 0, 0)';
  ctx.fillStyle = trimmed;
  const serialized = String(ctx.fillStyle || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(serialized) || /^rgba?\(/i.test(serialized)) {
    return serialized;
  }

  // Fallback for wide-gamut browsers that preserve oklch/color(srgb ...) in ctx.fillStyle
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = trimmed;
  ctx.fillRect(0, 0, 1, 1);
  const data = ctx.getImageData(0, 0, 1, 1).data;
  const [r, g, b, a] = [data[0], data[1], data[2], data[3]];
  if (a === 0) return 'rgba(0, 0, 0, 0)';
  if (a === 255) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${Number((a / 255).toFixed(4))})`;
}

function sanitizeColorFunctionsInString(value: string): string {
  if (!hasUnsupportedColorFunction(value)) return value;

  let result = '';
  let i = 0;
  while (i < value.length) {
    UNSUPPORTED_COLOR_FN_GLOBAL_RE.lastIndex = i;
    const match = UNSUPPORTED_COLOR_FN_GLOBAL_RE.exec(value);
    if (!match) {
      result += value.slice(i);
      break;
    }

    const matchStart = match.index;
    const prevChar = matchStart > 0 ? value[matchStart - 1] : '';
    if (prevChar === '-' || /[a-zA-Z0-9_]/.test(prevChar)) {
      result += value.slice(i, matchStart + match[0].length);
      i = matchStart + match[0].length;
      continue;
    }

    result += value.slice(i, matchStart);
    let depth = 1;
    let j = matchStart + match[0].length;
    while (j < value.length && depth > 0) {
      if (value[j] === '(') depth++;
      else if (value[j] === ')') depth--;
      j++;
    }

    if (depth === 0) {
      const fullCall = value.slice(matchStart, j);
      if (fullCall.includes('var(')) {
        result += fullCall;
      } else {
        result += resolveColorToRgba(fullCall);
      }
      i = j;
    } else {
      result += value.slice(matchStart);
      break;
    }
  }

  return result;
}

function sanitizeClonedDocumentColors(clonedDoc: Document, clonedElement: HTMLElement): void {
  // 1. Rewrite inline <style> declarations containing static oklch/oklab/color-mix tokens
  const styleElements = Array.from(clonedDoc.querySelectorAll('style'));
  for (const styleEl of styleElements) {
    const text = styleEl.textContent;
    if (text && hasUnsupportedColorFunction(text)) {
      styleEl.textContent = sanitizeColorFunctionsInString(text);
    }
  }

  // 2. Collect all nodes whose computed styles html2canvas will inspect
  const clonedView = clonedDoc.defaultView || window;
  const targets = new Set<Element>();
  if (clonedDoc.documentElement) targets.add(clonedDoc.documentElement);
  if (clonedDoc.body) targets.add(clonedDoc.body);

  let cursor: HTMLElement | null = clonedElement;
  while (cursor) {
    targets.add(cursor);
    cursor = cursor.parentElement;
  }

  for (const child of Array.from(clonedElement.querySelectorAll('*'))) {
    targets.add(child);
  }

  // 3. Bake resolved rgb/rgba values directly onto cloned elements so html2canvas never parses oklch/oklab
  for (const el of targets) {
    const styledEl = el as HTMLElement | SVGElement;
    if (!styledEl.style) continue;

    const computed = clonedView.getComputedStyle(el);
    for (const prop of HTML2CANVAS_COLOR_PROPERTIES) {
      const val = computed.getPropertyValue(prop);
      if (val && hasUnsupportedColorFunction(val)) {
        const sanitized = sanitizeColorFunctionsInString(val);
        if (sanitized && sanitized !== val) {
          styledEl.style.setProperty(prop, sanitized, 'important');
        }
      }
    }
  }
}

export async function prepareElementForCapture(element: HTMLElement): Promise<void> {
  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch (err) {
    console.warn('Font loading check completed with warning:', err);
  }

  const imgElements = Array.from(element.querySelectorAll('img'));
  if (imgElements.length > 0) {
    await Promise.all(
      imgElements.map((img) => {
        if (img.complete && img.naturalHeight !== 0) {
          return Promise.resolve();
        }
        return new Promise<void>((resolve) => {
          const timer = setTimeout(() => resolve(), 3000);
          img.onload = () => {
            clearTimeout(timer);
            resolve();
          };
          img.onerror = () => {
            clearTimeout(timer);
            resolve();
          };
        });
      })
    );
  }

  await new Promise((resolve) => setTimeout(resolve, 150));
}

export async function renderElementToCanvas(
  element: HTMLElement,
  options: ExportOptions
): Promise<HTMLCanvasElement> {
  const isFixedReceipt = element.id.includes('printable-receipt');
  let targetForCapture = element;
  let offscreenHost: HTMLDivElement | null = null;

  if (isFixedReceipt) {
    offscreenHost = document.createElement('div');
    offscreenHost.setAttribute('aria-hidden', 'true');
    offscreenHost.style.position = 'fixed';
    offscreenHost.style.left = '-10000px';
    offscreenHost.style.top = '0px';
    offscreenHost.style.width = '420px';
    offscreenHost.style.height = '592px';
    offscreenHost.style.overflow = 'visible';
    offscreenHost.style.pointerEvents = 'none';
    offscreenHost.style.zIndex = '-1';

    const clone = element.cloneNode(true) as HTMLElement;
    clone.id = `${element.id}-offscreen-capture`;
    clone.style.transform = 'none';
    clone.style.margin = '0';
    offscreenHost.appendChild(clone);
    document.body.appendChild(offscreenHost);
    targetForCapture = clone;
  }

  try {
    await prepareElementForCapture(targetForCapture);
    targetForCapture.classList.add('is-exporting');
    await new Promise((resolve) => setTimeout(resolve, 100));

    return await html2canvas(targetForCapture, {
      backgroundColor: options.backgroundColor || '#ffffff',
      scale: options.scale || 3,
      useCORS: true,
      allowTaint: false,
      logging: false,
      scrollX: 0,
      scrollY: 0,
      ...(isFixedReceipt
        ? {
            x: 0,
            y: 0,
            width: 420,
            height: 592,
            windowWidth: 1280,
            windowHeight: 900,
          }
        : {
            windowWidth: targetForCapture.scrollWidth || targetForCapture.offsetWidth,
            windowHeight: targetForCapture.scrollHeight || targetForCapture.offsetHeight,
          }),
      onclone: (clonedDoc, clonedElement) => {
        const target =
          (targetForCapture.id ? clonedDoc.getElementById(targetForCapture.id) : null) ||
          clonedElement;
        if (target) {
          if (isFixedReceipt) {
            if (clonedDoc.documentElement) clonedDoc.documentElement.scrollTop = 0;
            if (clonedDoc.body) {
              clonedDoc.body.scrollTop = 0;
              clonedDoc.body.style.margin = '0';
            }
            if (target.parentElement) {
              target.parentElement.style.left = '0px';
              target.parentElement.style.top = '0px';
              target.parentElement.style.zIndex = '99999';
              target.parentElement.style.transform = 'none';
              target.parentElement.style.overflow = 'visible';
            }
            target.style.overflow = 'hidden';
            target.style.width = '420px';
            target.style.height = '592px';
          } else {
            target.style.overflow = 'visible';
            target.style.maxHeight = 'none';
            target.style.height = 'auto';
          }
          target.style.boxShadow = 'none';
          target.style.transform = 'none';
          sanitizeClonedDocumentColors(clonedDoc, target);
        } else {
          sanitizeClonedDocumentColors(clonedDoc, clonedElement);
        }
      },
    });
  } finally {
    targetForCapture.classList.remove('is-exporting');
    if (offscreenHost && offscreenHost.parentNode) {
      offscreenHost.parentNode.removeChild(offscreenHost);
    }
  }
}

export async function exportElementAsImage(
  element: HTMLElement,
  options: ExportOptions
): Promise<void> {
  const canvas = await renderElementToCanvas(element, options);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 1.0));
  const finalName = options.fileName.endsWith('.png') ? options.fileName : `${options.fileName}.png`;

  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = finalName;
    link.href = objectUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  } else {
    const dataUrl = canvas.toDataURL('image/png', 1.0);
    const link = document.createElement('a');
    link.download = finalName;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export async function exportElementAsPDF(
  element: HTMLElement,
  options: ExportOptions
): Promise<void> {
  const canvas = await renderElementToCanvas(element, options);

  const imgData = canvas.toDataURL('image/png', 1.0);
  const baseWidthMm = options.pdfWidthMm || 105;
  const exactHeightMm = (canvas.height * baseWidthMm) / canvas.width;
  const orientation = exactHeightMm >= baseWidthMm ? 'portrait' : 'landscape';

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [baseWidthMm, exactHeightMm],
    compress: true,
  });

  pdf.addImage(imgData, 'PNG', 0, 0, baseWidthMm, exactHeightMm, undefined, 'FAST');

  const finalFileName = options.fileName.endsWith('.pdf')
    ? options.fileName
    : `${options.fileName}.pdf`;
  pdf.save(finalFileName);
}
