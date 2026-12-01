import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Film, HelpCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { landingPageReelsCol } from '../lib/firebase';
import { onSnapshot } from 'firebase/firestore';
import { DEFAULT_REELS } from '../utils/data';

interface ReelItem {
  id: string;
  title: string;
  facebookUrl: string;
  order?: number;
}

export function FacebookReelsSlider() {
  const [reels, setReels] = useState<ReelItem[]>(DEFAULT_REELS);
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const minSwipeDistance = 50;

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      landingPageReelsCol,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: ReelItem[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            list.push({
              id: docSnap.id,
              title: data.title || 'JKM Prime Reel',
              facebookUrl: data.facebookUrl || `https://www.facebook.com/reel/${docSnap.id}`,
              order: data.order ?? 0,
            });
          });
          list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          setReels(list);
        } else {
          const saved = localStorage.getItem('jkm_reels_list');
          if (saved) {
            try {
              setReels(JSON.parse(saved));
            } catch {
              setReels(DEFAULT_REELS);
            }
          } else {
            setReels(DEFAULT_REELS);
          }
        }
      },
      () => {
        const saved = localStorage.getItem('jkm_reels_list');
        if (saved) {
          try {
            setReels(JSON.parse(saved));
          } catch {
            setReels(DEFAULT_REELS);
          }
        } else {
          setReels(DEFAULT_REELS);
        }
      }
    );

    return () => unsub();
  }, []);

  const getVisibleSlides = () => {
    if (windowWidth < 640) return 1;
    if (windowWidth < 1024) return 2;
    return 3;
  };

  const visibleSlides = getVisibleSlides();
  const maxIndex = Math.max(0, reels.length - visibleSlides);

  const handlePrev = () => setCurrentIndex((prev) => Math.max(0, prev - 1));
  const handleNext = () => setCurrentIndex((prev) => Math.min(maxIndex, prev + 1));

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    if (distance > minSwipeDistance) handleNext();
    else if (distance < -minSwipeDistance) handlePrev();
  };

  return (
    <div className="w-full relative space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-200">
          <Film className="w-4 h-4 text-[#FCC302]" />
          <span className="tabular-nums">
            Showing {reels.length > 0 ? currentIndex + 1 : 0}–{Math.min(currentIndex + visibleSlides, reels.length)} of {reels.length} reels
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className={`min-w-[40px] min-h-[40px] rounded-lg border flex items-center justify-center transition-colors ${
              currentIndex === 0
                ? 'border-slate-700 text-slate-500 cursor-not-allowed'
                : 'border-slate-600 text-slate-100 bg-[#1E293B] hover:bg-[#FCC302] hover:text-[#0F172A] hover:border-[#FCC302] cursor-pointer'
            }`}
            aria-label="Previous reels"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            disabled={currentIndex >= maxIndex}
            className={`min-w-[40px] min-h-[40px] rounded-lg border flex items-center justify-center transition-colors ${
              currentIndex >= maxIndex
                ? 'border-slate-700 text-slate-500 cursor-not-allowed'
                : 'border-slate-600 text-slate-100 bg-[#1E293B] hover:bg-[#FCC302] hover:text-[#0F172A] hover:border-[#FCC302] cursor-pointer'
            }`}
            aria-label="Next reels"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="overflow-hidden relative rounded-2xl border border-slate-700/80 bg-[#1E293B] p-4 sm:p-5"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="relative overflow-hidden w-full">
          <motion.div
            className="flex gap-4 sm:gap-5"
            animate={{ x: `-${currentIndex * (100 / visibleSlides)}%` }}
            transition={{ type: 'spring', damping: 26, stiffness: 170 }}
            style={{
              width: `${(Math.max(reels.length, 1) / visibleSlides) * 100}%`,
            }}
          >
            {reels.map((reel) => (
              <div
                key={reel.id}
                className="relative flex flex-col bg-[#0F172A] rounded-xl overflow-hidden border border-slate-700/80"
                style={{
                  width: `calc(${100 / Math.max(reels.length, 1)}% - ${(16 * (visibleSlides - 1)) / visibleSlides}px)`,
                }}
              >
                <div className="bg-[#090D16] px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-100 truncate">{reel.title}</span>
                </div>

                <div className="relative aspect-[9/16] w-full bg-[#090D16] overflow-hidden flex items-center justify-center">
                  <iframe
                    src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(reel.facebookUrl)}&show_text=false&width=280`}
                    title={reel.title}
                    className="w-full h-full absolute inset-0 z-10 border-0"
                    scrolling="no"
                    allowFullScreen
                    allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                  />
                </div>

                <div className="p-3 bg-[#090D16] border-t border-slate-800">
                  <a
                    href={reel.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[40px] bg-[#1E293B] hover:bg-[#FCC302] hover:text-[#0F172A] text-slate-100 border border-slate-700 font-semibold text-xs py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Watch on Facebook</span>
                  </a>
                </div>
              </div>
            ))}
          </motion.div>
        </div>
      </div>

      <div className="bg-[#1E293B] border border-slate-700/80 rounded-xl p-3.5 flex items-start gap-2.5 max-w-2xl">
        <HelpCircle className="w-4 h-4 text-[#FCC302] shrink-0 mt-0.5" />
        <p className="text-xs text-slate-300 leading-relaxed">
          If your browser blocks embedded Facebook video previews, click <strong className="text-white">Watch on Facebook</strong> beneath any clip to open the reel directly.
        </p>
      </div>
    </div>
  );
}
