import React from 'react';
import { Eye, EyeOff, Menu, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { WorldTelemetry } from '../types/game';

interface RobloxTopbarProps {
  hudHidden: boolean;
  muted: boolean;
  showCoords: boolean;
  telemetry: WorldTelemetry;
  onOpenMenu: () => void;
  onRespawn: () => void;
  onToggleMute: () => void;
  onToggleHud: () => void;
}

export const RobloxTopbar: React.FC<RobloxTopbarProps> = ({
  hudHidden,
  muted,
  showCoords,
  telemetry,
  onOpenMenu,
  onRespawn,
  onToggleMute,
  onToggleHud,
}) => {
  return (
    <header className="pointer-events-none fixed top-0 right-0 left-0 z-30 flex items-center justify-between px-3.5 pt-3">
      {/* Top-Left Cluster: Menu & Respawn */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          title="Menu (Esc)"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#15181E]/85 text-white shadow-md transition-transform duration-150 active:scale-95 hover:bg-[#1E232B]/95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Menu className="h-5 w-5" />
        </button>

        {!hudHidden && (
          <button
            type="button"
            onClick={onRespawn}
            aria-label="Respawn at SpawnLocation"
            title="Respawn"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#15181E]/85 text-white shadow-md transition-transform duration-150 active:scale-95 hover:bg-[#1E232B]/95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Top-Right Cluster: Optional Stud Coordinates + Audio + Hide HUD */}
      <div className="pointer-events-auto flex items-center gap-2">
        {!hudHidden && showCoords && (
          <div className="hidden sm:flex items-center gap-3 rounded-xl border border-white/15 bg-[#15181E]/85 px-3.5 py-2 text-xs font-medium text-slate-200 shadow-md font-mono-tabular">
            <span>X {telemetry.studsX}</span>
            <span className="text-white/30">/</span>
            <span>Y {telemetry.studsY}</span>
            <span className="text-white/30">/</span>
            <span>Z {telemetry.studsZ}</span>
          </div>
        )}

        {!hudHidden && (
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            title={muted ? 'Unmute' : 'Mute'}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#15181E]/85 text-white shadow-md transition-transform duration-150 active:scale-95 hover:bg-[#1E232B]/95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleHud}
          aria-label={hudHidden ? 'Show controls' : 'Hide controls'}
          title={hudHidden ? 'Show Controls' : 'Hide Controls'}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#15181E]/85 text-white shadow-md transition-transform duration-150 active:scale-95 hover:bg-[#1E232B]/95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {hudHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
};
