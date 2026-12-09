import React from 'react';
import { RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import {
  AVATAR_THEMES,
  type AvatarThemeId,
  type BaseplateStyle,
  type CameraPreset,
} from '../types/game';

interface MenuModalProps {
  baseplateStyle: BaseplateStyle;
  avatarTheme: AvatarThemeId;
  cameraPreset: CameraPreset;
  muted: boolean;
  showCoords: boolean;
  onClose: () => void;
  onRespawn: () => void;
  onChangeBaseplateStyle: (style: BaseplateStyle) => void;
  onChangeAvatarTheme: (theme: AvatarThemeId) => void;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  onToggleMute: () => void;
  onToggleCoords: () => void;
}

export const MenuModal: React.FC<MenuModalProps> = ({
  baseplateStyle,
  avatarTheme,
  cameraPreset,
  muted,
  showCoords,
  onClose,
  onRespawn,
  onChangeBaseplateStyle,
  onChangeAvatarTheme,
  onChangeCameraPreset,
  onToggleMute,
  onToggleCoords,
}) => {
  const themes = Object.values(AVATAR_THEMES);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Baseplate Settings Menu"
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#161920] p-5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white">Lab Menu</h2>
            <p className="text-xs text-slate-400">Clawed Legless R15 · Rapier Physics · No Scripts</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Settings Sections */}
        <div className="mt-4 space-y-4">
          {/* Lab Floor Surface */}
          <div>
            <span className="block text-xs font-semibold text-slate-300">Lab Floor Surface</span>
            <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0E1015] p-1">
              <button
                type="button"
                onClick={() => onChangeBaseplateStyle('modern')}
                className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  baseplateStyle === 'modern'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Modern Studs
              </button>
              <button
                type="button"
                onClick={() => onChangeBaseplateStyle('classic')}
                className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  baseplateStyle === 'classic'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Classic 2012
              </button>
            </div>
          </div>

          {/* Camera Distance */}
          <div>
            <span className="block text-xs font-semibold text-slate-300">Camera Zoom</span>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-[#0E1015] p-1">
              {(['close', 'standard', 'wide'] as CameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeCameraPreset(preset)}
                  className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    cameraPreset === preset
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Avatar Outfit */}
          <div>
            <span className="block text-xs font-semibold text-slate-300">Avatar Style</span>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {themes.map((t) => {
                const active = avatarTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeAvatarTheme(t.id)}
                    className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-white bg-white/12 text-white'
                        : 'border-white/10 bg-[#0E1015] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/30"
                      style={{ backgroundColor: t.swatch }}
                    />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#0E1015] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-white/25"
            >
              {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4" />}
              <span>{muted ? 'Sound Off' : 'Sound On'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleCoords}
              className={`flex min-h-[44px] items-center justify-center rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                showCoords
                  ? 'border-white/50 bg-white/12 text-white'
                  : 'border-white/10 bg-[#0E1015] text-slate-300 hover:border-white/25'
              }`}
            >
              {showCoords ? 'Coords Shown' : 'Show Coords'}
            </button>
          </div>
        </div>

        {/* Bottom Action Row */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => {
              onRespawn();
              onClose();
            }}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#222732] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2C3240]"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Respawn</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[46px] items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-900 transition-colors hover:bg-slate-200"
          >
            Resume
          </button>
        </div>
      </div>
    </div>
  );
};
