import { computeAIInput, createAIMemory, type AIControllerMemory } from './ai.ts';
import { hasLineOfSight, moveWithCollisions } from './collision.ts';
import { getMapById } from './maps.ts';
import {
  angleDiff,
  FLASHLIGHT_BASE_TILES,
  FLASHLIGHT_FOV_RAD,
  FLASHLIGHT_SCAN_TILES,
  isTargetVisibleToPolice,
  normalizeAngle,
} from './raycast.ts';
import {
  CASH_PICKUP_RADIUS,
  COLLECTION_CLUE_LIFETIME,
  COUNTDOWN_DURATION_SEC,
  DEFAULT_CUSTOMIZATION,
  evaluateMatchEnd,
  FOOTPRINT_LIFETIME,
  generateMatchSeed,
  MATCH_DURATION_SEC,
  PLAYER_RADIUS,
  POLICE_BASE_SPEED,
  POLICE_CAPTURE_COOLDOWN,
  POLICE_CAPTURE_RANGE,
  POLICE_SCAN_COOLDOWN,
  POLICE_SCAN_DURATION,
  POLICE_SPRINT_COOLDOWN,
  POLICE_SPRINT_DURATION,
  spawnCashForMatch,
  SPRINT_MULTIPLIER,
  THIEF_BASE_SPEED,
  THIEF_DECOY_COOLDOWN,
  THIEF_DECOY_DURATION,
  THIEF_SNEAK_SPEED,
  THIEF_SPRINT_COOLDOWN,
  THIEF_SPRINT_DURATION,
} from './rules.ts';
import type {
  Difficulty,
  GameEvent,
  GameMode,
  MapDefinition,
  MapId,
  PlayerCustomization,
  PlayerEntity,
  PlayerInputState,
  Role,
  SimState,
} from './types.ts';

export interface PlayerSpawnConfig {
  id: string;
  name: string;
  role: Role;
  isAI: boolean;
  customization?: PlayerCustomization;
}

export interface MatchSimulation {
  state: SimState;
  map: MapDefinition;
  aiMemories: Map<string, AIControllerMemory>;
  footprintAccum: Map<string, number>;
  trailTimer: number;
  lastCountdownInt: number;
  eventSeq: number;
}

const EMPTY_INPUT: PlayerInputState = {
  moveX: 0,
  moveY: 0,
  sprintPressed: false,
  secondaryPressed: false,
  actionPressed: false,
};

export function createMatchSimulation(opts: {
  matchId?: string;
  mode: GameMode;
  mapId: MapId;
  difficulty: Difficulty;
  players: PlayerSpawnConfig[];
  seed?: number;
  isOnline?: boolean;
  skipCountdown?: boolean;
}): MatchSimulation {
  const map = getMapById(opts.mapId);
  const ts = map.tileSize;
  const seed = opts.seed ?? generateMatchSeed();
  const cashItems = spawnCashForMatch(map, opts.mode, seed);

  let policeIdx = 0;
  let thiefIdx = 0;
  const aiMemories = new Map<string, AIControllerMemory>();
  const footprintAccum = new Map<string, number>();

  const entities: PlayerEntity[] = opts.players.map((cfg, idx) => {
    const spawnPool = cfg.role === 'police' ? map.policeSpawns : map.thiefSpawns;
    const spawnIdx = cfg.role === 'police' ? policeIdx++ : thiefIdx++;
    const spawnTile = spawnPool[spawnIdx % spawnPool.length];
    const startX = spawnTile.x * ts;
    const startY = spawnTile.y * ts;
    // Face toward center corridor so player never spawns facing a wall
    const mapCenterX = (map.cols * ts) / 2;
    const mapCenterY = (map.rows * ts) / 2;
    const initialFacing =
      cfg.role === 'police'
        ? -Math.PI / 2 // Facing up toward central hallway
        : Math.atan2(mapCenterY - startY, mapCenterX - startX);

    if (cfg.isAI) {
      aiMemories.set(cfg.id, createAIMemory(idx * 3));
    }
    footprintAccum.set(cfg.id, 0);

    return {
      id: cfg.id,
      name: cfg.name,
      role: cfg.role,
      isAI: cfg.isAI,
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      facing: initialFacing,
      speed: cfg.role === 'police' ? POLICE_BASE_SPEED : THIEF_BASE_SPEED,
      radius: PLAYER_RADIUS,
      captured: false,
      cashCollected: 0,
      bundlesCollected: 0,
      lastScoreTime: 0,
      capturesCount: 0,
      animState: 'idle',
      walkCycle: 0,
      squashX: 1,
      squashY: 1,
      alertTimer: 0,
      abilities: {
        sprintActiveUntil: -1,
        sprintCooldownUntil: 0,
        scanActiveUntil: -1,
        scanCooldownUntil: 0,
        captureCooldownUntil: 0,
        sneaking: false,
        decoyCooldownUntil: 0,
      },
      customization: cfg.customization ?? { ...DEFAULT_CUSTOMIZATION },
      recentTrail: [],
    };
  });

  const skipCountdown = opts.skipCountdown ?? false;

  const state: SimState = {
    matchId: opts.matchId ?? `match-${seed}`,
    mode: opts.mode,
    mapId: opts.mapId,
    difficulty: opts.difficulty,
    phase: skipCountdown ? 'playing' : 'countdown',
    countdownRemaining: skipCountdown ? 0 : COUNTDOWN_DURATION_SEC,
    matchDuration: MATCH_DURATION_SEC,
    timeRemaining: MATCH_DURATION_SEC,
    elapsed: 0,
    players: entities,
    cashItems,
    footprints: [],
    collectionClues: [],
    decoys: [],
    events: [],
    result: null,
    hitstopTimer: 0,
    isOnline: opts.isOnline ?? false,
  };

  return {
    state,
    map,
    aiMemories,
    footprintAccum,
    trailTimer: 0,
    lastCountdownInt: COUNTDOWN_DURATION_SEC,
    eventSeq: 0,
  };
}

function pushEvent(sim: MatchSimulation, ev: Omit<GameEvent, 'timestamp'>) {
  sim.state.events.push({
    ...ev,
    timestamp: sim.state.elapsed,
  });
  // Keep recent events ring bounded
  if (sim.state.events.length > 48) {
    sim.state.events.shift();
  }
}

/**
 * Advances the authoritative simulation by `rawDt` seconds.
 * Clamps `dt <= 0.05` so frame spikes never cause wall tunneling.
 */
export function stepMatchSimulation(
  sim: MatchSimulation,
  rawDt: number,
  humanInputs: Map<string, PlayerInputState>,
): GameEvent[] {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const st = sim.state;
  const startEventCount = st.events.length;

  if (st.phase === 'ended') {
    return [];
  }

  // Handle brief hitstop freeze (e.g. on capture) while allowing visual particles/shake to tick
  if (st.hitstopTimer > 0) {
    st.hitstopTimer = Math.max(0, st.hitstopTimer - dt);
    return [];
  }

  // 1. Countdown phase (3..2..1..GO)
  if (st.phase === 'countdown') {
    st.countdownRemaining = Math.max(0, st.countdownRemaining - dt);
    const currentCeil = Math.ceil(st.countdownRemaining);
    if (currentCeil < sim.lastCountdownInt && currentCeil > 0) {
      sim.lastCountdownInt = currentCeil;
      pushEvent(sim, {
        type: 'countdown-tick',
        x: 0,
        y: 0,
        value: currentCeil,
      });
    }
    if (st.countdownRemaining <= 0) {
      st.phase = 'playing';
      pushEvent(sim, { type: 'match-start', x: 0, y: 0 });
    }
    return st.events.slice(startEventCount);
  }

  // 2. Playing phase timer
  st.elapsed += dt;
  st.timeRemaining = Math.max(0, st.matchDuration - st.elapsed);
  sim.trailTimer += dt;
  const recordTrail = sim.trailTimer >= 0.16;
  if (recordTrail) sim.trailTimer = 0;

  // Expire temporary clues & decoys
  st.footprints = st.footprints.filter((fp) => fp.expiresAt > st.elapsed);
  st.collectionClues = st.collectionClues.filter((c) => c.expiresAt > st.elapsed);
  st.decoys = st.decoys.filter((d) => d.expiresAt > st.elapsed);

  // 3. Process every player (human input or AI)
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i];

    // Recover squash & stretch smoothly
    const damp = 1 - Math.exp(-14 * dt);
    p.squashX += (1 - p.squashX) * damp;
    p.squashY += (1 - p.squashY) * damp;
    if (p.alertTimer > 0) p.alertTimer = Math.max(0, p.alertTimer - dt);

    if (p.captured) {
      p.vx = 0;
      p.vy = 0;
      p.animState = 'caught';
      continue;
    }

    let input: PlayerInputState;
    if (p.isAI) {
      let mem = sim.aiMemories.get(p.id);
      if (!mem) {
        mem = createAIMemory(i * 3);
        sim.aiMemories.set(p.id, mem);
      }
      input = computeAIInput(st, sim.map, p, mem, dt, st.difficulty);
    } else {
      input = humanInputs.get(p.id) ?? EMPTY_INPUT;
    }

    // Clamp & normalize input vector (anti-cheat speed guard!)
    let mx = Number.isFinite(input.moveX) ? input.moveX : 0;
    let my = Number.isFinite(input.moveY) ? input.moveY : 0;
    const mag = Math.hypot(mx, my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }

    // Handle Abilities
    if (p.role === 'police') {
      // Sprint (2.5s active, 8s cooldown)
      if (input.sprintPressed && st.elapsed >= p.abilities.sprintCooldownUntil) {
        p.abilities.sprintActiveUntil = st.elapsed + POLICE_SPRINT_DURATION;
        p.abilities.sprintCooldownUntil = st.elapsed + POLICE_SPRINT_COOLDOWN;
        p.squashX = 1.2;
        p.squashY = 0.85;
        pushEvent(sim, { type: 'sprint', x: p.x, y: p.y, actorId: p.id });
      }
      // Scan (3s extended flashlight, 20s cooldown)
      if (input.secondaryPressed && st.elapsed >= p.abilities.scanCooldownUntil) {
        p.abilities.scanActiveUntil = st.elapsed + POLICE_SCAN_DURATION;
        p.abilities.scanCooldownUntil = st.elapsed + POLICE_SCAN_COOLDOWN;
        pushEvent(sim, { type: 'scan', x: p.x, y: p.y, actorId: p.id });
      }
      // Capture (close range + clear LOS)
      if (input.actionPressed && st.elapsed >= p.abilities.captureCooldownUntil) {
        p.abilities.captureCooldownUntil = st.elapsed + POLICE_CAPTURE_COOLDOWN;
        attemptCapture(sim, p);
      }
    } else {
      // Thief Sprint (2.2s active, 9s cooldown)
      if (input.sprintPressed && st.elapsed >= p.abilities.sprintCooldownUntil) {
        p.abilities.sprintActiveUntil = st.elapsed + THIEF_SPRINT_DURATION;
        p.abilities.sprintCooldownUntil = st.elapsed + THIEF_SPRINT_COOLDOWN;
        p.abilities.sneaking = false;
        p.squashX = 1.22;
        p.squashY = 0.84;
        pushEvent(sim, { type: 'sprint', x: p.x, y: p.y, actorId: p.id });
      }
      // Thief Sneak toggle (silent movement, no footprints)
      if (input.secondaryPressed) {
        p.abilities.sneaking = !p.abilities.sneaking;
      }
      // Thief Decoy (fake acoustic ping that draws police)
      if (input.actionPressed && st.elapsed >= p.abilities.decoyCooldownUntil) {
        p.abilities.decoyCooldownUntil = st.elapsed + THIEF_DECOY_COOLDOWN;
        // Place decoy slightly ahead of thief (or at thief position if blocked)
        const decX = p.x + Math.cos(p.facing) * 42;
        const decY = p.y + Math.sin(p.facing) * 42;
        const safePos = moveWithCollisions(sim.map, p.x, p.y, decX - p.x, decY - p.y, 10);
        st.decoys.push({
          id: `decoy-${++sim.eventSeq}`,
          x: safePos.x,
          y: safePos.y,
          ownerId: p.id,
          createdAt: st.elapsed,
          expiresAt: st.elapsed + THIEF_DECOY_DURATION,
        });
        pushEvent(sim, {
          type: 'decoy',
          x: safePos.x,
          y: safePos.y,
          actorId: p.id,
          label: 'DECOY!',
        });
      }
    }

    // Compute current effective movement speed
    const isSprinting = p.abilities.sprintActiveUntil > st.elapsed;
    let speed =
      p.role === 'police'
        ? POLICE_BASE_SPEED
        : p.abilities.sneaking && !isSprinting
          ? THIEF_SNEAK_SPEED
          : THIEF_BASE_SPEED;
    if (isSprinting) {
      speed *= SPRINT_MULTIPLIER;
    }
    p.speed = speed;

    const dx = mx * speed * dt;
    const dy = my * speed * dt;
    const prevX = p.x;
    const prevY = p.y;

    const nextPos = moveWithCollisions(sim.map, p.x, p.y, dx, dy, p.radius);
    p.x = nextPos.x;
    p.y = nextPos.y;
    p.vx = dt > 0 ? (p.x - prevX) / dt : 0;
    p.vy = dt > 0 ? (p.y - prevY) / dt : 0;

    const moved = Math.hypot(p.x - prevX, p.y - prevY);

    // Smooth directional facing & distance-synced walk cycle
    if (mag > 0.08) {
      const targetAngle = Math.atan2(my, mx);
      const diff = angleDiff(targetAngle, p.facing);
      const turnRate = p.role === 'police' ? 14 : 18;
      p.facing = normalizeAngle(p.facing + diff * Math.min(1, turnRate * dt));
    }

    if (moved > 0.35) {
      p.walkCycle += moved * 0.09;
      if (isSprinting) p.animState = 'sprint';
      else if (p.role === 'thief' && p.abilities.sneaking) p.animState = 'sneak';
      else if (moved / Math.max(dt, 0.001) > 130) p.animState = 'run';
      else p.animState = 'walk';
    } else {
      p.animState = p.role === 'thief' && p.abilities.sneaking ? 'sneak' : 'idle';
    }

    // Record short movement trail for human police direction arrow
    if (recordTrail && p.role === 'police') {
      if (!p.recentTrail) p.recentTrail = [];
      p.recentTrail.push({ x: p.x, y: p.y });
      if (p.recentTrail.length > 8) p.recentTrail.shift();
    }

    // Leave temporary thief footprints when NOT sneaking
    if (p.role === 'thief' && !p.abilities.sneaking && moved > 0.2) {
      const accum = (sim.footprintAccum.get(p.id) ?? 0) + moved;
      if (accum >= 32) {
        sim.footprintAccum.set(p.id, accum - 32);
        const side = st.footprints.length % 2 === 0 ? 'left' : 'right';
        const perpOffset = side === 'left' ? -5 : 5;
        const px = p.x - Math.sin(p.facing) * perpOffset;
        const py = p.y + Math.cos(p.facing) * perpOffset;
        st.footprints.push({
          id: `fp-${++sim.eventSeq}`,
          x: px,
          y: py,
          angle: p.facing,
          createdAt: st.elapsed,
          expiresAt: st.elapsed + FOOTPRINT_LIFETIME,
          ownerId: p.id,
          side,
        });
        if (st.footprints.length > 90) {
          st.footprints.shift();
        }
      } else {
        sim.footprintAccum.set(p.id, accum);
      }
    }

    // Automatic Cash Collection for Thief (never respawns!)
    if (p.role === 'thief') {
      for (let c = 0; c < st.cashItems.length; c++) {
        const item = st.cashItems[c];
        if (item.collected) continue;
        const dist = Math.hypot(item.x - p.x, item.y - p.y);
        if (dist <= CASH_PICKUP_RADIUS) {
          item.collected = true;
          item.collectedAt = st.elapsed;
          item.collectedBy = p.id;
          p.cashCollected += item.value;
          p.bundlesCollected += 1;
          p.lastScoreTime = st.elapsed;
          p.squashX = 1.24;
          p.squashY = 0.8;

          // Temporary clue left behind for police investigation
          st.collectionClues.push({
            id: `clue-${++sim.eventSeq}`,
            x: item.x,
            y: item.y,
            value: item.value,
            kind: item.kind,
            createdAt: st.elapsed,
            expiresAt: st.elapsed + COLLECTION_CLUE_LIFETIME,
          });

          pushEvent(sim, {
            type: 'cash-collected',
            x: item.x,
            y: item.y,
            actorId: p.id,
            value: item.value,
            label: `+$${item.value.toLocaleString()}`,
          });
        }
      }
    }

    // Police contact-assist auto-capture if literally touching thief with LOS?
    // Keep explicit Capture action primary, PLUS direct physical tackle (< 26px) so chases feel decisive!
    if (p.role === 'police') {
      for (const other of st.players) {
        if (other.role !== 'thief' || other.captured) continue;
        const d = Math.hypot(other.x - p.x, other.y - p.y);
        if (d <= p.radius + other.radius - 2 && hasLineOfSight(sim.map, p.x, p.y, other.x, other.y, false)) {
          performCapture(sim, p, other);
        }
      }
    }
  }

  // 4. Evaluate Match End Conditions
  const summary = evaluateMatchEnd(
    st.mode,
    st.mapId,
    st.players,
    st.cashItems,
    st.elapsed,
    st.matchDuration,
  );
  if (summary) {
    st.phase = 'ended';
    st.result = summary;
    for (const p of st.players) {
      p.animState = p.role === summary.winnerRole && !p.captured ? 'victory' : 'defeat';
    }
    pushEvent(sim, {
      type: 'match-end',
      x: 0,
      y: 0,
      label: summary.winnerName,
    });
  }

  return st.events.slice(startEventCount);
}

function attemptCapture(sim: MatchSimulation, officer: PlayerEntity): boolean {
  const st = sim.state;
  officer.squashX = 1.25;
  officer.squashY = 0.82;
  officer.animState = 'capture';

  let bestTarget: PlayerEntity | null = null;
  let bestDist = Infinity;

  for (const p of st.players) {
    if (p.role !== 'thief' || p.captured) continue;
    const dist = Math.hypot(p.x - officer.x, p.y - officer.y);
    if (
      dist <= POLICE_CAPTURE_RANGE &&
      dist < bestDist &&
      hasLineOfSight(sim.map, officer.x, officer.y, p.x, p.y, false)
    ) {
      bestDist = dist;
      bestTarget = p;
    }
  }

  if (bestTarget) {
    performCapture(sim, officer, bestTarget);
    return true;
  }
  return false;
}

function performCapture(
  sim: MatchSimulation,
  officer: PlayerEntity,
  thief: PlayerEntity,
) {
  if (thief.captured) return;
  const st = sim.state;
  thief.captured = true;
  thief.capturedAt = st.elapsed;
  thief.capturedBy = officer.id;
  thief.animState = 'caught';
  officer.capturesCount += 1;
  officer.squashX = 1.3;
  officer.squashY = 0.78;
  st.hitstopTimer = 0.065; // crisp 65ms impact hitstop!

  pushEvent(sim, {
    type: 'capture',
    x: thief.x,
    y: thief.y,
    actorId: officer.id,
    label: `CAPTURED ${thief.name}!`,
  });
}

/**
 * Authoritative server-side visibility filter!
 * Guarantees that for any Police viewer, hidden Thieves (and unlit footprints/clues/cash)
 * are NEVER transmitted over the network outside the Police flashlight cone!
 */
export function filterStateForViewer(
  state: SimState,
  map: MapDefinition,
  viewerId: string,
): SimState {
  const viewer = state.players.find((p) => p.id === viewerId);
  if (!viewer || viewer.role === 'thief' || state.phase === 'ended') {
    // Thief sees the entire map, all police (without AI future path if human police!), and all cash
    const players = state.players.map((p) => {
      if (p.role === 'police' && !p.isAI) {
        return { ...p, aiPathPreview: undefined };
      }
      return p;
    });
    return { ...state, players };
  }

  // Viewer is Police: collect all police flashlight cones (team police share spotlight info)
  const policeOfficers = state.players.filter((p) => p.role === 'police');
  const isPointLit = (tx: number, ty: number, radius = 12): boolean => {
    for (const cop of policeOfficers) {
      const range =
        (cop.abilities.scanActiveUntil > state.elapsed
          ? FLASHLIGHT_SCAN_TILES
          : FLASHLIGHT_BASE_TILES) * map.tileSize;
      if (
        isTargetVisibleToPolice(
          map,
          cop.x,
          cop.y,
          cop.facing,
          range,
          tx,
          ty,
          radius,
          FLASHLIGHT_FOV_RAD,
        )
      ) {
        return true;
      }
    }
    return false;
  };

  // Omit hidden thieves completely from the transmitted player list!
  const filteredPlayers = state.players.filter((p) => {
    if (p.role === 'police' || p.captured) return true;
    return isPointLit(p.x, p.y, p.radius);
  });

  const filteredCash = state.cashItems.filter((c) => {
    if (c.collected) return true; // Keep collected state for remaining-cash counter
    return isPointLit(c.x, c.y, 16);
  });

  const filteredFootprints = state.footprints.filter((fp) => isPointLit(fp.x, fp.y, 10));
  const filteredClues = state.collectionClues.filter((c) => isPointLit(c.x, c.y, 16));

  // Decoys are heard within 11 tiles regardless of line of sight
  const filteredDecoys = state.decoys.filter((d) =>
    policeOfficers.some((cop) => Math.hypot(d.x - cop.x, d.y - cop.y) <= map.tileSize * 11),
  );

  return {
    ...state,
    players: filteredPlayers,
    cashItems: filteredCash,
    footprints: filteredFootprints,
    collectionClues: filteredClues,
    decoys: filteredDecoys,
  };
}
