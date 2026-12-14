import React from 'react';

interface ArcadeEmblemProps {
  compact?: boolean;
}

export const ArcadeEmblem: React.FC<ArcadeEmblemProps> = ({ compact = false }) => {
  return (
    <div className="flex flex-col items-center text-center select-none">
      {/* Dual Speed Chevron Vector Crest */}
      <div className="mb-3 flex items-center gap-3" aria-hidden="true">
        <span className="h-[2px] w-10 bg-gradient-to-r from-transparent to-cyan-400 sm:w-14" />
        <svg
          width="36"
          height="18"
          viewBox="0 0 36 18"
          fill="none"
          className="arcade-glow-cyan text-cyan-400"
        >
          <path
            d="M2 15L10 3H16L8 15H2Z"
            fill="currentColor"
          />
          <path
            d="M14 15L22 3H28L20 15H14Z"
            fill="#F472B6"
          />
          <path
            d="M26 15L31 7.5H34.5L29.5 15H26Z"
            fill="#FACC15"
          />
        </svg>
        <span className="h-[2px] w-10 bg-gradient-to-l from-transparent to-pink-500 sm:w-14" />
      </div>

      {/* Main Kinetic Title */}
      <div className="arcade-title-glow relative">
        <h1
          className={`font-display font-bold italic tracking-[0.06em] uppercase leading-none ${
            compact ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-7xl'
          }`}
        >
          <span className="bg-gradient-to-b from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent">
            NEON
          </span>{' '}
          <span className="bg-gradient-to-r from-cyan-400 via-fuchsia-400 to-pink-500 bg-clip-text text-transparent">
            RUSH
          </span>
        </h1>
      </div>

      {/* Animated Horizon Light Rail */}
      <div
        className={`relative mt-3 h-[3px] overflow-hidden bg-white/10 ${
          compact ? 'w-48 sm:w-56' : 'w-60 sm:w-80'
        }`}
        aria-hidden="true"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-cyan-400/35 via-fuchsia-400/50 to-pink-500/35" />
        <div className="animate-arcade-rail h-full w-20 bg-gradient-to-r from-transparent via-white to-cyan-300" />
      </div>

      {/* Crisp Tagline */}
      <p
        className={`mt-3 font-display font-semibold tracking-[0.28em] text-cyan-200/90 ${
          compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
        }`}
      >
        RUN BEYOND LIMITS.
      </p>
    </div>
  );
};
