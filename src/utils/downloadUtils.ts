/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface DownloadAssetOptions {
  url: string;
  filename?: string;
  onStart?: () => void;
  onSuccess?: (resolvedFilename: string) => void;
  onError?: (message: string) => void;
}

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp',
  'image/tiff': '.tiff',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
};

const activeDownloadKeys = new Set<string>();

/**
 * Safely encodes local public paths (e.g. "/wallet 1.jpg" -> "/wallet%201.jpg")
 * without double-encoding already valid URLs or data/blob URIs.
 */
export function normalizeAssetUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash
    .split('/')
    .map((segment, index) => (index === 0 ? '' : encodeURIComponent(decodeURIComponentSafe(segment))))
    .join('/');
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function slugifyFilenamePart(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function getExtensionFromUrl(url: string): string {
  if (url.startsWith('data:')) {
    const match = /^data:([^;,]+)/i.exec(url);
    const mime = match?.[1]?.toLowerCase() || '';
    return MIME_TO_EXTENSION[mime] || '';
  }
  try {
    const parsed = new URL(url, window.location.origin);
    const pathname = parsed.pathname;
    const dotIndex = pathname.lastIndexOf('.');
    if (dotIndex !== -1) {
      const ext = pathname.slice(dotIndex).toLowerCase();
      if (/^\.[a-z0-9]{1,6}$/.test(ext)) {
        return ext;
      }
    }
  } catch {
    // Ignore parse error and fallback
  }
  return '';
}

function buildFinalFilename(
  preferredName: string | undefined,
  sourceUrl: string,
  mimeType: string
): string {
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const mimeExt = MIME_TO_EXTENSION[cleanMime] || '';
  const urlExt = getExtensionFromUrl(sourceUrl);

  // Preserve original format: MIME type wins if valid, otherwise URL extension
  const originalExt = mimeExt || urlExt || '';

  const fallbackStem = (() => {
    if (sourceUrl.startsWith('data:') || sourceUrl.startsWith('blob:')) {
      return 'jkm-print-file';
    }
    try {
      const parsed = new URL(sourceUrl, window.location.origin);
      const rawBase = decodeURIComponentSafe(parsed.pathname.split('/').pop() || 'jkm-print-asset');
      const dotIdx = rawBase.lastIndexOf('.');
      return dotIdx > 0 ? rawBase.slice(0, dotIdx) : rawBase;
    } catch {
      return 'jkm-print-asset';
    }
  })();

  const rawPreferred = (preferredName || fallbackStem).trim();
  const sanitized = rawPreferred
    .replace(/[\r\n"/\\:*?<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const dotIdx = sanitized.lastIndexOf('.');
  const existingExt = dotIdx > 0 ? sanitized.slice(dotIdx).toLowerCase() : '';
  const stem = dotIdx > 0 ? sanitized.slice(0, dotIdx) : sanitized;

  // Never spoof a mismatched extension when we know the real format
  const finalExt = originalExt || existingExt || '.jpg';
  const finalStem = stem || 'jkm-print-asset';
  return `${finalStem}${finalExt}`;
}

function dataUriToBlob(dataUri: string): Blob {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid data URI format');
  }
  const header = dataUri.slice(5, commaIdx);
  const payload = dataUri.slice(commaIdx + 1);
  const isBase64 = header.includes(';base64');
  const mimeType = header.split(';')[0] || 'application/octet-stream';

  if (isBase64) {
    const binaryString = window.atob(payload);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  }

  return new Blob([decodeURIComponent(payload)], { type: mimeType });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 4000);
}

/**
 * Reliable, format-preserving original file downloader.
 * - Preserves original format and full resolution (no screenshot re-encoding)
 * - Handles data:, blob:, same-origin public assets, and remote CORS-protected URLs
 * - Deduplicates rapid double-clicks
 */
export async function downloadAsset(options: DownloadAssetOptions): Promise<boolean> {
  const { url, filename, onStart, onSuccess, onError } = options;
  const trimmedUrl = (url || '').trim();
  if (!trimmedUrl) {
    onError?.('No downloadable file URL was provided.');
    return false;
  }

  const dedupeKey = `${trimmedUrl}::${filename || ''}`;
  if (activeDownloadKeys.has(dedupeKey)) {
    return false;
  }

  activeDownloadKeys.add(dedupeKey);
  onStart?.();

  try {
    let blob: Blob;
    const normalizedUrl = normalizeAssetUrl(trimmedUrl);

    if (normalizedUrl.startsWith('data:')) {
      blob = dataUriToBlob(normalizedUrl);
    } else if (normalizedUrl.startsWith('blob:')) {
      const response = await fetch(normalizedUrl);
      if (!response.ok) {
        throw new Error('Unable to read local file preview.');
      }
      blob = await response.blob();
    } else if (/^https?:\/\//i.test(normalizedUrl)) {
      const parsed = new URL(normalizedUrl);
      const isSameOrigin = parsed.origin === window.location.origin;

      if (isSameOrigin) {
        const response = await fetch(normalizedUrl, { cache: 'no-cache' });
        if (!response.ok) {
          throw new Error(`File not found (${response.status}).`);
        }
        const contentType = response.headers.get('content-type') || '';
        if (contentType.toLowerCase().includes('text/html')) {
          throw new Error('Requested asset path resolved to an HTML page instead of an image or file.');
        }
        blob = await response.blob();
      } else {
        // Attempt direct CORS fetch first; fall back to backend proxy if blocked by CORS
        try {
          const response = await fetch(normalizedUrl, { mode: 'cors' });
          if (!response.ok) {
            throw new Error(`Remote file returned ${response.status}`);
          }
          const contentType = response.headers.get('content-type') || '';
          if (contentType.toLowerCase().includes('text/html')) {
            throw new Error('Remote link returned a webpage instead of a direct file.');
          }
          blob = await response.blob();
        } catch {
          const proxyUrl = `/api/download-proxy?url=${encodeURIComponent(normalizedUrl)}${
            filename ? `&filename=${encodeURIComponent(filename)}` : ''
          }`;
          const proxyResp = await fetch(proxyUrl);
          if (!proxyResp.ok) {
            let reason = `Download failed (${proxyResp.status})`;
            try {
              const errJson = await proxyResp.json();
              if (errJson?.error) reason = errJson.error;
            } catch {
              // ignore non-json
            }
            throw new Error(reason);
          }
          blob = await proxyResp.blob();
        }
      }
    } else {
      // Relative path such as "/wallet%201.jpg"
      const response = await fetch(normalizedUrl, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`File not found (${response.status}).`);
      }
      const contentType = response.headers.get('content-type') || '';
      if (contentType.toLowerCase().includes('text/html')) {
        throw new Error('Requested asset could not be found.');
      }
      blob = await response.blob();
    }

    if (blob.size === 0) {
      throw new Error('Downloaded file is empty.');
    }

    const finalFilename = buildFinalFilename(filename, normalizedUrl, blob.type);
    triggerBlobDownload(blob, finalFilename);
    onSuccess?.(finalFilename);
    return true;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to download file.';
    onError?.(message);
    return false;
  } finally {
    activeDownloadKeys.delete(dedupeKey);
  }
}

/**
 * Converts a File object to a Data URL so uploaded files remain viewable & downloadable across sessions.
 */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}
