import React, { useState, useRef } from 'react';
import { MoveHorizontal } from 'lucide-react';

export const BeforeAfterSlider: React.FC = () => {
  const [sliderPosition, setSliderPosition] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleMove = (clientX: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const position = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPosition(position);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length > 0) {
      handleMove(e.touches[0].clientX);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (e.buttons === 1) {
      handleMove(e.clientX);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    handleMove(e.clientX);
  };

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="relative aspect-video w-full rounded-2xl overflow-hidden border border-slate-200 bg-[#0F172A] select-none cursor-ew-resize"
        onMouseMove={handleMouseMove}
        onMouseDown={handleMouseDown}
        onTouchMove={handleTouchMove}
      >
        {/* Before Image (Uncalibrated source) */}
        <div className="absolute inset-0">
          <img
            src="/colored.jpg"
            alt="Raw uncalibrated customer file"
            className="w-full h-full object-cover filter blur-[1.2px] saturate-[72%] contrast-[88%] brightness-[90%]"
            referrerPolicy="no-referrer"
          />
          <div className="absolute top-3 left-3 bg-[#0F172A]/90 text-slate-100 text-xs font-medium px-3 py-1.5 rounded-md z-10">
            Raw File (Uncalibrated)
          </div>
        </div>

        {/* After Image (Studio calibrated output) */}
        <div
          className="absolute inset-0 z-10"
          style={{ clipPath: `polygon(0 0, ${sliderPosition}% 0, ${sliderPosition}% 100%, 0 100%)` }}
        >
          <img
            src="/colored.jpg"
            alt="Studio color calibrated print output"
            className="w-full h-full object-cover filter saturate-[112%] contrast-[106%] brightness-[103%]"
            referrerPolicy="no-referrer"
          />
          <div className="absolute top-3 right-3 bg-[#0F172A] text-white text-xs font-semibold px-3 py-1.5 rounded-md z-20 border border-[#FCC302]/70">
            JKM Color Calibrated
          </div>
        </div>

        {/* Divider */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white cursor-ew-resize flex items-center justify-center z-30"
          style={{ left: `${sliderPosition}%` }}
        >
          <div className="w-9 h-9 rounded-full bg-white text-[#0F172A] border-2 border-[#FCC302] flex items-center justify-center shadow-md select-none">
            <MoveHorizontal className="w-4 h-4" />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 text-xs text-slate-600">
        <span>Drag slider to compare pre-flight color calibration</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(sliderPosition)}
          onChange={(e) => setSliderPosition(Number(e.target.value))}
          aria-label="Adjust color calibration comparison slider"
          className="w-32 accent-[#0284C7] cursor-pointer"
        />
      </div>
    </div>
  );
};
