import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameCanvasView, type GameCanvasHandle } from './components/GameCanvasView';
import { GameplayHUD, type HudSnapshot } from './components/GameplayHUD';
import {
  MainMenuScreen,
  MultiplayerScreens,
  PlaySetupScreen,
  SplashScreen,
} from './components/MenuScreens';
import {
  CustomizeScreen,
  LeaderboardScreen,
  ResultsScreen,
  SettingsScreen,
  TutorialScreen,
} from './components/ModalScreens';
import { ViewportControls } from './components/ViewportControls';
import { gameAudio } from './game/audio';
import { multiplayerClient } from './game/multiplayer';
import { COSMETIC_CATALOG, DEFAULT_CUSTOMIZATION, getModePlayerSetup } from './game/rules';
import type { PlayerSpawnConfig } from './game/simulation';
import {
  loadLocalLeaderboard,
  loadUserProfile,
  loadUserSettings,
  saveLocalLeaderboardEntry,
  saveUserProfile,
  saveUserSettings,
} from './game/storage';
import type {
  Difficulty,
  GameMode,
  LeaderboardEntry,
  MapId,
  MatchResultSummary,
  Role,
  RoomInfo,
  ScreenId,
  SimState,
  UserProfile,
  UserSettings,
} from './game/types';

function createInitialHud(role: Role, startPlaying = false): HudSnapshot {
  return {
    phase: startPlaying ? 'playing' : 'countdown',
    countdownInt: startPlaying ? 0 : 3,
    timeRemaining: 120,
    elapsed: 0,
    role,
    cashCollected: 0,
    bundlesCollected: 0,
    totalBundles: 10,
    remainingBundles: 10,
    activePlayers: 2,
    totalPlayers: 2,
    capturesCount: 0,
    sprintCooldownLeft: 0,
    sprintActive: false,
    secondaryCooldownLeft: 0,
    secondaryActive: false,
    actionCooldownLeft: 0,
    captureReadyInRange: false,
    isOnline: false,
  };
}

export default function App() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const autostart = params.get('autostart') === '1';
  const paramRole = params.get('role') === 'police' ? 'police' : 'thief';

  const [screen, setScreen] = useState<ScreenId>(autostart ? 'gameplay' : 'splash');
  const [settingsOverlayOpen, setSettingsOverlayOpen] = useState(false);

  // Persistent player profile, settings & leaderboard
  const [profile, setProfile] = useState<UserProfile>(() => loadUserProfile());
  const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLocalLeaderboard());

  // Match configuration
  const [selectedMode, setSelectedMode] = useState<GameMode>('offline-practice');
  const [selectedRole, setSelectedRole] = useState<Role>(paramRole);
  const [selectedMap, setSelectedMap] = useState<MapId>('luxury-mansion');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');

  // Active Match runtime
  const [canvasMode, setCanvasMode] = useState<'showcase' | 'offline' | 'online'>(
    autostart ? 'offline' : 'showcase',
  );
  const [matchKey, setMatchKey] = useState<number>(1);
  const [paused, setPaused] = useState<boolean>(false);
  const [selfId, setSelfId] = useState<string>('local-player');
  const [skipCountdown, setSkipCountdown] = useState<boolean>(autostart);
  const [initialOnlineState, setInitialOnlineState] = useState<SimState | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(() => createInitialHud(paramRole, autostart));
  const [matchResult, setMatchResult] = useState<MatchResultSummary | null>(null);
  const [minimized, setMinimized] = useState<boolean>(false);
  const [immersive, setImmersive] = useState<boolean>(false);

  // Multiplayer room & matchmaking state
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [matchmakingStatus, setMatchmakingStatus] = useState({ playersFound: 1, needed: 2 });
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpBusy, setMpBusy] = useState(false);

  const canvasRef = useRef<GameCanvasHandle | null>(null);

  // Sync audio volumes whenever settings change
  useEffect(() => {
    gameAudio.updateSettings(settings);
    saveUserSettings(settings);
  }, [settings]);

  // Persist profile
  useEffect(() => {
    saveUserProfile(profile);
  }, [profile]);

  // Auto-advance splash screen cleanly
  useEffect(() => {
    if (screen !== 'splash') return;
    const t = window.setTimeout(() => {
      setScreen('main-menu');
    }, 1050);
    return () => window.clearTimeout(t);
  }, [screen]);

  // Fetch server leaderboard on mount (falls back gracefully offline)
  useEffect(() => {
    fetch('/api/leaderboard')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.entries) && data.entries.length > 0) {
          setLeaderboard(data.entries);
        }
      })
      .catch(() => {});
  }, []);

  // Mirror state machine to document.body.dataset.state for deterministic accessibility & testing
  useEffect(() => {
    if (screen === 'gameplay' || screen === 'countdown') {
      document.body.dataset.state = paused ? 'paused' : 'playing';
    } else if (screen === 'results') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'title';
    }
  }, [screen, paused]);

  // Manage background stealth music
  useEffect(() => {
    if ((screen === 'gameplay' || screen === 'countdown') && !paused && !minimized) {
      gameAudio.startMusic();
    } else {
      gameAudio.stopMusic();
    }
    return () => {
      gameAudio.stopMusic();
    };
  }, [screen, paused, minimized]);

  // Build local offline roster based on selected mode & role
  const offlineRoster = useMemo<PlayerSpawnConfig[]>(() => {
    const setup = getModePlayerSetup(selectedMode);
    const list: PlayerSpawnConfig[] = [
      {
        id: 'local-player',
        name: profile.playerName || 'Agent',
        role: selectedRole,
        isAI: false,
        customization: profile.customization,
      },
    ];

    const policeNeeded = Math.max(0, setup.policeCount - (selectedRole === 'police' ? 1 : 0));
    const thiefNeeded = Math.max(0, setup.thiefCount - (selectedRole === 'thief' ? 1 : 0));

    const copNames = ['Officer Vance', 'Sgt. Cole'];
    const thiefNames = ['Shadow Fox', 'Velvet Jack', 'Silk Crow', 'Sly Viper'];

    for (let i = 0; i < policeNeeded; i++) {
      list.push({
        id: `ai-cop-${i}`,
        name: copNames[i % copNames.length],
        role: 'police',
        isAI: true,
        customization: { ...DEFAULT_CUSTOMIZATION },
      });
    }
    for (let i = 0; i < thiefNeeded; i++) {
      list.push({
        id: `ai-thief-${i}`,
        name: thiefNames[i % thiefNames.length],
        role: 'thief',
        isAI: true,
        customization: { ...DEFAULT_CUSTOMIZATION },
      });
    }
    return list;
  }, [selectedMode, selectedRole, profile.playerName, profile.customization]);

  // Launch Offline / Local Match
  const launchOfflineMatch = useCallback(
    (overrideRole?: Role, overrideMode?: GameMode, instantStart = false) => {
      gameAudio.unlock();
      gameAudio.playClick();
      const roleToUse = overrideRole ?? selectedRole;
      if (overrideRole) setSelectedRole(overrideRole);
      if (overrideMode) setSelectedMode(overrideMode);
      setSelfId('local-player');
      setInitialOnlineState(null);
      setSkipCountdown(instantStart);
      setCanvasMode('offline');
      setMatchResult(null);
      setPaused(false);
      setHud(createInitialHud(roleToUse, instantStart));
      setMatchKey((k) => k + 1);
      setScreen('gameplay');
      document.body.dataset.state = 'playing';
      (document.activeElement as HTMLElement | null)?.blur?.();
    },
    [selectedRole],
  );

  // Wire Socket.IO multiplayer callbacks
  useEffect(() => {
    multiplayerClient.setCallbacks({
      onRoomUpdated: (updatedRoom) => {
        setRoom(updatedRoom);
        setSelectedMode(updatedRoom.mode);
        setSelectedMap(updatedRoom.mapId);
      },
      onMatchStarted: (payload) => {
        setSelfId(payload.selfId);
        setSelectedMap(payload.state.mapId);
        setSelectedMode(payload.state.mode);
        setInitialOnlineState(payload.state);
        const me = payload.state.players.find((p) => p.id === payload.selfId);
        setHud(createInitialHud(me?.role ?? 'thief'));
        setCanvasMode('online');
        setSkipCountdown(false);
        setMatchResult(null);
        setPaused(false);
        setMatchKey((k) => k + 1);
        setScreen('gameplay');
        document.body.dataset.state = 'playing';
      },
      onMatchState: (state) => {
        canvasRef.current?.applyOnlineState(state);
      },
      onMatchmakingStatus: (status) => {
        setMatchmakingStatus({
          playersFound: status.playersFound,
          needed: status.needed,
        });
      },
    });
  }, []);

  // Enter / Space quick-start shortcut on Main Menu
  useEffect(() => {
    if (screen !== 'main-menu') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        launchOfflineMatch(selectedRole, 'classic-1v1', false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, launchOfflineMatch, selectedRole]);

  // Handle Match Completion -> award XP, coins, leaderboard, victory/defeat sound
  const handleMatchEnd = useCallback(
    (result: MatchResultSummary, playerSelfId: string) => {
      setMatchResult(result);
      setPaused(false);
      setScreen('results');

      const selfRow = result.players.find((p) => p.id === playerSelfId) ?? result.players[0];
      if (!selfRow) return;

      const isWin =
        selfRow.role === result.winnerRole &&
        (result.mode === 'team-heist' ||
          selfRow.role === 'police' ||
          selfRow.id === result.winnerPlayerId ||
          !selfRow.captured);

      if (isWin) gameAudio.playVictory();
      else gameAudio.playDefeat();

      // Update profile stats & reward coins
      setProfile((prev) => {
        const nextXp = prev.xp + selfRow.xpEarned;
        const nextLevel = Math.max(1, Math.floor(nextXp / 300) + 1);
        return {
          ...prev,
          coins: prev.coins + selfRow.coinsEarned,
          xp: nextXp,
          level: nextLevel,
          bestThiefScore:
            selfRow.role === 'thief'
              ? Math.max(prev.bestThiefScore, selfRow.cashCollected)
              : prev.bestThiefScore,
          totalCaptures: prev.totalCaptures + selfRow.capturesCount,
          matchesWon: prev.matchesWon + (isWin ? 1 : 0),
          matchesPlayed: prev.matchesPlayed + 1,
        };
      });

      // Record score to local & server leaderboard
      const scoreVal =
        selfRow.role === 'thief'
          ? selfRow.cashCollected
          : selfRow.capturesCount * 1200 + result.remainingSec * 20;

      if (scoreVal > 0) {
        const entry: LeaderboardEntry = {
          id: `local-${Date.now()}`,
          name: selfRow.name,
          role: selfRow.role,
          mode: result.mode,
          score: scoreVal,
          captures: selfRow.capturesCount,
          survivalTime: selfRow.survivalTime,
          mapId: result.mapId,
          date: new Date().toISOString().slice(0, 10),
        };
        const updatedLocal = saveLocalLeaderboardEntry(entry);
        setLeaderboard(updatedLocal);

        fetch('/api/leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.entries) setLeaderboard(data.entries);
          })
          .catch(() => {});
      }
    },
    [],
  );

  // Multiplayer Room Actions
  const handleCreateRoom = async () => {
    gameAudio.unlock();
    gameAudio.playClick();
    setMpBusy(true);
    setMpError(null);
    const modeForRoom: GameMode =
      selectedMode === 'offline-practice' || selectedMode === 'private-room'
        ? 'classic-1v1'
        : selectedMode;
    const resp = await multiplayerClient.createRoom({
      name: profile.playerName,
      mode: modeForRoom,
      mapId: selectedMap,
      role: selectedRole,
      customization: profile.customization,
    });
    setMpBusy(false);
    if (resp.ok && resp.room) {
      setRoom(resp.room);
      setSelfId(resp.selfId || multiplayerClient.selfId);
      setScreen('lobby');
    } else {
      setMpError(resp.error ?? 'Could not create private room.');
    }
  };

  const handleJoinRoom = async (code: string) => {
    gameAudio.unlock();
    gameAudio.playClick();
    setMpBusy(true);
    setMpError(null);
    const resp = await multiplayerClient.joinRoom({
      code,
      name: profile.playerName,
      role: selectedRole,
      customization: profile.customization,
    });
    setMpBusy(false);
    if (resp.ok && resp.room) {
      setRoom(resp.room);
      setSelfId(resp.selfId || multiplayerClient.selfId);
      setScreen('lobby');
    } else {
      setMpError(resp.error ?? 'Could not join room.');
    }
  };

  const handleStartMatchmaking = () => {
    gameAudio.unlock();
    gameAudio.playClick();
    setMpError(null);
    const modeToQueue: GameMode =
      selectedMode === 'offline-practice' || selectedMode === 'private-room'
        ? 'classic-1v1'
        : selectedMode;
    setSelectedMode(modeToQueue);
    setMatchmakingStatus({ playersFound: 1, needed: 2 });
    setScreen('matchmaking');
    multiplayerClient.joinMatchmaking({
      name: profile.playerName,
      mode: modeToQueue,
      mapId: selectedMap,
      role: selectedRole,
      customization: profile.customization,
    });
  };

  const handleReturnToMenu = () => {
    gameAudio.playClick();
    multiplayerClient.cancelMatchmaking();
    multiplayerClient.leaveRoom();
    setRoom(null);
    setPaused(false);
    setMatchResult(null);
    setCanvasMode('showcase');
    setScreen('main-menu');
  };

  const handleEquipOrBuyCosmetic = (itemId: string) => {
    gameAudio.playClick();
    const item = COSMETIC_CATALOG.find((c) => c.id === itemId);
    if (!item) return;

    setProfile((prev) => {
      const owned = prev.unlockedSkins.includes(item.id);
      if (owned) {
        return {
          ...prev,
          customization: {
            ...prev.customization,
            [item.category]: item.value,
          },
        };
      }
      if (prev.coins < item.cost) return prev;
      return {
        ...prev,
        coins: prev.coins - item.cost,
        unlockedSkins: [...prev.unlockedSkins, item.id],
        customization: {
          ...prev.customization,
          [item.category]: item.value,
        },
      };
    });
  };

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handlePauseToggle = useCallback(() => {
    gameAudio.playClick();
    setPaused((p) => !p);
  }, []);

  return (
    <main
      data-fullscreen={immersive ? 'true' : 'false'}
      data-minimized={minimized ? 'true' : 'false'}
      className="relative w-screen h-[100dvh] overflow-hidden bg-[#0b1020] select-none touch-none"
    >
      {/* Isolated 60 FPS Canvas Layer (runs live showcase on menu & active game during matches) */}
      <GameCanvasView
        ref={canvasRef}
        mode={canvasMode}
        matchKey={matchKey}
        gameMode={selectedMode}
        mapId={selectedMap}
        difficulty={difficulty}
        roster={offlineRoster}
        selfId={selfId}
        initialOnlineState={initialOnlineState}
        paused={paused || settingsOverlayOpen || minimized}
        settings={settings}
        skipCountdown={skipCountdown}
        onHudUpdate={setHud}
        onMatchEnd={handleMatchEnd}
        onPauseRequest={handlePauseToggle}
        onMuteToggle={handleToggleMute}
      />

      {/* 1. Animated Splash Screen */}
      {screen === 'splash' && (
        <SplashScreen
          onDone={() => {
            gameAudio.unlock();
            setScreen('main-menu');
          }}
        />
      )}

      {/* 2. Main Menu */}
      {screen === 'main-menu' && (
        <MainMenuScreen
          profile={profile}
          onQuickPlay={() => launchOfflineMatch(selectedRole, 'classic-1v1', false)}
          onOpenPlayMenu={() => {
            gameAudio.playClick();
            setScreen('mode-select');
          }}
          onOpenOffline={() => {
            gameAudio.playClick();
            setSelectedMode('offline-practice');
            setScreen('role-select');
          }}
          onOpenFriends={() => {
            gameAudio.playClick();
            setMpError(null);
            multiplayerClient.connect();
            setScreen('create-room');
          }}
          onOpenScreen={(target) => {
            gameAudio.playClick();
            setScreen(target);
          }}
        />
      )}

      {/* 3-6. Play Menu / Game Mode / Role / Map Selection */}
      {(screen === 'play-menu' ||
        screen === 'mode-select' ||
        screen === 'role-select' ||
        screen === 'map-select') && (
        <PlaySetupScreen
          screen={screen}
          selectedMode={selectedMode}
          selectedRole={selectedRole}
          selectedMap={selectedMap}
          difficulty={difficulty}
          profile={profile}
          onSelectMode={(m) => {
            gameAudio.playClick();
            setSelectedMode(m);
          }}
          onSelectRole={(r) => {
            gameAudio.playClick();
            setSelectedRole(r);
          }}
          onSelectMap={(id) => {
            gameAudio.playClick();
            setSelectedMap(id);
          }}
          onSelectDifficulty={(d) => {
            gameAudio.playClick();
            setDifficulty(d);
          }}
          onNavigate={(next) => {
            gameAudio.playClick();
            setScreen(next);
          }}
          onLaunchOffline={() => launchOfflineMatch(selectedRole, selectedMode, false)}
          onStartMatchmaking={handleStartMatchmaking}
          onBack={handleReturnToMenu}
        />
      )}

      {/* 7-10. Matchmaking / Create Room / Join Room / Player Lobby */}
      {(screen === 'matchmaking' ||
        screen === 'create-room' ||
        screen === 'join-room' ||
        screen === 'lobby') && (
        <MultiplayerScreens
          screen={screen}
          selectedMode={selectedMode}
          selectedMap={selectedMap}
          selectedRole={selectedRole}
          room={room}
          selfId={selfId}
          matchmakingStatus={matchmakingStatus}
          errorMsg={mpError}
          busy={mpBusy}
          onSelectMode={(m) => {
            gameAudio.playClick();
            setSelectedMode(m);
          }}
          onSelectMap={(id) => {
            gameAudio.playClick();
            setSelectedMap(id);
          }}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onUpdateLobbyPlayer={(patch) => {
            gameAudio.playClick();
            multiplayerClient.updatePlayer(patch);
          }}
          onUpdateLobbySettings={(patch) => {
            gameAudio.playClick();
            multiplayerClient.updateRoomSettings(patch);
          }}
          onStartRoomMatch={() => {
            gameAudio.playClick();
            multiplayerClient.startRoom();
          }}
          onFallbackOffline={() => {
            multiplayerClient.cancelMatchmaking();
            launchOfflineMatch(selectedRole, selectedMode, false);
          }}
          onNavigate={(s) => {
            gameAudio.playClick();
            setMpError(null);
            setScreen(s);
          }}
          onLeave={handleReturnToMenu}
        />
      )}

      {/* 11-13. Countdown + Police/Thief Gameplay HUD (NO minimap!) */}
      {(screen === 'gameplay' || screen === 'countdown') && (
        <GameplayHUD
          hud={hud}
          settings={immersive ? { ...settings, showControlsHint: false } : settings}
          paused={paused}
          onPauseToggle={handlePauseToggle}
          onOpenSettings={() => {
            gameAudio.playClick();
            setSettingsOverlayOpen(true);
          }}
          onToggleMute={handleToggleMute}
          onRestart={() => launchOfflineMatch(selectedRole, selectedMode, false)}
          onQuitToMenu={handleReturnToMenu}
          onJoystickMove={(x, y) => canvasRef.current?.setJoystickVector(x, y)}
          onTriggerSprint={() => canvasRef.current?.triggerSprint()}
          onTriggerSecondary={() => canvasRef.current?.triggerSecondary()}
          onTriggerAction={() => canvasRef.current?.triggerAction()}
        />
      )}

      {/* 14-15. Victory / Defeat Results Screen */}
      {screen === 'results' && matchResult && (
        <ResultsScreen
          result={matchResult}
          selfId={selfId}
          profile={profile}
          isOnline={canvasMode === 'online'}
          onPlayAgain={() => {
            if (canvasMode === 'online') {
              multiplayerClient.rematchRoom();
            } else {
              launchOfflineMatch(selectedRole, selectedMode, false);
            }
          }}
          onRematch={() => {
            if (canvasMode === 'online') {
              multiplayerClient.rematchRoom();
            } else {
              launchOfflineMatch(selectedRole, selectedMode, false);
            }
          }}
          onMainMenu={handleReturnToMenu}
        />
      )}

      {/* 16. Match Leaderboard */}
      {screen === 'leaderboard' && (
        <LeaderboardScreen entries={leaderboard} onBack={handleReturnToMenu} />
      )}

      {/* 17. Character Customization */}
      {screen === 'customize' && (
        <CustomizeScreen
          profile={profile}
          onEquipOrBuy={handleEquipOrBuyCosmetic}
          onBack={handleReturnToMenu}
        />
      )}

      {/* 18. Settings Screen (accessible from Main Menu OR in-match overlay) */}
      {(screen === 'settings' || settingsOverlayOpen) && (
        <SettingsScreen
          settings={settings}
          playerName={profile.playerName}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onUpdatePlayerName={(name) =>
            setProfile((prev) => ({ ...prev, playerName: name.slice(0, 16) }))
          }
          onBack={() => {
            gameAudio.playClick();
            if (settingsOverlayOpen) {
              setSettingsOverlayOpen(false);
            } else {
              setScreen('main-menu');
            }
          }}
        />
      )}

      {/* 19. How-to-Play Tutorial */}
      {screen === 'tutorial' && <TutorialScreen onBack={handleReturnToMenu} />}

      {/* Side Fullscreen & Minimize/Restore Dock */}
      {screen !== 'splash' && (
        <ViewportControls
          minimized={minimized}
          immersive={immersive}
          inMatch={screen === 'gameplay' || screen === 'countdown'}
          role={screen === 'gameplay' || screen === 'countdown' ? hud.role : selectedRole}
          timeRemaining={hud.timeRemaining}
          onToggleMinimize={() => {
            gameAudio.playClick();
            setMinimized((m) => !m);
          }}
          onImmersiveChange={setImmersive}
        />
      )}
    </main>
  );
}
