import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Crown,
  Gamepad2,
  MapPin,
  Palette,
  Play,
  Settings,
  Shield,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Wifi,
} from 'lucide-react';
import { MAP_LIST } from '../game/maps';
import { COSMETIC_CATALOG, getModePlayerSetup } from '../game/rules';
import type {
  Difficulty,
  GameMode,
  MapId,
  Role,
  RoomInfo,
  ScreenId,
  UserProfile,
} from '../game/types';
import {
  CharacterAvatarSVG,
  PoliceCapIcon,
  ThiefMaskIcon,
  TitleLogoSVG,
} from './GameIcons';

/* ---------------- 1. ANIMATED SPLASH SCREEN ---------------- */
export const SplashScreen: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  return (
    <div
      onClick={onDone}
      className="fixed inset-0 z-50 bg-[#0b1020] flex flex-col items-center justify-center p-6 cursor-pointer"
    >
      <div className="animate-float-slow w-full max-w-md flex flex-col items-center">
        <TitleLogoSVG className="w-full max-w-[400px] h-auto" />
        <div className="mt-6 w-56 h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
          <div
            className="h-full bg-gradient-to-r from-amber-400 via-yellow-300 to-sky-400 rounded-full"
            style={{ width: '100%', transition: 'width 1.1s ease-out' }}
          />
        </div>
        <p className="mt-3 text-xs font-semibold tracking-widest uppercase text-slate-400">
          Tap anywhere to enter
        </p>
      </div>
    </div>
  );
};

/* ---------------- 2. MAIN MENU (OVER LIVE ANIMATED CHASE) ---------------- */
interface MainMenuProps {
  profile: UserProfile;
  onQuickPlay: () => void;
  onOpenPlayMenu: () => void;
  onOpenOffline: () => void;
  onOpenFriends: () => void;
  onOpenScreen: (s: ScreenId) => void;
}

export const MainMenuScreen: React.FC<MainMenuProps> = ({
  profile,
  onQuickPlay,
  onOpenPlayMenu,
  onOpenOffline,
  onOpenFriends,
  onOpenScreen,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between hud-safe-pad">
      {/* Left gradient scrim so title & buttons sit cleanly over calm dark negative space */}
      <div
        className="fixed inset-y-0 left-0 w-full sm:w-[480px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,12,24,0.92) 0%, rgba(8,12,24,0.74) 68%, rgba(8,12,24,0) 100%)',
        }}
      />

      {/* Top Utility Row */}
      <div className="relative z-10 flex items-center justify-between gap-2 w-full">
        <div className="flex items-center gap-1.5 sm:gap-2.5 pointer-events-auto">
          <button
            type="button"
            aria-label="Settings"
            onClick={() => onOpenScreen('settings')}
            className="game-btn-gold w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#0b1020]"
          >
            <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            aria-label="How to Play"
            onClick={() => onOpenScreen('tutorial')}
            className="game-btn-gold w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#0b1020]"
          >
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            aria-label="Leaderboard"
            onClick={() => onOpenScreen('leaderboard')}
            className="game-btn-gold w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[#0b1020]"
          >
            <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            aria-label="Customize"
            onClick={() => onOpenScreen('customize')}
            className="game-btn-blue px-2.5 sm:px-3.5 h-9 sm:h-11 rounded-full flex items-center gap-1.5 sm:gap-2 text-white font-display font-bold text-xs sm:text-sm"
          >
            <Palette className="w-4 h-4" />
            <span className="hidden sm:inline">Customize</span>
          </button>
        </div>

        {/* Profile Coins & Level summary (clears top-right fullscreen toggle) */}
        <div className="pointer-events-auto hud-pill-dark rounded-full px-3 sm:px-4 py-1 sm:py-1.5 flex items-center gap-2 sm:gap-3 min-w-0 mr-11 sm:mr-12">
          <span className="font-display font-bold text-xs sm:text-sm text-white truncate max-w-[96px] sm:max-w-none">
            {profile.playerName}
          </span>
          <span className="text-slate-400" aria-hidden="true">·</span>
          <span className="font-mono-num text-[11px] sm:text-xs font-bold text-amber-300 whitespace-nowrap">
            {profile.coins.toLocaleString()} <span className="hidden sm:inline">Coins</span><span className="sm:hidden">C</span>
          </span>
          <span className="text-slate-400 hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden sm:inline font-mono-num text-xs font-semibold text-sky-300 whitespace-nowrap">
            Lv.{profile.level}
          </span>
        </div>
      </div>

      {/* Main Left-Anchored Logo & Action Stack */}
      <div className="relative z-10 flex-1 flex items-center justify-center sm:justify-start">
        <div className="pointer-events-auto menu-stack-responsive w-full max-w-[340px] sm:max-w-[360px] flex flex-col items-center sm:items-start gap-2.5 sm:gap-3">
          <TitleLogoSVG className="menu-logo-responsive w-full max-w-[270px] sm:max-w-[330px] h-auto sm:-ml-2" />

          <button
            type="button"
            data-start="true"
            onClick={onQuickPlay}
            className="game-btn-gold menu-primary-btn-responsive w-full py-3 sm:py-3.5 px-5 sm:px-6 rounded-2xl flex items-center justify-center gap-2.5 sm:gap-3 font-display text-xl sm:text-2xl font-extrabold text-[#0b1020] tracking-wide"
          >
            <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
            <span>QUICK PLAY</span>
          </button>

          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 w-full">
            <button
              type="button"
              onClick={onOpenFriends}
              className="game-btn-blue menu-secondary-btn-responsive py-2.5 sm:py-3 px-2.5 sm:px-3 rounded-2xl flex items-center justify-center gap-1.5 sm:gap-2 font-display text-xs sm:text-base font-bold text-white whitespace-nowrap"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Play with Friends</span>
            </button>

            <button
              type="button"
              onClick={onOpenOffline}
              className="game-btn-emerald menu-secondary-btn-responsive py-2.5 sm:py-3 px-2.5 sm:px-3 rounded-2xl flex items-center justify-center gap-1.5 sm:gap-2 font-display text-xs sm:text-base font-bold text-white whitespace-nowrap"
            >
              <Gamepad2 className="w-4 h-4 shrink-0" />
              <span>Offline Practice</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenPlayMenu}
            className="game-btn-dark menu-secondary-btn-responsive w-full py-2 sm:py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 font-display text-xs sm:text-sm font-bold text-slate-100"
          >
            <MapPin className="w-4 h-4 text-amber-300" />
            <span>Mode, Role &amp; Map Select</span>
          </button>
        </div>
      </div>

      {/* Bottom Clean Single-Line Control Hint (desktop only so mobile stays clutter-free) */}
      <div className="relative z-10 hidden lg:flex items-center justify-between text-xs font-semibold text-white/85 hud-text-stroke-sm">
        <span>WASD Move · Shift Sprint · E Scan / Sneak · Space Capture / Decoy · Enter Quick Play</span>
      </div>
    </div>
  );
};

/* ---------------- 3-6. PLAY SETUP FLOW (PLAY MENU / MODE / ROLE / MAP) ---------------- */
interface PlaySetupProps {
  screen: 'play-menu' | 'mode-select' | 'role-select' | 'map-select';
  selectedMode: GameMode;
  selectedRole: Role;
  selectedMap: MapId;
  difficulty: Difficulty;
  profile: UserProfile;
  onSelectMode: (m: GameMode) => void;
  onSelectRole: (r: Role) => void;
  onSelectMap: (id: MapId) => void;
  onSelectDifficulty: (d: Difficulty) => void;
  onNavigate: (s: ScreenId) => void;
  onLaunchOffline: () => void;
  onStartMatchmaking: () => void;
  onBack: () => void;
}

export const PlaySetupScreen: React.FC<PlaySetupProps> = ({
  screen,
  selectedMode,
  selectedRole,
  selectedMap,
  difficulty,
  profile,
  onSelectMode,
  onSelectRole,
  onSelectMap,
  onSelectDifficulty,
  onNavigate,
  onLaunchOffline,
  onStartMatchmaking,
  onBack,
}) => {
  const policeSkinMeta = COSMETIC_CATALOG.find((c) => c.value === profile.customization.policeSkin);
  const thiefSkinMeta = COSMETIC_CATALOG.find((c) => c.value === profile.customization.thiefSkin);

  const tabs: { id: 'mode-select' | 'role-select' | 'map-select'; label: string }[] = [
    { id: 'mode-select', label: '1. Game Mode' },
    { id: 'role-select', label: '2. Character Role' },
    { id: 'map-select', label: '3. Heist Map' },
  ];

  const activeTab = screen === 'play-menu' ? 'mode-select' : screen;

  const modes: { id: GameMode; title: string; players: string; desc: string; accent: string }[] = [
    {
      id: 'offline-practice',
      title: 'Offline Practice',
      players: 'Solo vs Smart AI',
      desc: 'Play immediately as Police or Thief against Easy, Medium, or Hard AI.',
      accent: '#10b981',
    },
    {
      id: 'classic-1v1',
      title: 'Classic 1v1',
      players: '1 Police vs 1 Thief',
      desc: 'Pure stealth duel. Police captures to win; Thief survives 02:00 with cash.',
      accent: '#f59e0b',
    },
    {
      id: 'cash-rush',
      title: 'Cash Rush',
      players: '1 Police vs 4 Thieves',
      desc: 'Thieves race for top cash haul. Highest-scoring uncaptured thief wins!',
      accent: '#38bdf8',
    },
    {
      id: 'team-heist',
      title: 'Team Heist',
      players: '2 Police vs 4 Thieves',
      desc: 'Thieves pool crew loot; Police duo must capture every thief before time expires.',
      accent: '#a855f7',
    },
    {
      id: 'private-room',
      title: 'Private Room',
      players: 'Room Code Invite',
      desc: 'Create or join a custom lobby with friends and choose roles freely.',
      accent: '#ec4899',
    },
  ];

  return (
    <div className="fixed inset-0 z-30 bg-[#080d1c]/88 flex items-center justify-center p-2.5 pt-14 sm:p-6 overflow-y-auto">
      <div className="game-panel rounded-3xl w-full max-w-4xl p-4 sm:p-6 flex flex-col max-h-[94dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-700/70">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Back to main menu"
              onClick={onBack}
              className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-display text-2xl font-bold text-white leading-tight">
                Heist Mission Setup
              </h1>
              <p className="text-xs text-slate-400">
                Choose your mode, role, and building before the 2-minute timer starts
              </p>
            </div>
          </div>

          {/* Step Tabs */}
          <div className="hidden md:flex items-center gap-1.5 bg-[#0b1020] p-1 rounded-xl border border-slate-700/80">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onNavigate(t.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-amber-400 text-[#0b1020]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Tabs */}
        <div className="flex md:hidden items-center gap-1.5 bg-[#0b1020] p-1 rounded-xl border border-slate-700/80 mt-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigate(t.id)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                activeTab === t.id ? 'bg-amber-400 text-[#0b1020]' : 'text-slate-300'
              }`}
            >
              {t.label.slice(3)}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto py-4">
          {activeTab === 'mode-select' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {modes.map((m) => {
                  const selected = selectedMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectMode(m.id);
                        if (m.id === 'private-room') {
                          onNavigate('create-room');
                        }
                      }}
                      className={`text-left p-4 rounded-2xl border-2 transition-all ${
                        selected
                          ? 'bg-slate-800/95 border-amber-400 shadow-lg'
                          : 'bg-[#0d1428] border-slate-700/80 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-display font-bold text-lg text-white">
                          {m.title}
                        </span>
                        {selected && <Check className="w-5 h-5 text-amber-400 shrink-0" />}
                      </div>
                      <div className="text-xs font-bold mb-2" style={{ color: m.accent }}>
                        {m.players}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{m.desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* AI Difficulty selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#0b1020] border border-slate-700/70">
                <div>
                  <span className="font-display font-bold text-sm text-white">AI Difficulty</span>
                  <span className="text-xs text-slate-400 ml-2">
                    Applies to Offline Practice &amp; AI bot slots
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onSelectDifficulty(d)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                        difficulty === d
                          ? 'bg-emerald-500 text-[#0b1020]'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'role-select' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Police Role Card */}
              <button
                type="button"
                onClick={() => onSelectRole('police')}
                className={`text-left p-5 rounded-2xl border-2 transition-all ${
                  selectedRole === 'police'
                    ? 'bg-[#132245] border-sky-400 shadow-lg'
                    : 'bg-[#0d1428] border-slate-700/80 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center gap-4 mb-3">
                  <CharacterAvatarSVG
                    role="police"
                    primaryColor={policeSkinMeta?.previewPrimary ?? '#2563eb'}
                    secondaryColor={policeSkinMeta?.previewSecondary ?? '#fbbf24'}
                    className="w-16 h-16 shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <PoliceCapIcon className="w-5 h-5" />
                      <h2 className="font-display text-xl font-bold text-white">Police Officer</h2>
                    </div>
                    <p className="text-xs font-semibold text-sky-300 mt-0.5">
                      Hunter · Flashlight Fog-of-War · Faster Base Speed
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed mb-3">
                  Sweep the dark building with your dynamic raycasted flashlight, track glowing footprints and missing cash clues, and capture the thief before 02:00 expires.
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-[#0b1020]/80">
                    <div className="text-[11px] font-bold text-amber-300">Capture</div>
                    <div className="text-[10px] text-slate-400">Close LOS</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[#0b1020]/80">
                    <div className="text-[11px] font-bold text-sky-300">Sprint</div>
                    <div className="text-[10px] text-slate-400">2.5s / 8s CD</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[#0b1020]/80">
                    <div className="text-[11px] font-bold text-yellow-200">Scan</div>
                    <div className="text-[10px] text-slate-400">Long Beam</div>
                  </div>
                </div>
              </button>

              {/* Thief Role Card */}
              <button
                type="button"
                onClick={() => onSelectRole('thief')}
                className={`text-left p-5 rounded-2xl border-2 transition-all ${
                  selectedRole === 'thief'
                    ? 'bg-[#122b23] border-emerald-400 shadow-lg'
                    : 'bg-[#0d1428] border-slate-700/80 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center gap-4 mb-3">
                  <CharacterAvatarSVG
                    role="thief"
                    primaryColor={thiefSkinMeta?.previewPrimary ?? '#18181b'}
                    secondaryColor={thiefSkinMeta?.previewSecondary ?? '#f8fafc'}
                    className="w-16 h-16 shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <ThiefMaskIcon className="w-5 h-5" />
                      <h2 className="font-display text-xl font-bold text-white">Master Thief</h2>
                    </div>
                    <p className="text-xs font-semibold text-emerald-300 mt-0.5">
                      Stealth Strategist · Full Building Vision · Loot Collector
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed mb-3">
                  See the entire illuminated mansion, watch the police flashlight cone and blue movement arrow, slip through secret passages, and survive for 02:00 with maximum cash!
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-[#0b1020]/80">
                    <div className="text-[11px] font-bold text-amber-300">Sprint</div>
                    <div className="text-[10px] text-slate-400">Burst Escape</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[#0b1020]/80">
                    <div className="text-[11px] font-bold text-emerald-300">Sneak</div>
                    <div className="text-[10px] text-slate-400">No Footprints</div>
                  </div>
                  <div className="p-2 rounded-xl bg-[#0b1020]/80">
                    <div className="text-[11px] font-bold text-sky-300">Decoy</div>
                    <div className="text-[10px] text-slate-400">Fake Sound</div>
                  </div>
                </div>
              </button>
            </div>
          )}

          {activeTab === 'map-select' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MAP_LIST.map((m) => {
                const selected = selectedMap === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMap(m.id)}
                    className={`text-left p-4 rounded-2xl border-2 transition-all flex items-start justify-between gap-3 ${
                      selected
                        ? 'bg-slate-800/95 border-amber-400 shadow-lg'
                        : 'bg-[#0d1428] border-slate-700/80 hover:border-slate-500'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-lg text-white">{m.name}</span>
                        <span
                          className="text-[11px] font-bold"
                          style={{ color: m.themeColor }}
                        >
                          {m.difficultyLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1">{m.subtitle}</p>
                      <p className="text-[11px] text-slate-400 mt-2 font-mono-num">
                        {m.rooms.length} Rooms · {m.cashSpots.length} Loot Spots · {m.secretPassages.length} Secret Passages
                      </p>
                    </div>
                    {selected && <Check className="w-5 h-5 text-amber-400 shrink-0 mt-1" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="pt-4 border-t border-slate-700/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            <span className="font-bold text-white">{getModePlayerSetup(selectedMode).label}</span>
            <span className="mx-2 text-slate-500">·</span>
            <span className="font-bold text-amber-300 capitalize">{selectedRole}</span>
            <span className="mx-2 text-slate-500">·</span>
            <span>{MAP_LIST.find((m) => m.id === selectedMap)?.name}</span>
          </div>

          <div className="flex items-center gap-2.5">
            {activeTab !== 'map-select' && (
              <button
                type="button"
                onClick={() =>
                  onNavigate(activeTab === 'mode-select' ? 'role-select' : 'map-select')
                }
                className="game-btn-dark px-5 py-2.5 rounded-xl font-display text-sm font-bold text-white"
              >
                Next Step
              </button>
            )}

            {selectedMode === 'offline-practice' ? (
              <button
                type="button"
                onClick={onLaunchOffline}
                className="game-btn-gold px-6 py-2.5 rounded-xl font-display text-base font-extrabold text-[#0b1020] flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Practice</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onLaunchOffline}
                  className="game-btn-emerald px-4 py-2.5 rounded-xl font-display text-sm font-bold text-white"
                >
                  Play vs AI Now
                </button>
                <button
                  type="button"
                  onClick={onStartMatchmaking}
                  className="game-btn-gold px-5 py-2.5 rounded-xl font-display text-base font-extrabold text-[#0b1020] flex items-center gap-2"
                >
                  <Wifi className="w-4 h-4" />
                  <span>Find Online Match</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- 7-10. MULTIPLAYER MATCHMAKING, CREATE/JOIN ROOM & LOBBY ---------------- */
interface MultiplayerScreensProps {
  screen: 'matchmaking' | 'create-room' | 'join-room' | 'lobby';
  selectedMode: GameMode;
  selectedMap: MapId;
  selectedRole: Role;
  room: RoomInfo | null;
  selfId: string;
  matchmakingStatus: { playersFound: number; needed: number };
  errorMsg: string | null;
  busy: boolean;
  onSelectMode: (m: GameMode) => void;
  onSelectMap: (id: MapId) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onUpdateLobbyPlayer: (patch: { role?: Role | 'auto'; ready?: boolean }) => void;
  onUpdateLobbySettings: (patch: { mode?: GameMode; mapId?: MapId }) => void;
  onStartRoomMatch: () => void;
  onFallbackOffline: () => void;
  onNavigate: (s: ScreenId) => void;
  onLeave: () => void;
}

export const MultiplayerScreens: React.FC<MultiplayerScreensProps> = ({
  screen,
  selectedMode,
  selectedMap,
  room,
  selfId,
  matchmakingStatus,
  errorMsg,
  busy,
  onSelectMode,
  onSelectMap,
  onCreateRoom,
  onJoinRoom,
  onUpdateLobbyPlayer,
  onUpdateLobbySettings,
  onStartRoomMatch,
  onFallbackOffline,
  onNavigate,
  onLeave,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-30 bg-[#080d1c]/90 flex items-center justify-center p-3 pt-14 sm:p-4 overflow-y-auto">
      <div className="game-panel rounded-3xl w-full max-w-2xl p-4 sm:p-6 max-h-[94dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-700/70">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Leave and go back"
              onClick={onLeave}
              className="game-btn-dark w-10 h-10 rounded-xl flex items-center justify-center text-white"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="font-display text-2xl font-bold text-white">
              {screen === 'matchmaking' && 'Public Matchmaking'}
              {screen === 'create-room' && 'Play with Friends'}
              {screen === 'join-room' && 'Join Private Room'}
              {screen === 'lobby' && `Room Lobby · ${room?.code ?? ''}`}
            </h1>
          </div>

          {(screen === 'create-room' || screen === 'join-room') && (
            <div className="flex items-center gap-1 bg-[#0b1020] p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => onNavigate('create-room')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  screen === 'create-room' ? 'bg-amber-400 text-[#0b1020]' : 'text-slate-300'
                }`}
              >
                Create Room
              </button>
              <button
                type="button"
                onClick={() => onNavigate('join-room')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  screen === 'join-room' ? 'bg-amber-400 text-[#0b1020]' : 'text-slate-300'
                }`}
              >
                Join by Code
              </button>
            </div>
          )}
        </div>

        {/* MATCHMAKING */}
        {screen === 'matchmaking' && (
          <div className="py-8 text-center flex flex-col items-center">
            <div className="w-16 h-16 rounded-full border-4 border-amber-400 border-t-transparent animate-spin mb-5" />
            <h2 className="font-display text-xl font-bold text-white">
              Searching for Online Players...
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Mode: {getModePlayerSetup(selectedMode).label} · Queue: {matchmakingStatus.playersFound}/
              {matchmakingStatus.needed} players
            </p>
            <p className="text-xs text-slate-400 mt-3 max-w-md">
              Open another browser tab to join live 1v1 multiplayer on this server, or jump in immediately with smart AI opponents.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
              <button
                type="button"
                onClick={onFallbackOffline}
                className="game-btn-gold px-6 py-2.5 rounded-xl font-display font-bold text-[#0b1020]"
              >
                Start Now with AI Bots
              </button>
              <button
                type="button"
                onClick={onLeave}
                className="game-btn-dark px-5 py-2.5 rounded-xl font-display font-bold text-white"
              >
                Cancel Search
              </button>
            </div>
          </div>
        )}

        {/* CREATE PRIVATE ROOM */}
        {screen === 'create-room' && (
          <div className="py-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">Game Mode</label>
              <div className="grid grid-cols-3 gap-2">
                {(['classic-1v1', 'cash-rush', 'team-heist'] as GameMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onSelectMode(m)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border-2 transition-colors ${
                      selectedMode === m
                        ? 'bg-slate-800 border-amber-400 text-white'
                        : 'bg-[#0b1020] border-slate-700 text-slate-300'
                    }`}
                  >
                    {getModePlayerSetup(m).label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2">Building Map</label>
              <div className="grid grid-cols-2 gap-2">
                {MAP_LIST.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMap(m.id)}
                    className={`p-3 rounded-xl text-left border-2 transition-colors ${
                      selectedMap === m.id
                        ? 'bg-slate-800 border-amber-400 text-white'
                        : 'bg-[#0b1020] border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">{m.name}</div>
                    <div className="text-[11px] text-slate-400">{m.difficultyLabel}</div>
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={onCreateRoom}
              className="game-btn-gold w-full py-3.5 rounded-2xl font-display text-lg font-extrabold text-[#0b1020] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <UserPlus className="w-5 h-5" />
              <span>{busy ? 'Creating Room...' : 'Create Private Room'}</span>
            </button>
          </div>
        )}

        {/* JOIN PRIVATE ROOM BY CODE */}
        {screen === 'join-room' && (
          <form
            className="py-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim().length < 4) return;
              onJoinRoom(joinCode.trim().toUpperCase());
            }}
          >
            <div>
              <label htmlFor="room-code-input" className="block text-xs font-bold text-slate-300 mb-2">
                Enter 6-Character Room Code
              </label>
              <input
                id="room-code-input"
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="E.G. H7K9PA"
                className="w-full px-4 py-3.5 rounded-xl bg-[#0b1020] border-2 border-slate-600 focus:border-amber-400 outline-none font-mono-num text-2xl tracking-[0.28em] text-center font-bold text-white uppercase"
              />
            </div>

            {errorMsg && (
              <p className="text-xs font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || joinCode.trim().length < 4}
              className="game-btn-blue w-full py-3.5 rounded-2xl font-display text-lg font-bold text-white disabled:opacity-50"
            >
              {busy ? 'Joining...' : 'Join Private Room'}
            </button>
          </form>
        )}

        {/* PLAYER LOBBY */}
        {screen === 'lobby' && room && (
          <div className="py-4 space-y-4">
            {/* Room Code Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#0b1020] border-2 border-amber-400/70">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Invite Room Code
                </div>
                <div
                  data-testid="room-code-value"
                  className="font-mono-num text-3xl font-extrabold tracking-[0.22em] text-white"
                >
                  {room.code}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="game-btn-dark px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-2"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>

            {/* Role & Ready Controls for Self */}
            {(() => {
              const me = room.players.find((p) => p.id === selfId);
              const isHost = room.hostId === selfId;
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-800/60">
                    <span className="text-xs font-bold text-slate-200">Your Role Preference</span>
                    <div className="flex items-center gap-1.5">
                      {(['auto', 'police', 'thief'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => onUpdateLobbyPlayer({ role: r })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                            me?.role === r
                              ? 'bg-amber-400 text-[#0b1020]'
                              : 'bg-[#0b1020] text-slate-300 hover:text-white'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Host Map/Mode quick switcher */}
                  {isHost && (
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Lobby game mode"
                        value={room.mode}
                        onChange={(e) => onUpdateLobbySettings({ mode: e.target.value as GameMode })}
                        className="px-3 py-2 rounded-xl bg-[#0b1020] border border-slate-700 text-xs font-bold text-white"
                      >
                        <option value="classic-1v1">Classic 1v1</option>
                        <option value="cash-rush">Cash Rush (1v4)</option>
                        <option value="team-heist">Team Heist (2v4)</option>
                      </select>
                      <select
                        aria-label="Lobby map"
                        value={room.mapId}
                        onChange={(e) => onUpdateLobbySettings({ mapId: e.target.value as MapId })}
                        className="px-3 py-2 rounded-xl bg-[#0b1020] border border-slate-700 text-xs font-bold text-white"
                      >
                        {MAP_LIST.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Player List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
                      <span>
                        Connected Players ({room.players.length}/{room.maxPlayers})
                      </span>
                      <span>Open slots auto-fill with AI on Start</span>
                    </div>
                    {room.players.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0b1020] border border-slate-700/80"
                      >
                        <div className="flex items-center gap-2.5">
                          {p.isHost ? (
                            <Crown className="w-4 h-4 text-amber-400" />
                          ) : (
                            <Shield className="w-4 h-4 text-sky-400" />
                          )}
                          <span className="font-bold text-sm text-white">
                            {p.name}
                            {p.id === selfId ? ' (You)' : ''}
                          </span>
                          <span className="text-xs text-slate-400 capitalize">· {p.role}</span>
                        </div>
                        <span
                          className={`text-xs font-bold ${
                            p.ready ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {p.ready ? 'Ready' : 'Not Ready'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Start / Ready Footer */}
                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => onUpdateLobbyPlayer({ ready: !me?.ready })}
                      className="game-btn-dark px-5 py-2.5 rounded-xl font-display font-bold text-sm text-white"
                    >
                      {me?.ready ? 'Set Not Ready' : 'Mark Ready'}
                    </button>

                    {isHost ? (
                      <button
                        type="button"
                        onClick={onStartRoomMatch}
                        className="game-btn-gold px-7 py-3 rounded-xl font-display text-base font-extrabold text-[#0b1020] flex items-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Start Private Match</span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-amber-300">
                        Waiting for host to start...
                      </span>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
