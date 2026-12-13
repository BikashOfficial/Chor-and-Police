import React, { useEffect, useState } from 'react';
import { Pause, Settings, Users, Volume2, VolumeX } from 'lucide-react';
import {
  POLICE_CAPTURE_COOLDOWN,
  POLICE_SCAN_COOLDOWN,
  POLICE_SPRINT_COOLDOWN,
  THIEF_DECOY_COOLDOWN,
  THIEF_SPRINT_COOLDOWN,
} from '../game/rules';
import type { Role, SimPhase, UserSettings } from '../game/types';
import {
  CashBundleIcon,
  DecoySoundIcon,
  FlashlightScanIcon,
  HandcuffsIcon,
  PoliceCapIcon,
  SneakIcon,
  SprintRunnerIcon,
  ThiefMaskIcon,
} from './GameIcons';
import { VirtualJoystick } from './VirtualJoystick';

export interface HudSnapshot {
  phase: SimPhase;
  countdownInt: number;
  timeRemaining: number;
  elapsed: number;
  role: Role;
  cashCollected: number;
  bundlesCollected: number;
  totalBundles: number;
  remainingBundles: number;
  activePlayers: number;
  totalPlayers: number;
  capturesCount: number;
  sprintCooldownLeft: number;
  sprintActive: boolean;
  secondaryCooldownLeft: number;
  secondaryActive: boolean; // scan active or sneaking active
  actionCooldownLeft: number;
  captureReadyInRange: boolean;
  isOnline: boolean;
}

interface GameplayHUDProps {
  hud: HudSnapshot;
  settings: UserSettings;
  paused: boolean;
  onPauseToggle: () => void;
  onOpenSettings: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onQuitToMenu: () => void;
  onJoystickMove: (x: number, y: number) => void;
  onTriggerSprint: () => void;
  onTriggerSecondary: () => void;
  onTriggerAction: () => void;
}

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface AbilityButtonProps {
  label: string;
  keyHint: string;
  cooldownLeft: number;
  cooldownMax: number;
  active?: boolean;
  primary?: boolean;
  highlight?: boolean;
  compact?: boolean;
  onTrigger: () => void;
  children: React.ReactNode;
}

const AbilityButton: React.FC<AbilityButtonProps> = ({
  label,
  keyHint,
  cooldownLeft,
  cooldownMax,
  active = false,
  primary = false,
  highlight = false,
  compact = false,
  onTrigger,
  children,
}) => {
  const onCooldown = cooldownLeft > 0.05;
  const pct = onCooldown ? Math.min(1, cooldownLeft / Math.max(0.1, cooldownMax)) : 0;
  const size = primary ? (compact ? 74 : 86) : compact ? 58 : 68;
  const r = size / 2 - 4;
  const circ = 2 * Math.PI * r;

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onTrigger();
      }}
      onClick={(e) => {
        e.currentTarget.blur();
      }}
      className="pointer-events-auto relative rounded-full flex flex-col items-center justify-center touch-none select-none transition-transform active:scale-95"
      style={{
        width: size,
        height: size,
        background: primary
          ? highlight
            ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 55%, #ea580c 100%)'
            : 'linear-gradient(180deg, #fbbf24 0%, #d97706 100%)'
          : active
            ? 'linear-gradient(180deg, #38bdf8 0%, #2563eb 100%)'
            : 'rgba(13, 19, 36, 0.88)',
        border: primary
          ? '3.5px solid #ffffff'
          : active
            ? '3px solid #fde047'
            : '3px solid rgba(255, 255, 255, 0.82)',
        boxShadow: highlight
          ? '0 0 0 4px rgba(253, 224, 71, 0.55), 0 8px 18px rgba(0,0,0,0.55)'
          : '0 6px 16px rgba(0, 0, 0, 0.5)',
        opacity: onCooldown ? 0.72 : 1,
      }}
    >
      {/* Circular Cooldown SVG Ring */}
      {onCooldown && (
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="absolute inset-0 -rotate-90 pointer-events-none"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(251, 191, 36, 0.92)"
            strokeWidth="4.5"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - pct)}
            strokeLinecap="round"
          />
        </svg>
      )}

      <div className="flex flex-col items-center justify-center text-white leading-none">
        {children}
        <span
          className={`font-display font-bold tracking-wide hud-text-stroke-sm ${
            primary ? 'text-[10px] sm:text-[11px] mt-0.5' : 'text-[8.5px] sm:text-[9px] mt-0.5 text-slate-100'
          }`}
        >
          {label.toUpperCase()}
        </span>
      </div>

      {onCooldown && (
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/58 font-mono-num text-xs sm:text-sm font-bold text-amber-300">
          {cooldownLeft.toFixed(1)}
        </span>
      )}

      {/* Keybind badge (desktop only) */}
      <span className="hidden lg:flex absolute -top-1.5 -right-1 px-1.5 py-0.5 rounded-md bg-[#0b1020] border border-white/60 text-[10px] font-mono-num font-bold text-slate-200 leading-none">
        {keyHint}
      </span>
    </button>
  );
};

export const GameplayHUD: React.FC<GameplayHUDProps> = ({
  hud,
  settings,
  paused,
  onPauseToggle,
  onOpenSettings,
  onToggleMute,
  onRestart,
  onQuitToMenu,
  onJoystickMove,
  onTriggerSprint,
  onTriggerSecondary,
  onTriggerAction,
}) => {
  const [compactControls, setCompactControls] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768 || window.innerHeight < 500;
  });

  useEffect(() => {
    const update = () => {
      setCompactControls(window.innerWidth < 768 || window.innerHeight < 500);
    };
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const isPolice = hud.role === 'police';
  const timerRed = hud.timeRemaining <= 10;
  const timerOrange = !timerRed && hud.timeRemaining <= 30;
  const showJoystick = settings.joystickMode !== 'off';

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between hud-safe-pad">
      {/* TOP BAR: Compact mobile-first perimeter clusters (NO minimap!) */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-2 w-full">
        {/* Top-Left: Pause, Settings, Mute & Role Banner */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause match"
            onClick={(e) => {
              e.currentTarget.blur();
              onPauseToggle();
            }}
            className="pointer-events-auto game-btn-gold w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#0b1020]"
          >
            <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open settings"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="pointer-events-auto game-btn-gold w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#0b1020]"
          >
            <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="pointer-events-auto game-btn-dark w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-white"
          >
            {settings.muted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-300" />
            )}
          </button>

          <div
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full hud-pill-dark"
            style={{
              borderColor: isPolice ? '#60a5fa' : '#4ade80',
            }}
          >
            {isPolice ? (
              <PoliceCapIcon className="w-5 h-5 shrink-0" />
            ) : (
              <ThiefMaskIcon className="w-5 h-5 shrink-0" />
            )}
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className="font-display font-bold text-xs lg:text-sm text-white">
                {isPolice ? 'Police' : 'Thief'}
              </span>
              <span className="hidden lg:inline text-xs font-semibold text-amber-300">
                {isPolice ? 'Find & capture!' : 'Steal & survive!'}
              </span>
            </div>
          </div>
        </div>

        {/* Top-Center: Golden-Rimmed Countdown Timer */}
        <div
          data-testid="hud-timer"
          className={`hud-pill-gold rounded-full px-3 sm:px-6 py-1 sm:py-1.5 flex items-center gap-2 shrink-0 ${
            timerRed ? 'animate-urgent' : ''
          }`}
          style={{
            borderColor: timerRed ? '#ef4444' : timerOrange ? '#f97316' : '#fbbf24',
          }}
        >
          <span
            className={`font-mono-num text-base sm:text-3xl font-extrabold tracking-tight leading-none ${
              timerRed ? 'text-red-400' : timerOrange ? 'text-orange-400' : 'text-white'
            }`}
          >
            {formatTimer(hud.timeRemaining)}
          </span>
        </div>

        {/* Top-Right: Cash Collected, Remaining Bundles, Active Players */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <div
            data-testid="hud-cash"
            className="hud-pill-dark rounded-full px-2.5 sm:px-4 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2"
            style={{
              borderColor: isPolice ? 'rgba(255,255,255,0.8)' : '#fbbf24',
            }}
          >
            <CashBundleIcon className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            <div className="flex items-baseline gap-1.5 sm:gap-2 whitespace-nowrap">
              {!isPolice && (
                <span className="font-mono-num font-extrabold text-xs sm:text-base text-emerald-300">
                  ${hud.cashCollected.toLocaleString()}
                </span>
              )}
              <span className="font-mono-num font-bold text-[11px] sm:text-sm text-white">
                {hud.totalBundles - hud.remainingBundles}/{hud.totalBundles}
              </span>
            </div>
          </div>

          <div
            data-testid="hud-players"
            className="hud-pill-dark rounded-full px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1 sm:gap-1.5"
          >
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
            <span className="font-mono-num font-bold text-[11px] sm:text-sm text-white">
              {hud.activePlayers}/{hud.totalPlayers}
            </span>
          </div>
        </div>
      </div>

      {/* CENTER: 3-2-1 Countdown Overlay */}
      {hud.phase === 'countdown' && (
        <div className="fixed inset-0 flex flex-col items-center justify-center pointer-events-none z-30">
          <div className="px-7 py-4 sm:px-8 sm:py-5 rounded-3xl bg-[#0b1020]/85 border-4 border-amber-400 text-center shadow-2xl">
            <p className="font-display text-xs sm:text-base font-bold text-amber-300 tracking-wider uppercase mb-1">
              {isPolice ? 'Ready Your Flashlight' : 'The Heist Begins In'}
            </p>
            <div className="font-display text-6xl sm:text-8xl font-extrabold text-white hud-text-stroke leading-none">
              {Math.max(1, hud.countdownInt)}
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Virtual Joystick (left), Control Hint (center), Ergonomic Thumb-Arc Abilities (right) */}
      <div className="flex items-end justify-between w-full gap-2 pb-0.5">
        {/* Bottom-Left: Virtual Joystick */}
        <div className="flex items-end pl-0.5 sm:pl-1">
          {showJoystick && <VirtualJoystick onVectorChange={onJoystickMove} />}
        </div>

        {/* Bottom-Center: Flat single-line desktop control hint */}
        {settings.showControlsHint && (
          <div className="hidden lg:flex items-center gap-2 text-xs font-semibold text-white/85 hud-text-stroke-sm pb-1">
            <span>WASD / Arrows Move</span>
            <span aria-hidden="true">·</span>
            <span>Shift Sprint</span>
            <span aria-hidden="true">·</span>
            <span>{isPolice ? 'E Scan' : 'E Sneak'}</span>
            <span aria-hidden="true">·</span>
            <span>{isPolice ? 'Space Capture' : 'Space Decoy'}</span>
            <span aria-hidden="true">·</span>
            <span>Esc Pause</span>
          </div>
        )}

        {/* Bottom-Right: Ergonomic Mobile Thumb-Arc Cluster (compact) / Horizontal Row (desktop) */}
        {compactControls ? (
          <div
            data-testid="mobile-ability-arc"
            className="relative shrink-0"
            style={{ width: 146, height: 132 }}
          >
            {isPolice ? (
              <>
                {/* Upper-left thumb-arc: Scan */}
                <div className="absolute" style={{ right: 64, bottom: 70 }}>
                  <AbilityButton
                    label="Scan"
                    keyHint="E"
                    cooldownLeft={hud.secondaryCooldownLeft}
                    cooldownMax={POLICE_SCAN_COOLDOWN}
                    active={hud.secondaryActive}
                    compact
                    onTrigger={onTriggerSecondary}
                  >
                    <FlashlightScanIcon className="w-5 h-5 text-amber-200" />
                  </AbilityButton>
                </div>

                {/* Left of primary: Sprint */}
                <div className="absolute" style={{ right: 84, bottom: 4 }}>
                  <AbilityButton
                    label="Sprint"
                    keyHint="Shift"
                    cooldownLeft={hud.sprintCooldownLeft}
                    cooldownMax={POLICE_SPRINT_COOLDOWN}
                    active={hud.sprintActive}
                    compact
                    onTrigger={onTriggerSprint}
                  >
                    <SprintRunnerIcon className="w-5 h-5 text-white" />
                  </AbilityButton>
                </div>

                {/* Corner anchor: Capture */}
                <div className="absolute" style={{ right: 0, bottom: 0 }}>
                  <AbilityButton
                    label="Capture"
                    keyHint="Space"
                    cooldownLeft={hud.actionCooldownLeft}
                    cooldownMax={POLICE_CAPTURE_COOLDOWN}
                    primary
                    highlight={hud.captureReadyInRange}
                    compact
                    onTrigger={onTriggerAction}
                  >
                    <HandcuffsIcon className="w-8 h-8" />
                  </AbilityButton>
                </div>
              </>
            ) : (
              <>
                {/* Upper-left thumb-arc: Sneak */}
                <div className="absolute" style={{ right: 64, bottom: 70 }}>
                  <AbilityButton
                    label="Sneak"
                    keyHint="E"
                    cooldownLeft={0}
                    cooldownMax={1}
                    active={hud.secondaryActive}
                    compact
                    onTrigger={onTriggerSecondary}
                  >
                    <SneakIcon className="w-5 h-5 text-white" />
                  </AbilityButton>
                </div>

                {/* Left of primary: Decoy */}
                <div className="absolute" style={{ right: 84, bottom: 4 }}>
                  <AbilityButton
                    label="Decoy"
                    keyHint="Space"
                    cooldownLeft={hud.actionCooldownLeft}
                    cooldownMax={THIEF_DECOY_COOLDOWN}
                    compact
                    onTrigger={onTriggerAction}
                  >
                    <DecoySoundIcon className="w-5 h-5 text-sky-300" />
                  </AbilityButton>
                </div>

                {/* Corner anchor: Sprint */}
                <div className="absolute" style={{ right: 0, bottom: 0 }}>
                  <AbilityButton
                    label="Sprint"
                    keyHint="Shift"
                    cooldownLeft={hud.sprintCooldownLeft}
                    cooldownMax={THIEF_SPRINT_COOLDOWN}
                    active={hud.sprintActive}
                    primary
                    compact
                    onTrigger={onTriggerSprint}
                  >
                    <SprintRunnerIcon className="w-7 h-7 text-white" />
                  </AbilityButton>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-end gap-3.5 pr-1">
            {isPolice ? (
              <>
                <AbilityButton
                  label="Scan"
                  keyHint="E"
                  cooldownLeft={hud.secondaryCooldownLeft}
                  cooldownMax={POLICE_SCAN_COOLDOWN}
                  active={hud.secondaryActive}
                  onTrigger={onTriggerSecondary}
                >
                  <FlashlightScanIcon className="w-6 h-6 text-amber-200" />
                </AbilityButton>

                <AbilityButton
                  label="Sprint"
                  keyHint="Shift"
                  cooldownLeft={hud.sprintCooldownLeft}
                  cooldownMax={POLICE_SPRINT_COOLDOWN}
                  active={hud.sprintActive}
                  onTrigger={onTriggerSprint}
                >
                  <SprintRunnerIcon className="w-6 h-6 text-white" />
                </AbilityButton>

                <AbilityButton
                  label="Capture"
                  keyHint="Space"
                  cooldownLeft={hud.actionCooldownLeft}
                  cooldownMax={POLICE_CAPTURE_COOLDOWN}
                  primary
                  highlight={hud.captureReadyInRange}
                  onTrigger={onTriggerAction}
                >
                  <HandcuffsIcon className="w-9 h-9" />
                </AbilityButton>
              </>
            ) : (
              <>
                <AbilityButton
                  label="Sneak"
                  keyHint="E"
                  cooldownLeft={0}
                  cooldownMax={1}
                  active={hud.secondaryActive}
                  onTrigger={onTriggerSecondary}
                >
                  <SneakIcon className="w-6 h-6 text-white" />
                </AbilityButton>

                <AbilityButton
                  label="Decoy"
                  keyHint="Space"
                  cooldownLeft={hud.actionCooldownLeft}
                  cooldownMax={THIEF_DECOY_COOLDOWN}
                  onTrigger={onTriggerAction}
                >
                  <DecoySoundIcon className="w-6 h-6 text-sky-300" />
                </AbilityButton>

                <AbilityButton
                  label="Sprint"
                  keyHint="Shift"
                  cooldownLeft={hud.sprintCooldownLeft}
                  cooldownMax={THIEF_SPRINT_COOLDOWN}
                  active={hud.sprintActive}
                  primary
                  onTrigger={onTriggerSprint}
                >
                  <SprintRunnerIcon className="w-8 h-8 text-white" />
                </AbilityButton>
              </>
            )}
          </div>
        )}
      </div>

      {/* PAUSE MODAL */}
      {paused && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
          className="fixed inset-0 z-40 pointer-events-auto bg-[#070b18]/78 flex items-center justify-center p-4"
        >
          <div className="game-panel rounded-3xl p-5 sm:p-7 w-full max-w-sm max-h-[92dvh] overflow-y-auto text-center">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-1">
              {hud.isOnline ? 'Match Menu' : 'Paused'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mb-4 sm:mb-5">
              {hud.isOnline
                ? 'Online match stays live while menu is open.'
                : 'Take a breather before returning to the heist.'}
            </p>

            <div className="flex flex-col gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={onPauseToggle}
                className="game-btn-gold w-full py-2.5 sm:py-3 rounded-2xl font-display text-base sm:text-lg font-bold text-[#0b1020]"
              >
                Resume Match
              </button>
              {!hud.isOnline && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="game-btn-blue w-full py-2.5 rounded-2xl font-display text-sm sm:text-base font-bold text-white"
                >
                  Restart Match
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSettings}
                className="game-btn-dark w-full py-2.5 rounded-2xl font-display text-sm sm:text-base font-bold text-white"
              >
                Settings
              </button>
              <button
                type="button"
                onClick={onQuitToMenu}
                className="w-full py-2.5 rounded-2xl font-semibold text-sm text-rose-300 hover:bg-rose-500/15 transition-colors"
              >
                Exit to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
