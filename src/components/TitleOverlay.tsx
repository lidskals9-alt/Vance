import React from 'react';

interface TitleOverlayProps {
  onStart: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({ onStart }) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-10 sm:py-12">
      {/* Upper calm sky space: bespoke inline SVG title lockup */}
      <div className="mt-2 flex flex-col items-center text-center">
        <div className="flex items-center gap-3.5">
          {/* Bespoke 4-stud isometric baseplate emblem */}
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            fill="none"
            aria-hidden="true"
            className="drop-shadow-md"
          >
            <rect
              x="3"
              y="6"
              width="38"
              height="34"
              rx="7"
              fill="#1E232B"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="2"
            />
            <circle cx="15" cy="17" r="4.5" fill="#7D8591" stroke="#B6BDC8" strokeWidth="1.5" />
            <circle cx="29" cy="17" r="4.5" fill="#7D8591" stroke="#B6BDC8" strokeWidth="1.5" />
            <circle cx="15" cy="29" r="4.5" fill="#7D8591" stroke="#B6BDC8" strokeWidth="1.5" />
            <circle cx="29" cy="29" r="4.5" fill="#7D8591" stroke="#B6BDC8" strokeWidth="1.5" />
          </svg>

          <h1
            className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            Claw Lab
          </h1>
        </div>

        <p className="mt-2.5 text-sm font-medium text-slate-700/90 sm:text-base">
          Mobile Physics Lab · Clawed Legless R15 · Wall Climb · No Scripts
        </p>
      </div>

      {/* Lower natural thumb zone: Primary CTA + flat control hint */}
      <div className="pointer-events-auto mb-2 flex flex-col items-center gap-3.5">
        <button
          type="button"
          onClick={onStart}
          className="min-h-[52px] min-w-[210px] rounded-2xl border border-white/20 bg-[#151920] px-8 py-3.5 text-base font-bold text-white shadow-xl transition-transform duration-150 hover:bg-[#1E242E] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Tap to Spawn
        </button>

        <p className="rounded-lg bg-[#151920]/75 px-3.5 py-1.5 text-center text-xs font-medium text-white/90">
          Move into Walls to Climb · Hold Jump to Bend & Push Off
        </p>
      </div>
    </div>
  );
};
