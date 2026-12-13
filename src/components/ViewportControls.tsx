import React, { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Minus, SquareArrowUpRight } from 'lucide-react';
import type { Role } from '../game/types';
import { PoliceCapIcon, ThiefMaskIcon } from './GameIcons';

interface ViewportControlsProps {
  minimized: boolean;
  immersive: boolean;
  inMatch: boolean;
  role: Role;
  timeRemaining: number;
  onToggleMinimize: () => void;
  onImmersiveChange: (active: boolean) => void;
}

function formatShortTime(sec: number): string {
  const c = Math.max(0, Math.ceil(sec));
  const m = Math.floor(c / 60);
  const s = c % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ViewportControls: React.FC<ViewportControlsProps> = ({
  minimized,
  immersive,
  inMatch,
  role,
  timeRemaining,
  onToggleMinimize,
  onImmersiveChange,
}) => {
  const [nativeFullscreen, setNativeFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  useEffect(() => {
    const onFsChange = () => {
      const isFs = Boolean(document.fullscreenElement);
      setNativeFullscreen(isFs);
      if (isFs) {
        onImmersiveChange(true);
      } else {
        onImmersiveChange(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [onImmersiveChange]);

  const isFullscreenActive = nativeFullscreen || immersive;

  const handleToggleFullscreen = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (minimized) {
      onToggleMinimize();
    }

    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        onImmersiveChange(false);
      }
      return;
    }

    if (immersive) {
      onImmersiveChange(false);
      return;
    }

    const root = document.documentElement;
    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        onImmersiveChange(true);
        return;
      } catch {
        // Sandboxed iframes or mobile Safari may reject requestFullscreen; fall back to immersive expanded mode
      }
    }
    onImmersiveChange(true);
  };

  const handleToggleMinimize = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (!minimized && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onToggleMinimize();
  };

  if (minimized) {
    return (
      <div
        role="region"
        aria-label="Minimized game bar"
        data-testid="minimized-game-bar"
        className="fixed inset-0 z-[60] bg-[#070b18]/96 flex items-end justify-end p-4 sm:p-6 pointer-events-auto"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
          paddingRight: 'calc(env(safe-area-inset-right, 0px) + 16px)',
        }}
      >
        <div className="game-panel rounded-2xl px-4 py-3 flex items-center gap-3 max-w-full shadow-2xl border-amber-400/70">
          <div className="w-10 h-10 rounded-xl bg-[#0b1020] border border-slate-700 flex items-center justify-center shrink-0">
            {role === 'police' ? (
              <PoliceCapIcon className="w-6 h-6" />
            ) : (
              <ThiefMaskIcon className="w-6 h-6" />
            )}
          </div>

          <div className="min-w-0 pr-1">
            <div className="font-display font-bold text-sm text-white truncate">
              Thief vs Police
            </div>
            <div className="text-[11px] font-semibold text-amber-300 font-mono-num">
              {inMatch ? `Paused · ${formatShortTime(timeRemaining)}` : 'Minimized'}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restore game"
              onClick={handleToggleMinimize}
              className="game-btn-gold px-3.5 py-2 rounded-xl font-display text-xs sm:text-sm font-extrabold text-[#0b1020] flex items-center gap-1.5"
            >
              <SquareArrowUpRight className="w-4 h-4" />
              <span>Restore</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Enter fullscreen"
              onClick={handleToggleFullscreen}
              className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
            >
              <Maximize2 className="w-4 h-4 text-amber-300" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="toolbar"
      aria-label="Screen size controls"
      data-testid="viewport-side-dock"
      className={`fixed z-[45] flex flex-col gap-1.5 p-1 rounded-2xl bg-[#0b1020]/88 border-2 border-white/25 shadow-xl pointer-events-auto ${
        inMatch ? 'viewport-dock-match' : 'top-1/2 -translate-y-1/2'
      }`}
      style={{
        right: 'calc(env(safe-area-inset-right, 0px) + 6px)',
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={isFullscreenActive ? 'Exit fullscreen' : 'Enter fullscreen'}
        title={isFullscreenActive ? 'Exit Fullscreen' : 'Full Screen'}
        onClick={handleToggleFullscreen}
        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition-transform active:scale-95 ${
          isFullscreenActive
            ? 'bg-amber-400 text-[#0b1020] border border-amber-200'
            : 'bg-slate-800/95 text-white hover:bg-slate-700 border border-slate-600/80'
        }`}
      >
        {isFullscreenActive ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>

      <button
        type="button"
        tabIndex={-1}
        aria-label="Minimize game"
        title="Minimize Game"
        onClick={handleToggleMinimize}
        className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-800/95 text-white hover:bg-slate-700 border border-slate-600/80 flex items-center justify-center transition-transform active:scale-95"
      >
        <Minus className="w-4 h-4 text-slate-200" />
      </button>
    </div>
  );
};
