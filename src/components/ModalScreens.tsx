import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Coins,
  Crown,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MAP_LIST } from '../game/maps';
import {
  COSMETIC_CATALOG,
  getModePlayerSetup,
  getOppositeRole,
  isOneVsOneMode,
} from '../game/rules';
import type {
  LeaderboardEntry,
  MatchResultSummary,
  PlayerCustomization,
  Role,
  UserProfile,
  UserSettings,
} from '../game/types';
import { CharacterAvatarSVG, PoliceCapIcon, ThiefMaskIcon } from './GameIcons';

/* ---------------- 14-15. VICTORY / DEFEAT RESULTS SCREEN ---------------- */
interface ResultsScreenProps {
  result: MatchResultSummary;
  selfId: string;
  profile: UserProfile;
  isOnline: boolean;
  onPlayAgain: () => void;
  onRematch: () => void;
  onMainMenu: () => void;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  result,
  selfId,
  profile,
  isOnline,
  onPlayAgain,
  onRematch,
  onMainMenu,
}) => {
  const selfRow = result.players.find((p) => p.id === selfId) ?? result.players[0];
  const isVictory =
    selfRow &&
    selfRow.role === result.winnerRole &&
    (result.mode === 'team-heist' ||
      selfRow.role === 'police' ||
      selfRow.id === result.winnerPlayerId ||
      !selfRow.captured);

  const is1v1 = isOneVsOneMode(result.mode);
  const nextRole = selfRow ? getOppositeRole(selfRow.role) : 'police';
  const nextRoleLabel = nextRole === 'police' ? 'Police' : 'Thief';
  const confettiColors = ['#fbbf24', '#38bdf8', '#4ade80', '#f472b6', '#a78bfa'];

  return (
    <div className="fixed inset-0 z-40 bg-[#070b18]/92 flex items-center justify-center p-3 pt-14 sm:p-4 overflow-y-auto">
      {/* Lightweight CSS Confetti Celebration for Winners */}
      {isVictory && (
        <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, i) => (
            <span
              key={i}
              className="absolute top-0 w-2.5 h-4 rounded-sm opacity-85 animate-bounce"
              style={{
                left: `${(i * 4.2) % 98}%`,
                top: `${(i * 17) % 65}%`,
                backgroundColor: confettiColors[i % confettiColors.length],
                transform: `rotate(${(i * 37) % 360}deg)`,
                animationDuration: `${1.4 + (i % 4) * 0.35}s`,
              }}
            />
          ))}
        </div>
      )}

      <div className="game-panel rounded-3xl w-full max-w-2xl p-4 sm:p-6 max-h-[94dvh] overflow-y-auto relative z-10">
        {/* Banner */}
        <div className="text-center pb-5 border-b border-slate-700/70">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-3 bg-[#0b1020] border-2 border-amber-400">
            {isVictory ? (
              <Crown className="w-8 h-8 text-amber-400" />
            ) : (
              <ShieldAlert className="w-8 h-8 text-rose-400" />
            )}
          </div>
          <h1
            className={`font-display text-4xl sm:text-5xl font-extrabold tracking-wide hud-text-stroke ${
              isVictory ? 'text-amber-300' : 'text-rose-400'
            }`}
          >
            {isVictory ? 'VICTORY!' : 'DEFEAT'}
          </h1>
          <p className="text-sm font-semibold text-slate-200 mt-1.5">{result.reason}</p>
        </div>

        {/* Personal Match Stats Grid */}
        {selfRow && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 py-4">
            <div className="p-3 rounded-2xl bg-[#0b1020] border border-slate-700/70 text-center">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Rank</div>
              <div className="font-mono-num text-2xl font-extrabold text-amber-300">
                #{selfRow.rank}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#0b1020] border border-slate-700/70 text-center">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {selfRow.role === 'thief' ? 'Cash Collected' : 'Captures'}
              </div>
              <div className="font-mono-num text-2xl font-extrabold text-emerald-300">
                {selfRow.role === 'thief'
                  ? `$${selfRow.cashCollected.toLocaleString()}`
                  : selfRow.capturesCount}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#0b1020] border border-slate-700/70 text-center">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Time</div>
              <div className="font-mono-num text-2xl font-extrabold text-sky-300">
                {selfRow.survivalTime}s
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#0b1020] border border-slate-700/70 text-center">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Rewards</div>
              <div className="font-mono-num text-sm font-extrabold text-amber-300 mt-1">
                +{selfRow.coinsEarned} Coins
              </div>
              <div className="font-mono-num text-[11px] font-bold text-sky-300">
                +{selfRow.xpEarned} XP
              </div>
            </div>
          </div>
        )}

        {/* Match Scoreboard */}
        <div className="bg-[#0b1020] rounded-2xl border border-slate-700/70 p-3 max-h-44 overflow-y-auto">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase px-2 pb-2">
            <span>Player</span>
            <span>Role · Outcome · Score</span>
          </div>
          <div className="space-y-1.5">
            {result.players.map((p) => (
              <div
                key={p.id}
                className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                  p.id === selfId ? 'bg-slate-800 border border-amber-400/50' : 'bg-slate-900/60'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-white">
                  <span className="font-mono-num text-amber-300 w-5">#{p.rank}</span>
                  <span>{p.name}</span>
                  {p.id === selfId && <span className="text-amber-300">(You)</span>}
                </div>
                <div className="flex items-center gap-3 font-mono-num">
                  <span className={p.role === 'police' ? 'text-sky-300' : 'text-emerald-300'}>
                    {p.role === 'police' ? 'Police' : 'Thief'}
                  </span>
                  <span className={p.captured ? 'text-rose-400' : 'text-slate-300'}>
                    {p.role === 'police'
                      ? `${p.capturesCount} cap`
                      : p.captured
                        ? 'Captured'
                        : 'Escaped'}
                  </span>
                  <span className="font-bold text-white">
                    {p.role === 'thief' ? `$${p.cashCollected.toLocaleString()}` : `${result.remainingSec}s left`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Personal Best Footer */}
        <div className="flex items-center justify-between text-xs text-slate-400 mt-3 px-1">
          <span>Personal Best Thief Haul: ${profile.bestThiefScore.toLocaleString()}</span>
          <span>Total Balance: {profile.coins.toLocaleString()} Coins</span>
        </div>

        {/* 1v1 Role-Swap Notice */}
        {is1v1 && (
          <div className="mt-4 px-3.5 py-2 rounded-xl bg-amber-400/10 border border-amber-400/35 flex items-center justify-center gap-2 text-xs font-bold text-amber-200">
            <ArrowLeftRight className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              Rematch swaps sides: Thief becomes Police &amp; Police becomes Thief
            </span>
          </div>
        )}

        {/* Action CTAs */}
        {is1v1 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
            <button
              type="button"
              data-start="true"
              onClick={onRematch}
              className="game-btn-gold py-3 rounded-2xl font-display text-base font-extrabold text-[#0b1020] flex items-center justify-center gap-2"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Rematch · Play as {nextRoleLabel}</span>
            </button>

            <button
              type="button"
              onClick={onMainMenu}
              className="game-btn-dark py-3 rounded-2xl font-display text-base font-bold text-white"
            >
              Main Menu
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-5">
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="game-btn-gold py-3 rounded-2xl font-display text-base font-extrabold text-[#0b1020] flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>

            <button
              type="button"
              onClick={isOnline ? onRematch : onPlayAgain}
              className="game-btn-blue py-3 rounded-2xl font-display text-base font-bold text-white"
            >
              Rematch
            </button>

            <button
              type="button"
              onClick={onMainMenu}
              className="game-btn-dark py-3 rounded-2xl font-display text-base font-bold text-white"
            >
              Main Menu
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- 16. MATCH LEADERBOARD ---------------- */
export const LeaderboardScreen: React.FC<{
  entries: LeaderboardEntry[];
  onBack: () => void;
}> = ({ entries, onBack }) => {
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const filtered =
    roleFilter === 'all' ? entries : entries.filter((e) => e.role === roleFilter);

  return (
    <div className="fixed inset-0 z-30 bg-[#080d1c]/90 flex items-center justify-center p-3 pt-14 sm:p-4">
      <div className="game-panel rounded-3xl w-full max-w-3xl p-4 sm:p-6 max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-700/70">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Back"
              onClick={onBack}
              className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <Trophy className="w-6 h-6 text-amber-400" />
              <h1 className="font-display text-2xl font-bold text-white">Heist Leaderboard</h1>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-[#0b1020] p-1 rounded-xl border border-slate-700">
            {(['all', 'thief', 'police'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setRoleFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                  roleFilter === f ? 'bg-amber-400 text-[#0b1020]' : 'text-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto mt-4">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="text-slate-400 border-b border-slate-700/70 text-[11px] uppercase">
                <th className="py-2 px-2">Rank</th>
                <th className="py-2 px-2">Player</th>
                <th className="py-2 px-2">Role</th>
                <th className="py-2 px-2 hidden sm:table-cell">Mode · Map</th>
                <th className="py-2 px-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filtered.map((entry, idx) => (
                <tr key={entry.id} className="hover:bg-slate-800/40">
                  <td className="py-2.5 px-2 font-mono-num font-extrabold text-amber-300">
                    #{idx + 1}
                  </td>
                  <td className="py-2.5 px-2 font-bold text-white">{entry.name}</td>
                  <td className="py-2.5 px-2">
                    <span
                      className={`font-bold capitalize ${
                        entry.role === 'police' ? 'text-sky-300' : 'text-emerald-300'
                      }`}
                    >
                      {entry.role}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-slate-400 hidden sm:table-cell">
                    {getModePlayerSetup(entry.mode).label} ·{' '}
                    {MAP_LIST.find((m) => m.id === entry.mapId)?.name ?? entry.mapId}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num font-extrabold text-white">
                    {entry.role === 'thief'
                      ? `$${entry.score.toLocaleString()}`
                      : `${entry.score.toLocaleString()} pts`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ---------------- 17. CHARACTER CUSTOMIZATION (COSMETIC ONLY) ---------------- */
export const CustomizeScreen: React.FC<{
  profile: UserProfile;
  onEquipOrBuy: (itemId: string) => void;
  onBack: () => void;
}> = ({ profile, onEquipOrBuy, onBack }) => {
  const [tab, setTab] = useState<keyof PlayerCustomization>('policeSkin');

  const tabs: { key: keyof PlayerCustomization; label: string }[] = [
    { key: 'policeSkin', label: 'Police Uniforms' },
    { key: 'thiefSkin', label: 'Thief Outfits' },
    { key: 'flashlightStyle', label: 'Flashlight FX' },
    { key: 'bagStyle', label: 'Money Bags' },
  ];

  const items = COSMETIC_CATALOG.filter((c) => c.category === tab);

  return (
    <div className="fixed inset-0 z-30 bg-[#080d1c]/90 flex items-center justify-center p-3 pt-14 sm:p-4">
      <div className="game-panel rounded-3xl w-full max-w-3xl p-4 sm:p-6 max-h-[92dvh] flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-700/70">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Back"
              onClick={onBack}
              className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Character Wardrobe</h1>
              <p className="text-xs text-slate-400">
                100% cosmetic skins — fair competition with zero pay-to-win stats
              </p>
            </div>
          </div>

          <div className="hud-pill-dark rounded-full px-4 py-1.5 flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="font-mono-num font-extrabold text-sm text-amber-300">
              {profile.coins.toLocaleString()} Coins
            </span>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-[#0b1020] p-1 rounded-xl border border-slate-700 mt-4">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex-1 min-w-[110px] py-2 px-3 rounded-lg text-xs font-bold whitespace-nowrap ${
                tab === t.key ? 'bg-amber-400 text-[#0b1020]' : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 overflow-y-auto pr-1">
          {items.map((item) => {
            const owned = profile.unlockedSkins.includes(item.id);
            const equipped = profile.customization[item.category] === item.value;
            const canAfford = profile.coins >= item.cost;

            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border-2 flex items-center justify-between gap-3 ${
                  equipped
                    ? 'bg-slate-800/95 border-amber-400'
                    : 'bg-[#0d1428] border-slate-700/80'
                }`}
              >
                <div className="flex items-center gap-3">
                  {item.category === 'policeSkin' || item.category === 'thiefSkin' ? (
                    <CharacterAvatarSVG
                      role={item.category === 'policeSkin' ? 'police' : 'thief'}
                      primaryColor={item.previewPrimary}
                      secondaryColor={item.previewSecondary}
                      className="w-14 h-14 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-2xl border-2 border-slate-600 flex items-center justify-center shrink-0"
                      style={{
                        background: `radial-gradient(circle, ${item.previewPrimary} 0%, ${item.previewSecondary} 100%)`,
                      }}
                    >
                      <Sparkles className="w-6 h-6 text-[#0b1020]" />
                    </div>
                  )}

                  <div>
                    <div className="font-display font-bold text-base text-white">{item.name}</div>
                    <p className="text-xs text-slate-400 leading-snug">{item.description}</p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!owned && !canAfford}
                  onClick={() => onEquipOrBuy(item.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 ${
                    equipped
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                      : owned
                        ? 'game-btn-blue text-white'
                        : canAfford
                          ? 'game-btn-gold text-[#0b1020]'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {equipped ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Equipped
                    </>
                  ) : owned ? (
                    'Equip'
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" /> {item.cost}
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ---------------- 18. SETTINGS SCREEN ---------------- */
export const SettingsScreen: React.FC<{
  settings: UserSettings;
  playerName: string;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onUpdatePlayerName: (name: string) => void;
  onBack: () => void;
}> = ({ settings, playerName, onUpdateSettings, onUpdatePlayerName, onBack }) => {
  return (
    <div className="fixed inset-0 z-50 bg-[#080d1c]/90 flex items-center justify-center p-3 pt-14 sm:p-4">
      <div className="game-panel rounded-3xl w-full max-w-lg p-4 sm:p-6 max-h-[94dvh] overflow-y-auto">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-700/70">
          <button
            type="button"
            aria-label="Close settings"
            onClick={onBack}
            className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl font-bold text-white">Game Settings</h1>
        </div>

        <div className="py-5 space-y-5">
          {/* Display Name */}
          <div>
            <label htmlFor="player-name-input" className="block text-xs font-bold text-slate-300 mb-1.5">
              Player Display Name
            </label>
            <input
              id="player-name-input"
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => onUpdatePlayerName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1020] border border-slate-600 focus:border-amber-400 outline-none text-sm font-bold text-white"
            />
          </div>

          {/* Music Volume */}
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-slate-300 mb-1.5">
              <span>Music Volume</span>
              <span className="font-mono-num text-amber-300">
                {Math.round(settings.musicVolume * 100)}%
              </span>
            </div>
            <input
              aria-label="Music volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>

          {/* SFX Volume */}
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-slate-300 mb-1.5">
              <span>Sound Effects Volume</span>
              <span className="font-mono-num text-amber-300">
                {Math.round(settings.sfxVolume * 100)}%
              </span>
            </div>
            <input
              aria-label="Sound effects volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>

          {/* Mute Toggle */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300">Master Audio</span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ muted: !settings.muted })}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 ${
                settings.muted ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{settings.muted ? 'Muted' : 'Sound On'}</span>
            </button>
          </div>

          {/* Graphics Quality (60fps tuning) */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-300">Graphics Quality</div>
              <div className="text-[11px] text-slate-400">Adjust ray density for locked 60 FPS</div>
            </div>
            <div className="flex items-center gap-1 bg-[#0b1020] p-1 rounded-xl border border-slate-700">
              {(['low', 'medium', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onUpdateSettings({ graphicsQuality: q })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                    settings.graphicsQuality === q
                      ? 'bg-amber-400 text-[#0b1020]'
                      : 'text-slate-300'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Virtual Joystick Display */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-slate-300">Virtual Joystick</span>
            <div className="flex items-center gap-1 bg-[#0b1020] p-1 rounded-xl border border-slate-700">
              {(['auto', 'always', 'off'] as const).map((jm) => (
                <button
                  key={jm}
                  type="button"
                  onClick={() => onUpdateSettings({ joystickMode: jm })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                    settings.joystickMode === jm
                      ? 'bg-sky-400 text-[#0b1020]'
                      : 'text-slate-300'
                  }`}
                >
                  {jm}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="game-btn-gold w-full py-3 rounded-2xl font-display text-base font-extrabold text-[#0b1020]"
        >
          Save &amp; Return
        </button>
      </div>
    </div>
  );
};

/* ---------------- 19. HOW TO PLAY TUTORIAL ---------------- */
export const TutorialScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  return (
    <div className="fixed inset-0 z-30 bg-[#080d1c]/90 flex items-center justify-center p-3 pt-14 sm:p-4 overflow-y-auto">
      <div className="game-panel rounded-3xl w-full max-w-3xl p-4 sm:p-6 max-h-[94dvh] overflow-y-auto">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-700/70">
          <button
            type="button"
            aria-label="Back"
            onClick={onBack}
            className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">How to Play</h1>
            <p className="text-xs text-slate-400">
              Master asymmetric visibility, shortcuts, and timing in 120-second heists
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-5">
          <div className="p-4 rounded-2xl bg-[#111e3d] border border-sky-500/40 space-y-2.5">
            <div className="flex items-center gap-2">
              <PoliceCapIcon className="w-6 h-6" />
              <h2 className="font-display text-lg font-bold text-sky-300">Playing as Police</h2>
            </div>
            <ul className="text-xs text-slate-200 space-y-1.5 list-disc pl-4">
              <li>
                <strong>Dynamic Flashlight:</strong> You only see inside your 75° beam. Walls and tall furniture block light—sweep every room carefully!
              </li>
              <li>
                <strong>Track Clues:</strong> Spot glowing blue footprints and looted cash outlines inside your light to hunt down the thief.
              </li>
              <li>
                <strong>Abilities:</strong> <b>Sprint</b> (Shift) bursts speed, <b>Scan</b> (E) extends flashlight beam range, and <b>Capture</b> (Space) arrests thieves in close line of sight.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-2xl bg-[#102920] border border-emerald-500/40 space-y-2.5">
            <div className="flex items-center gap-2">
              <ThiefMaskIcon className="w-6 h-6" />
              <h2 className="font-display text-lg font-bold text-emerald-300">Playing as Thief</h2>
            </div>
            <ul className="text-xs text-slate-200 space-y-1.5 list-disc pl-4">
              <li>
                <strong>Full Map Awareness:</strong> You see the entire lit building, the police flashlight cone, and a blue arrow showing police direction.
              </li>
              <li>
                <strong>Steal &amp; Survive 02:00:</strong> Grab cash ($100–$500), Gold Bars ($1,000), and the Rare Diamond ($2,500). Collecting all cash does not end the timer—survive until 00:00!
              </li>
              <li>
                <strong>Abilities:</strong> <b>Sprint</b> (Shift) escapes chases, <b>Sneak</b> (E) hides footprints, and <b>Decoy</b> (Space) drops a fake sound ping to lure police away.
              </li>
            </ul>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#0b1020] border border-slate-700/70 text-xs text-slate-300 space-y-1.5">
          <div className="font-display font-bold text-sm text-amber-300">Controls</div>
          <p>
            <strong>Desktop:</strong> WASD / Arrow Keys to move · Shift to Sprint · E to Scan (Police) or Sneak (Thief) · Space to Capture (Police) or Decoy (Thief) · Esc to Pause · M to Mute.
          </p>
          <p>
            <strong>Mobile / Touch:</strong> Drag the bottom-left virtual joystick for 360° analog movement and tap the bottom-right ability buttons.
          </p>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onBack}
            className="game-btn-gold px-7 py-2.5 rounded-xl font-display font-extrabold text-[#0b1020]"
          >
            Got It!
          </button>
        </div>
      </div>
    </div>
  );
};
