/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronLeft, ChevronRight, Download, Loader2, Check, ShoppingBag } from 'lucide-react';
import { downloadAsset, normalizeAssetUrl, slugifyFilenamePart } from '../utils/downloadUtils';
import { useToast } from './Toast';

export interface LightboxItem {
  url: string;
  title: string;
  description?: string;
  category?: string;
  downloadFilename?: string;
  productRef?: string;
}

interface ImageLightboxProps {
  items: LightboxItem[];
  currentIndex: number | null;
  onClose: () => void;
  onNavigate: (newIndex: number) => void;
  onOrderItem?: (productName: string) => void;
  allowDownload?: boolean;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  items,
  currentIndex,
  onClose,
  onNavigate,
  onOrderItem,
  allowDownload = true,
}) => {
  const { toast } = useToast();
  const [isDownloading, setIsDownloading] = useState(false);
  const [justDownloaded, setJustDownloaded] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const isOpen = currentIndex !== null && currentIndex >= 0 && currentIndex < items.length;
  const currentItem = isOpen ? items[currentIndex] : null;
  const hasPrev = isOpen && items.length > 1;
  const hasNext = isOpen && items.length > 1;

  const goPrev = () => {
    if (!isOpen || items.length <= 1) return;
    onNavigate((currentIndex - 1 + items.length) % items.length);
  };

  const goNext = () => {
    if (!isOpen || items.length <= 1) return;
    onNavigate((currentIndex + 1) % items.length);
  };

  useEffect(() => {
    setJustDownloaded(false);
  }, [currentIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, currentIndex, items.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartX.current = e.touches[0].clientX;
      touchStartY.current = e.touches[0].clientY;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = touchStartX.current - e.changedTouches[0].clientX;
    const dy = Math.abs(touchStartY.current - e.changedTouches[0].clientY);
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) > 45 && dy < 75) {
      if (dx > 0) goNext();
      else goPrev();
    }
  };

  const handleDownload = async () => {
    if (!currentItem || isDownloading) return;
    const fallbackSlug = `jkm-${slugifyFilenamePart(currentItem.title || 'print-image')}`;
    await downloadAsset({
      url: currentItem.url,
      filename: currentItem.downloadFilename || fallbackSlug,
      onStart: () => setIsDownloading(true),
      onSuccess: (savedName) => {
        setIsDownloading(false);
        setJustDownloaded(true);
        toast.success(`Downloaded original file: ${savedName}`);
        window.setTimeout(() => setJustDownloaded(false), 2500);
      },
      onError: (errMsg) => {
        setIsDownloading(false);
        toast.error(errMsg || 'Could not download original image.');
      },
    });
  };

  return (
    <AnimatePresence>
      {isOpen && currentItem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-[#090D16]/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={currentItem.title}
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="bg-white border border-slate-200 rounded-2xl overflow-hidden max-w-5xl w-full max-h-[92vh] shadow-2xl flex flex-col lg:flex-row"
          >
            {/* Original Uncropped Image Canvas */}
            <div className="relative flex-1 bg-[#0F172A] flex items-center justify-center min-h-[280px] sm:min-h-[420px] max-h-[60vh] lg:max-h-[84vh] p-4 sm:p-6 select-none">
              <AnimatePresence mode="wait">
                <motion.img
                  key={currentItem.url}
                  initial={{ opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.985 }}
                  transition={{ duration: 0.16 }}
                  src={normalizeAssetUrl(currentItem.url)}
                  alt={currentItem.title}
                  className="max-w-full max-h-[54vh] lg:max-h-[76vh] w-auto h-auto object-contain rounded-lg"
                  referrerPolicy="no-referrer"
                />
              </AnimatePresence>

              {/* Top Mobile Close & Counter */}
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                {items.length > 1 ? (
                  <span className="pointer-events-auto px-2.5 py-1 rounded-md bg-[#0F172A]/90 border border-slate-700 text-slate-100 text-xs font-mono tabular-nums">
                    {currentIndex + 1} / {items.length}
                  </span>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="pointer-events-auto lg:hidden min-w-[44px] min-h-[44px] rounded-full bg-[#0F172A]/90 hover:bg-[#FCC302] text-slate-100 hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Close image viewer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Prev / Next Controls */}
              {hasPrev && (
                <button
                  type="button"
                  onClick={goPrev}
                  className="absolute left-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-[#0F172A]/90 hover:bg-[#FCC302] text-slate-100 hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer shadow-md border border-slate-700"
                  aria-label="Previous image"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {hasNext && (
                <button
                  type="button"
                  onClick={goNext}
                  className="absolute right-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-[#0F172A]/90 hover:bg-[#FCC302] text-slate-100 hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer shadow-md border border-slate-700"
                  aria-label="Next image"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Metadata & Actions Panel */}
            <div className="lg:w-80 xl:w-96 p-5 sm:p-6 flex flex-col justify-between gap-5 border-t lg:border-t-0 lg:border-l border-slate-200 bg-[#F8FAFC]">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-xs font-medium text-slate-600 flex items-center gap-2">
                    <span>{currentItem.category || 'JKM Showcase'}</span>
                    {items.length > 1 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {currentIndex + 1} of {items.length}
                        </span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="hidden lg:flex min-w-[40px] min-h-[40px] -mt-1 -mr-1 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-slate-200/70 items-center justify-center transition-colors cursor-pointer"
                    aria-label="Close image viewer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <h3 className="font-display font-bold text-lg sm:text-xl text-[#0F172A] leading-snug">
                  {currentItem.title}
                </h3>

                {currentItem.description && (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {currentItem.description}
                  </p>
                )}

                {items.length > 1 && (
                  <p className="text-xs text-slate-500 hidden sm:block">
                    Use Left/Right arrow keys or swipe on mobile to browse images. Press Esc to close.
                  </p>
                )}
              </div>

              <div className="space-y-2.5 pt-4 border-t border-slate-200">
                {allowDownload && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={isDownloading}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Preparing Original File...</span>
                      </>
                    ) : justDownloaded ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Downloaded Original</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        <span>Download Original</span>
                      </>
                    )}
                  </button>
                )}

                {onOrderItem && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = currentItem.productRef || currentItem.title;
                      onClose();
                      onOrderItem(target);
                    }}
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      allowDownload
                        ? 'bg-[#FCC302] hover:bg-[#EAB308] text-[#0F172A]'
                        : 'bg-[#0F172A] hover:bg-[#1E293B] text-white'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Order Similar Print</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
