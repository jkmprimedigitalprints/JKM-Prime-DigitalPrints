/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface BrandWavesProps {
  variant?: 'backdrop' | 'section-top' | 'section-bottom' | 'hero';
  className?: string;
}

/**
 * Subtle flowing SVG wave decorations tailored to the JKM Prime Digital Prints palette.
 * Designed strictly as background accents with pointer-events-none so layout & readability stay crisp.
 */
export const BrandWaves: React.FC<BrandWavesProps> = ({
  variant = 'backdrop',
  className = '',
}) => {
  if (variant === 'section-top') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none w-full overflow-hidden leading-none ${className}`}
      >
        <svg
          viewBox="0 0 1440 100"
          preserveAspectRatio="none"
          className="w-full h-10 sm:h-14 md:h-20 block"
        >
          <path
            d="M0,48 C240,95 480,5 720,42 C960,78 1200,14 1440,52 L1440,100 L0,100 Z"
            fill="#9CBBFC"
            fillOpacity="0.32"
          />
          <path
            d="M0,64 C320,24 640,96 960,54 C1180,26 1320,68 1440,58 L1440,100 L0,100 Z"
            fill="#F4FAFE"
            fillOpacity="0.92"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'section-bottom') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none w-full overflow-hidden leading-none ${className}`}
      >
        <svg
          viewBox="0 0 1440 100"
          preserveAspectRatio="none"
          className="w-full h-10 sm:h-14 md:h-20 block"
        >
          <path
            d="M0,0 L1440,0 L1440,46 C1200,82 960,12 720,48 C480,84 240,18 0,56 Z"
            fill="#F4FAFE"
            fillOpacity="0.90"
          />
          <path
            d="M0,18 C280,68 560,6 880,44 C1120,72 1300,26 1440,40"
            fill="none"
            stroke="#9CBBFC"
            strokeWidth="2"
            strokeOpacity="0.5"
          />
        </svg>
      </div>
    );
  }

  if (variant === 'hero') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none absolute inset-0 overflow-hidden ${className}`}
      >
        {/* Top flowing ribbon */}
        <svg
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          className="absolute top-0 left-0 w-full h-64 sm:h-80 opacity-70"
        >
          <path
            d="M0,0 L1440,0 L1440,145 C1180,225 940,65 660,155 C410,235 185,120 0,185 Z"
            fill="#9CBBFC"
            fillOpacity="0.22"
          />
          <path
            d="M0,165 C220,90 480,230 780,140 C1050,60 1260,185 1440,125"
            fill="none"
            stroke="#4840A3"
            strokeWidth="1.5"
            strokeOpacity="0.14"
          />
          <path
            d="M0,190 C280,115 530,255 840,165 C1090,92 1280,205 1440,152"
            fill="none"
            stroke="#F9CD6A"
            strokeWidth="2"
            strokeOpacity="0.45"
          />
        </svg>

        {/* Bottom wave framing */}
        <svg
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-36 sm:h-48 opacity-85"
        >
          <path
            d="M0,110 C280,35 560,175 880,95 C1140,30 1300,130 1440,85 L1440,220 L0,220 Z"
            fill="#4840A3"
            fillOpacity="0.06"
          />
          <path
            d="M0,145 C320,85 620,195 960,130 C1180,88 1330,155 1440,125 L1440,220 L0,220 Z"
            fill="#9CBBFC"
            fillOpacity="0.28"
          />
        </svg>
      </div>
    );
  }

  // Default full-viewport subtle backdrop pattern for public pages & admin workspace
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none fixed inset-0 overflow-hidden z-0 ${className}`}
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <path
          d="M0,120 C260,40 520,210 820,130 C1080,60 1280,170 1440,105 L1440,0 L0,0 Z"
          fill="#9CBBFC"
          fillOpacity="0.22"
        />
        <path
          d="M0,360 C320,290 620,440 940,345 C1190,270 1330,375 1440,335"
          fill="none"
          stroke="#4840A3"
          strokeWidth="1.25"
          strokeOpacity="0.09"
        />
        <path
          d="M0,385 C340,315 640,465 960,370 C1210,295 1340,400 1440,360"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeOpacity="0.6"
        />
        <path
          d="M0,700 C290,625 580,785 900,690 C1150,615 1310,730 1440,670 L1440,900 L0,900 Z"
          fill="#4840A3"
          fillOpacity="0.05"
        />
        <path
          d="M0,765 C320,705 620,835 960,750 C1190,695 1330,785 1440,745 L1440,900 L0,900 Z"
          fill="#9CBBFC"
          fillOpacity="0.22"
        />
        <path
          d="M0,745 C310,670 610,810 950,720 C1185,660 1325,760 1440,715"
          fill="none"
          stroke="#F9CD6A"
          strokeWidth="1.5"
          strokeOpacity="0.4"
        />
      </svg>
    </div>
  );
};
