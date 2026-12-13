import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { gameAudio } from '../game/audio';
import { getMapById } from '../game/maps';
import { multiplayerClient } from '../game/multiplayer';
import { angleDiff, normalizeAngle } from '../game/raycast';
import { GameCanvasRenderer } from '../game/renderer';
import { generateMatchSeed, POLICE_CAPTURE_RANGE } from '../game/rules';
import {
  createMatchSimulation,
  stepMatchSimulation,
  type MatchSimulation,
  type PlayerSpawnConfig,
} from '../game/simulation';
import type {
  Difficulty,
  GameEvent,
  GameMode,
  MapId,
  MatchResultSummary,
  PlayerEntity,
  PlayerInputState,
  SimState,
  UserSettings,
} from '../game/types';
import type { HudSnapshot } from './GameplayHUD';

export interface GameCanvasHandle {
  setJoystickVector: (x: number, y: number) => void;
  triggerSprint: () => void;
  triggerSecondary: () => void;
  triggerAction: () => void;
  applyOnlineState: (state: SimState) => void;
}

interface GameCanvasViewProps {
  mode: 'showcase' | 'offline' | 'online';
  matchKey: number;
  gameMode: GameMode;
  mapId: MapId;
  difficulty: Difficulty;
  roster: PlayerSpawnConfig[];
  selfId: string;
  initialOnlineState: SimState | null;
  paused: boolean;
  settings: UserSettings;
  skipCountdown?: boolean;
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchEnd: (result: MatchResultSummary, selfId: string) => void;
  onPauseRequest: () => void;
  onMuteToggle: () => void;
}

export const GameCanvasView = React.forwardRef<GameCanvasHandle, GameCanvasViewProps>(
  (
    {
      mode,
      matchKey,
      gameMode,
      mapId,
      difficulty,
      roster,
      selfId,
      initialOnlineState,
      paused,
      settings,
      skipCountdown = false,
      onHudUpdate,
      onMatchEnd,
      onPauseRequest,
      onMuteToggle,
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rendererRef = useRef<GameCanvasRenderer | null>(null);

    // Refs holding live mutable state outside React so the 60fps RAF loop never re-renders React
    const simRef = useRef<MatchSimulation | null>(null);
    const onlineStateRef = useRef<SimState | null>(null);
    const interpPlayersRef = useRef<Map<string, { x: number; y: number; facing: number }>>(new Map());
    const pausedRef = useRef(paused);
    const modeRef = useRef(mode);
    const selfIdRef = useRef(selfId);
    const settingsRef = useRef(settings);
    const mapIdRef = useRef(mapId);
    const matchEndedNotifiedRef = useRef(false);

    // Callbacks in refs
    const onHudUpdateRef = useRef(onHudUpdate);
    const onMatchEndRef = useRef(onMatchEnd);
    const onPauseRequestRef = useRef(onPauseRequest);
    const onMuteToggleRef = useRef(onMuteToggle);

    pausedRef.current = paused;
    modeRef.current = mode;
    selfIdRef.current = selfId;
    settingsRef.current = settings;
    mapIdRef.current = mapId;
    onHudUpdateRef.current = onHudUpdate;
    onMatchEndRef.current = onMatchEnd;
    onPauseRequestRef.current = onPauseRequest;
    onMuteToggleRef.current = onMuteToggle;

    // Unified Input State (Keyboard + Virtual Joystick + Edge-Triggered Abilities)
    const keysHeldRef = useRef<Set<string>>(new Set());
    const joystickRef = useRef({ x: 0, y: 0 });
    const pendingSprintRef = useRef(false);
    const pendingSecondaryRef = useRef(false);
    const pendingActionRef = useRef(false);
    const lastAudioEventKeyRef = useRef<Set<string>>(new Set());

    useImperativeHandle(ref, () => ({
      setJoystickVector(x: number, y: number) {
        joystickRef.current.x = x;
        joystickRef.current.y = y;
      },
      triggerSprint() {
        gameAudio.unlock();
        pendingSprintRef.current = true;
      },
      triggerSecondary() {
        gameAudio.unlock();
        pendingSecondaryRef.current = true;
      },
      triggerAction() {
        gameAudio.unlock();
        pendingActionRef.current = true;
      },
      applyOnlineState(next: SimState) {
        onlineStateRef.current = next;
        if (next.phase === 'ended' && next.result && !matchEndedNotifiedRef.current) {
          matchEndedNotifiedRef.current = true;
          onMatchEndRef.current(next.result, selfIdRef.current);
        }
      },
    }));

    // Initialize / reset simulation whenever matchKey, mode, or map changes
    useEffect(() => {
      matchEndedNotifiedRef.current = false;
      lastAudioEventKeyRef.current.clear();
      interpPlayersRef.current.clear();
      keysHeldRef.current.clear();
      joystickRef.current = { x: 0, y: 0 };
      pendingSprintRef.current = false;
      pendingSecondaryRef.current = false;
      pendingActionRef.current = false;

      if (!rendererRef.current) {
        rendererRef.current = new GameCanvasRenderer();
      }
      rendererRef.current.resetCamera();

      if (mode === 'showcase') {
        // Live animated AI chase behind Main Menu!
        simRef.current = createMatchSimulation({
          mode: 'classic-1v1',
          mapId: 'luxury-mansion',
          difficulty: 'medium',
          skipCountdown: true,
          players: [
            { id: 'demo-cop', name: 'Officer', role: 'police', isAI: true },
            { id: 'demo-thief', name: 'Bandit', role: 'thief', isAI: true },
          ],
          seed: 777,
        });
        onlineStateRef.current = null;
      } else if (mode === 'offline') {
        simRef.current = createMatchSimulation({
          mode: gameMode,
          mapId,
          difficulty,
          players: roster,
          skipCountdown,
          seed: generateMatchSeed(),
        });
        onlineStateRef.current = null;
      } else if (mode === 'online') {
        simRef.current = null;
        onlineStateRef.current = initialOnlineState;
      }
    }, [mode, matchKey, gameMode, mapId, difficulty, roster, initialOnlineState, skipCountdown]);

    // Global Keyboard listeners (WASD/Arrows, Shift, E, Space, Esc/P, M) + blur hygiene
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (modeRef.current === 'showcase') return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        const code = e.code;
        if (
          code === 'ArrowUp' ||
          code === 'ArrowDown' ||
          code === 'ArrowLeft' ||
          code === 'ArrowRight' ||
          code === 'Space'
        ) {
          e.preventDefault();
        }

        gameAudio.unlock();

        if (code === 'Escape' || code === 'KeyP') {
          if (!e.repeat) onPauseRequestRef.current();
          return;
        }
        if (code === 'KeyM') {
          if (!e.repeat) onMuteToggleRef.current();
          return;
        }

        if (!e.repeat) {
          if (code === 'ShiftLeft' || code === 'ShiftRight') {
            pendingSprintRef.current = true;
          } else if (code === 'KeyE') {
            pendingSecondaryRef.current = true;
          } else if (code === 'Space') {
            pendingActionRef.current = true;
          }
        }

        keysHeldRef.current.add(code);
      };

      const handleKeyUp = (e: KeyboardEvent) => {
        keysHeldRef.current.delete(e.code);
      };

      const clearInputs = () => {
        keysHeldRef.current.clear();
        joystickRef.current = { x: 0, y: 0 };
      };

      const handleVisibility = () => {
        if (document.hidden) clearInputs();
      };

      window.addEventListener('keydown', handleKeyDown, { passive: false });
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('blur', clearInputs);
      document.addEventListener('visibilitychange', handleVisibility);

      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', clearInputs);
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }, []);

    // Mounted ONCE: dedicated 60 FPS requestAnimationFrame simulation & render loop!
    useEffect(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      if (!rendererRef.current) {
        rendererRef.current = new GameCanvasRenderer();
      }

      let cssW = container.clientWidth || window.innerWidth;
      let cssH = container.clientHeight || window.innerHeight;

      const syncSize = () => {
        cssW = Math.max(320, container.clientWidth || window.innerWidth);
        cssH = Math.max(200, container.clientHeight || window.innerHeight);
        const q = settingsRef.current.graphicsQuality;
        const maxDpr = q === 'low' ? 1 : q === 'medium' ? 1.25 : 1.5;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      syncSize();
      const ro = new ResizeObserver(() => syncSize());
      ro.observe(container);

      let rafId = 0;
      let lastTime = performance.now();
      let hudThrottle = 0;
      let lastReportedPhase = '';
      let lastHudSig = '';
      let netInputThrottle = 0;
      let lastQuality = settingsRef.current.graphicsQuality;

      const readPlayerInput = (): PlayerInputState => {
        const keys = keysHeldRef.current;
        let mx = joystickRef.current.x;
        let my = joystickRef.current.y;

        if (Math.hypot(mx, my) < 0.05) {
          mx = 0;
          my = 0;
          if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
          if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
          if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
          if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
          const len = Math.hypot(mx, my);
          if (len > 1) {
            mx /= len;
            my /= len;
          }
        }

        const sprintPressed = pendingSprintRef.current;
        const secondaryPressed = pendingSecondaryRef.current;
        const actionPressed = pendingActionRef.current;
        pendingSprintRef.current = false;
        pendingSecondaryRef.current = false;
        pendingActionRef.current = false;

        return {
          moveX: mx,
          moveY: my,
          sprintPressed,
          secondaryPressed,
          actionPressed,
        };
      };

      const processAudioEvents = (events: GameEvent[], selfEntity?: PlayerEntity) => {
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          const key = `${ev.type}-${ev.timestamp.toFixed(3)}-${ev.value ?? 0}`;
          if (lastAudioEventKeyRef.current.has(key)) continue;
          lastAudioEventKeyRef.current.add(key);
          if (lastAudioEventKeyRef.current.size > 100) lastAudioEventKeyRef.current.clear();

          if (ev.type === 'countdown-tick') gameAudio.playCountdownTick(false);
          else if (ev.type === 'match-start') gameAudio.playCountdownTick(true);
          else if (ev.type === 'cash-collected') {
            if (!selfEntity || selfEntity.role === 'thief' || Math.hypot(ev.x - selfEntity.x, ev.y - selfEntity.y) < 320) {
              gameAudio.playCashCollect(ev.value ?? 100);
            }
          } else if (ev.type === 'sprint') {
            if (!selfEntity || ev.actorId === selfEntity.id) gameAudio.playSprint();
          } else if (ev.type === 'scan') {
            if (!selfEntity || ev.actorId === selfEntity.id) gameAudio.playScan();
          } else if (ev.type === 'decoy') {
            gameAudio.playDecoy();
          } else if (ev.type === 'capture') {
            gameAudio.playCapture();
          }
        }
      };

      const loop = (now: number) => {
        rafId = requestAnimationFrame(loop);

        const rawDt = (now - lastTime) / 1000;
        lastTime = now;
        const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

        if (lastQuality !== settingsRef.current.graphicsQuality) {
          lastQuality = settingsRef.current.graphicsQuality;
          syncSize();
        }

        const currentMode = modeRef.current;
        const renderer = rendererRef.current!;

        // 1. SHOWCASE MODE (Live animated mansion chase behind Main Menu)
        if (currentMode === 'showcase') {
          const sim = simRef.current;
          if (sim) {
            stepMatchSimulation(sim, dt, new Map());
            // Auto-loop showcase seamlessly if thief gets caught or timer ends
            if (sim.state.phase === 'ended') {
              simRef.current = createMatchSimulation({
                mode: 'classic-1v1',
                mapId: 'luxury-mansion',
                difficulty: 'medium',
                skipCountdown: true,
                players: [
                  { id: 'demo-cop', name: 'Officer', role: 'police', isAI: true },
                  { id: 'demo-thief', name: 'Bandit', role: 'thief', isAI: true },
                ],
                seed: generateMatchSeed(),
              });
            } else {
              renderer.render(
                ctx,
                cssW,
                cssH,
                sim.map,
                sim.state,
                'demo-thief',
                dt,
                settingsRef.current.graphicsQuality,
                true,
              );
            }
          }
          return;
        }

        // 2. OFFLINE PRACTICE MODE (Full 60 FPS local simulation)
        let activeState: SimState | null = null;
        let activeMap = getMapById(mapIdRef.current);

        if (currentMode === 'offline') {
          const sim = simRef.current;
          if (!sim) return;
          activeMap = sim.map;

          if (!pausedRef.current && sim.state.phase !== 'ended') {
            const input = readPlayerInput();
            const mapInputs = new Map<string, PlayerInputState>([[selfIdRef.current, input]]);
            const newEvents = stepMatchSimulation(sim, dt, mapInputs);
            const selfP = sim.state.players.find((p) => p.id === selfIdRef.current);
            processAudioEvents(newEvents, selfP);

            if (sim.state.result && !matchEndedNotifiedRef.current) {
              matchEndedNotifiedRef.current = true;
              onMatchEndRef.current(sim.state.result, selfIdRef.current);
            }
          }
          activeState = sim.state;
        } else if (currentMode === 'online') {
          // 3. ONLINE MULTIPLAYER MODE (Authoritative 30Hz snapshots interpolated smoothly at 60 FPS!)
          const serverState = onlineStateRef.current;
          if (!serverState) return;
          activeMap = getMapById(serverState.mapId);

          // Stream player input to server (~30Hz or immediately on ability press)
          const input = readPlayerInput();
          netInputThrottle += dt;
          if (
            netInputThrottle >= 0.032 ||
            input.sprintPressed ||
            input.secondaryPressed ||
            input.actionPressed
          ) {
            netInputThrottle = 0;
            multiplayerClient.sendInput(input);
          }

          // Smooth exponential interpolation of entity positions & angles for locked 60fps motion!
          const smooth = 1 - Math.exp(-18 * dt);
          const interpolatedPlayers: PlayerEntity[] = serverState.players.map((p) => {
            const prev = interpPlayersRef.current.get(p.id);
            if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 140) {
              const snap = { x: p.x, y: p.y, facing: p.facing };
              interpPlayersRef.current.set(p.id, snap);
              return p;
            }
            prev.x += (p.x - prev.x) * smooth;
            prev.y += (p.y - prev.y) * smooth;
            prev.facing = normalizeAngle(prev.facing + angleDiff(p.facing, prev.facing) * smooth);
            return { ...p, x: prev.x, y: prev.y, facing: prev.facing };
          });

          const selfP = interpolatedPlayers.find((p) => p.id === selfIdRef.current);
          processAudioEvents(serverState.events, selfP);

          activeState = {
            ...serverState,
            players: interpolatedPlayers,
          };
        }

        if (!activeState) return;

        // Ambient footsteps & Thief proximity heartbeat
        if (!pausedRef.current && activeState.phase === 'playing') {
          const selfP = activeState.players.find((p) => p.id === selfIdRef.current);
          if (selfP && !selfP.captured) {
            const speedNow = Math.hypot(selfP.vx, selfP.vy);
            if (speedNow > 45 && !(selfP.role === 'thief' && selfP.abilities.sneaking)) {
              gameAudio.playFootstep(selfP.role, 0.85);
            }
            if (selfP.role === 'thief') {
              let minCopDist = Infinity;
              for (const p of activeState.players) {
                if (p.role === 'police') {
                  minCopDist = Math.min(minCopDist, Math.hypot(p.x - selfP.x, p.y - selfP.y));
                }
              }
              if (minCopDist < activeMap.tileSize * 4.5) {
                const intensity = 1 - minCopDist / (activeMap.tileSize * 4.5);
                gameAudio.playHeartbeat(intensity);
              }
            }
          }
        }

        // Render silky 60fps frame!
        renderer.render(
          ctx,
          cssW,
          cssH,
          activeMap,
          activeState,
          selfIdRef.current,
          dt,
          settingsRef.current.graphicsQuality,
          false,
        );

        // Throttled HUD state sync (~8Hz or on discrete phase transition) so React never bottlenecks 60fps canvas!
        hudThrottle += dt;
        const phaseChanged = activeState.phase !== lastReportedPhase;
        if (hudThrottle >= 0.12 || phaseChanged) {
          hudThrottle = 0;
          lastReportedPhase = activeState.phase;
          const selfP = activeState.players.find((p) => p.id === selfIdRef.current);
          const role = selfP?.role ?? 'thief';
          const elapsed = activeState.elapsed;

          let captureReadyInRange = false;
          if (selfP && role === 'police') {
            for (const other of activeState.players) {
              if (other.role === 'thief' && !other.captured) {
                if (Math.hypot(other.x - selfP.x, other.y - selfP.y) <= POLICE_CAPTURE_RANGE + 6) {
                  captureReadyInRange = true;
                  break;
                }
              }
            }
          }

          const totalBundles = activeState.cashItems.length;
          const remainingBundles = activeState.cashItems.filter((c) => !c.collected).length;
          const totalPlayers = activeState.players.length;
          const activePlayers = activeState.players.filter((p) => !p.captured).length;

          const nextHud: HudSnapshot = {
            phase: activeState.phase,
            countdownInt: Math.ceil(activeState.countdownRemaining),
            timeRemaining: activeState.timeRemaining,
            elapsed,
            role,
            cashCollected: selfP?.cashCollected ?? 0,
            bundlesCollected: selfP?.bundlesCollected ?? 0,
            totalBundles,
            remainingBundles,
            activePlayers,
            totalPlayers,
            capturesCount: selfP?.capturesCount ?? 0,
            sprintCooldownLeft: Math.max(0, (selfP?.abilities.sprintCooldownUntil ?? 0) - elapsed),
            sprintActive: (selfP?.abilities.sprintActiveUntil ?? -1) > elapsed,
            secondaryCooldownLeft:
              role === 'police'
                ? Math.max(0, (selfP?.abilities.scanCooldownUntil ?? 0) - elapsed)
                : 0,
            secondaryActive:
              role === 'police'
                ? (selfP?.abilities.scanActiveUntil ?? -1) > elapsed
                : Boolean(selfP?.abilities.sneaking),
            actionCooldownLeft:
              role === 'police'
                ? Math.max(0, (selfP?.abilities.captureCooldownUntil ?? 0) - elapsed)
                : Math.max(0, (selfP?.abilities.decoyCooldownUntil ?? 0) - elapsed),
            captureReadyInRange,
            isOnline: activeState.isOnline,
          };

          const sig = `${nextHud.phase}|${nextHud.countdownInt}|${Math.ceil(nextHud.timeRemaining)}|${nextHud.cashCollected}|${nextHud.remainingBundles}|${nextHud.activePlayers}|${nextHud.sprintActive}|${nextHud.secondaryActive}|${nextHud.captureReadyInRange}|${nextHud.sprintCooldownLeft.toFixed(1)}|${nextHud.secondaryCooldownLeft.toFixed(1)}|${nextHud.actionCooldownLeft.toFixed(1)}`;
          if (sig !== lastHudSig || phaseChanged) {
            lastHudSig = sig;
            onHudUpdateRef.current(nextHud);
          }
        }
      };

      rafId = requestAnimationFrame(loop);

      return () => {
        cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }, []);

    return (
      <div
        ref={containerRef}
        className="fixed inset-0 w-full h-full overflow-hidden bg-[#0b1020] touch-none select-none"
      >
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          className="block w-full h-full"
        />
      </div>
    );
  },
);
