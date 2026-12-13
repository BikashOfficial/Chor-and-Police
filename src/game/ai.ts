import { hasLineOfSight } from './collision.ts';
import { countTileExits, findPath } from './pathfinding.ts';
import {
  FLASHLIGHT_BASE_TILES,
  FLASHLIGHT_FOV_RAD,
  FLASHLIGHT_SCAN_TILES,
  isTargetVisibleToPolice,
} from './raycast.ts';
import { getDifficultyConfig, POLICE_CAPTURE_RANGE } from './rules.ts';
import type {
  Difficulty,
  MapDefinition,
  PlayerEntity,
  PlayerInputState,
  SimState,
  Vec2,
} from './types.ts';

export interface AIControllerMemory {
  state: 'patrol' | 'investigate' | 'chase' | 'search' | 'collect' | 'evade';
  path: Vec2[];
  pathTimer: number;
  targetPos: Vec2 | null;
  lastKnownTarget: Vec2 | null;
  lastKnownTime: number;
  waypointIndex: number;
  stuckTimer: number;
  lastX: number;
  lastY: number;
}

export function createAIMemory(seedOffset = 0): AIControllerMemory {
  return {
    state: 'patrol',
    path: [],
    pathTimer: 0,
    targetPos: null,
    lastKnownTarget: null,
    lastKnownTime: -999,
    waypointIndex: seedOffset,
    stuckTimer: 0,
    lastX: 0,
    lastY: 0,
  };
}

function followPath(
  player: PlayerEntity,
  path: Vec2[],
  speedScale: number,
): { moveX: number; moveY: number } {
  while (path.length > 1) {
    const d = Math.hypot(path[0].x - player.x, path[0].y - player.y);
    if (d < 22) {
      path.shift();
    } else {
      break;
    }
  }
  if (path.length === 0) return { moveX: 0, moveY: 0 };
  const wp = path[0];
  const dx = wp.x - player.x;
  const dy = wp.y - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return { moveX: 0, moveY: 0 };
  return {
    moveX: (dx / dist) * speedScale,
    moveY: (dy / dist) * speedScale,
  };
}

/**
 * Computes AI input for either an AI Police Officer or an AI Thief.
 * Strictly obeys the exact same visibility, collision, and ability cooldown rules as human players!
 */
export function computeAIInput(
  sim: SimState,
  map: MapDefinition,
  actor: PlayerEntity,
  mem: AIControllerMemory,
  dt: number,
  difficulty: Difficulty,
): PlayerInputState {
  const input: PlayerInputState = {
    moveX: 0,
    moveY: 0,
    sprintPressed: false,
    secondaryPressed: false,
    actionPressed: false,
  };

  if (actor.captured || sim.phase !== 'playing') {
    return input;
  }

  const cfg = getDifficultyConfig(difficulty);
  mem.pathTimer -= dt;

  // Stuck detection: if AI barely moved for 0.6s, force re-route to a fresh waypoint
  const movedDist = Math.hypot(actor.x - mem.lastX, actor.y - mem.lastY);
  if (movedDist < 2.2) {
    mem.stuckTimer += dt;
  } else {
    mem.stuckTimer = 0;
  }
  mem.lastX = actor.x;
  mem.lastY = actor.y;

  if (mem.stuckTimer > 0.65) {
    mem.stuckTimer = 0;
    mem.path = [];
    mem.targetPos = null;
    mem.pathTimer = 0;
    mem.waypointIndex = (mem.waypointIndex + 1) % Math.max(1, map.patrolWaypoints.length);
  }

  if (actor.role === 'police') {
    return computePoliceAI(sim, map, actor, mem, cfg, input);
  } else {
    return computeThiefAI(sim, map, actor, mem, cfg, input);
  }
}

function computePoliceAI(
  sim: SimState,
  map: MapDefinition,
  officer: PlayerEntity,
  mem: AIControllerMemory,
  cfg: ReturnType<typeof getDifficultyConfig>,
  input: PlayerInputState,
): PlayerInputState {
  const now = sim.elapsed;
  const isScanning = officer.abilities.scanActiveUntil > now;
  const flashRange = (isScanning ? FLASHLIGHT_SCAN_TILES : FLASHLIGHT_BASE_TILES) * map.tileSize;

  // 1. Check for ANY thief genuinely visible inside this officer's flashlight (fair visibility!)
  let spottedThief: PlayerEntity | null = null;
  let closestDist = Infinity;

  for (const p of sim.players) {
    if (p.role !== 'thief' || p.captured) continue;
    if (
      isTargetVisibleToPolice(
        map,
        officer.x,
        officer.y,
        officer.facing,
        flashRange,
        p.x,
        p.y,
        p.radius,
        FLASHLIGHT_FOV_RAD,
      )
    ) {
      const d = Math.hypot(p.x - officer.x, p.y - officer.y);
      if (d < closestDist) {
        closestDist = d;
        spottedThief = p;
      }
    }
  }

  if (spottedThief) {
    mem.state = 'chase';
    mem.lastKnownTarget = { x: spottedThief.x, y: spottedThief.y };
    mem.lastKnownTime = now;

    // Attempt capture if in range + clear LOS
    if (
      closestDist <= POLICE_CAPTURE_RANGE &&
      hasLineOfSight(map, officer.x, officer.y, spottedThief.x, spottedThief.y, false)
    ) {
      input.actionPressed = true;
    }

    // Use Sprint to close distance
    if (
      closestDist > 60 &&
      closestDist < flashRange * 1.05 &&
      now >= officer.abilities.sprintCooldownUntil &&
      Math.random() < cfg.abilityChance
    ) {
      input.sprintPressed = true;
    }

    if (mem.pathTimer <= 0 || mem.path.length === 0) {
      // Try slight lead-intercept point if hard difficulty
      const leadX =
        cfg.abilityChance > 0.7 ? spottedThief.x + spottedThief.vx * 0.25 : spottedThief.x;
      const leadY =
        cfg.abilityChance > 0.7 ? spottedThief.y + spottedThief.vy * 0.25 : spottedThief.y;
      mem.path = findPath(map, officer.x, officer.y, leadX, leadY);
      mem.pathTimer = cfg.reactionInterval;
    }
  } else {
    // 2. Check for nearby Decoy acoustic pings (within hearing radius 9 tiles)
    let loudestDecoy: Vec2 | null = null;
    let bestDecoyScore = -1;
    for (const d of sim.decoys) {
      const dist = Math.hypot(d.x - officer.x, d.y - officer.y);
      if (dist < map.tileSize * 10 && d.createdAt > bestDecoyScore) {
        bestDecoyScore = d.createdAt;
        loudestDecoy = { x: d.x, y: d.y };
      }
    }

    // 3. Check for visible Collection Clues or Footprints inside flashlight
    let clueTarget: Vec2 | null = null;
    let newestClue = -1;

    for (const c of sim.collectionClues) {
      if (
        isTargetVisibleToPolice(
          map,
          officer.x,
          officer.y,
          officer.facing,
          flashRange,
          c.x,
          c.y,
          10,
          FLASHLIGHT_FOV_RAD,
        ) &&
        c.createdAt > newestClue
      ) {
        newestClue = c.createdAt;
        clueTarget = { x: c.x, y: c.y };
      }
    }

    if (!clueTarget) {
      for (const fp of sim.footprints) {
        if (
          isTargetVisibleToPolice(
            map,
            officer.x,
            officer.y,
            officer.facing,
            flashRange,
            fp.x,
            fp.y,
            8,
            FLASHLIGHT_FOV_RAD,
          ) &&
          fp.createdAt > newestClue
        ) {
          newestClue = fp.createdAt;
          // Follow direction of footprint
          clueTarget = {
            x: fp.x + Math.cos(fp.angle) * map.tileSize * 2.2,
            y: fp.y + Math.sin(fp.angle) * map.tileSize * 2.2,
          };
        }
      }
    }

    if (loudestDecoy) {
      mem.state = 'investigate';
      mem.targetPos = loudestDecoy;
    } else if (mem.lastKnownTarget && now - mem.lastKnownTime < cfg.clueMemorySec) {
      mem.state = 'search';
      mem.targetPos = mem.lastKnownTarget;
      // Trigger Scan when searching last-known area
      if (now >= officer.abilities.scanCooldownUntil && Math.random() < cfg.abilityChance * 0.25) {
        input.secondaryPressed = true;
      }
    } else if (clueTarget) {
      mem.state = 'investigate';
      mem.targetPos = clueTarget;
    } else {
      mem.state = 'patrol';
      // Periodically trigger Scan in wide halls
      if (now >= officer.abilities.scanCooldownUntil && Math.random() < cfg.abilityChance * 0.015) {
        input.secondaryPressed = true;
      }
      if (
        !mem.targetPos ||
        Math.hypot(mem.targetPos.x - officer.x, mem.targetPos.y - officer.y) < 34
      ) {
        const wps = map.patrolWaypoints;
        if (wps.length > 0) {
          // Pick next patrol waypoint with mild variety
          const step = Math.random() < 0.75 ? 1 : 2;
          mem.waypointIndex = (mem.waypointIndex + step) % wps.length;
          const wp = wps[mem.waypointIndex];
          mem.targetPos = { x: wp.x * map.tileSize, y: wp.y * map.tileSize };
          mem.path = [];
        }
      }
    }

    if (mem.targetPos && (mem.pathTimer <= 0 || mem.path.length === 0)) {
      mem.path = findPath(map, officer.x, officer.y, mem.targetPos.x, mem.targetPos.y);
      mem.pathTimer = cfg.reactionInterval + 0.15;
    }
  }

  // Expose short upcoming patrol path preview for Thief HUD (ONLY for AI Police)
  officer.aiPathPreview = mem.path.slice(0, 6);

  const move = followPath(officer, mem.path, cfg.speedFactor);
  input.moveX = move.moveX;
  input.moveY = move.moveY;
  return input;
}

function computeThiefAI(
  sim: SimState,
  map: MapDefinition,
  thief: PlayerEntity,
  mem: AIControllerMemory,
  cfg: ReturnType<typeof getDifficultyConfig>,
  input: PlayerInputState,
): PlayerInputState {
  const now = sim.elapsed;
  const policeList = sim.players.filter((p) => p.role === 'police');

  // Measure immediate threat from closest police officer
  let nearestPolice: PlayerEntity | null = null;
  let minPoliceDist = Infinity;
  let inFlashlightDanger = false;

  for (const cop of policeList) {
    const dist = Math.hypot(cop.x - thief.x, cop.y - thief.y);
    if (dist < minPoliceDist) {
      minPoliceDist = dist;
      nearestPolice = cop;
    }
    const copRange =
      (cop.abilities.scanActiveUntil > now ? FLASHLIGHT_SCAN_TILES : FLASHLIGHT_BASE_TILES) *
      map.tileSize;
    if (
      isTargetVisibleToPolice(
        map,
        cop.x,
        cop.y,
        cop.facing,
        copRange * 1.15,
        thief.x,
        thief.y,
        thief.radius,
        FLASHLIGHT_FOV_RAD * 1.15,
      )
    ) {
      inFlashlightDanger = true;
    }
  }

  // Danger cost function steers Thief around police & flashlight beams
  const dangerFn = (wx: number, wy: number): number => {
    let penalty = 0;
    for (const cop of policeList) {
      const d = Math.hypot(wx - cop.x, wy - cop.y);
      if (d < map.tileSize * 5.5) {
        penalty += (map.tileSize * 5.5 - d) * 0.08;
      }
      // Heavy penalty for stepping in front of police flashlight cone
      const angle = Math.atan2(wy - cop.y, wx - cop.x);
      let diff = angle - cop.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < FLASHLIGHT_FOV_RAD * 0.6 && d < map.tileSize * 6.5) {
        penalty += 9;
      }
    }
    // Slight dead-end avoidance
    if (countTileExits(map, wx, wy) <= 1) {
      penalty += 3.5;
    }
    return penalty;
  };

  // Determine whether to Evade or Collect Cash
  const threatDist = map.tileSize * 4.4;
  if (nearestPolice && (inFlashlightDanger || minPoliceDist < threatDist)) {
    mem.state = 'evade';

    // Ensure not sneaking when running away!
    if (thief.abilities.sneaking) {
      input.secondaryPressed = true;
    }

    // Use Sprint strategically when spotted or very close
    if (
      (inFlashlightDanger || minPoliceDist < map.tileSize * 3.1) &&
      now >= thief.abilities.sprintCooldownUntil &&
      Math.random() < cfg.abilityChance
    ) {
      input.sprintPressed = true;
    }

    // Drop Decoy to misdirect pursuing police
    if (
      minPoliceDist < map.tileSize * 4.0 &&
      !inFlashlightDanger &&
      now >= thief.abilities.decoyCooldownUntil &&
      Math.random() < cfg.abilityChance * 0.15
    ) {
      input.actionPressed = true;
    }

    if (mem.pathTimer <= 0 || mem.path.length === 0) {
      // Pick the safest, most connected waypoint far from police
      let bestEscape: Vec2 | null = null;
      let bestScore = -1e9;
      for (const wp of map.patrolWaypoints) {
        const wx = wp.x * map.tileSize;
        const wy = wp.y * map.tileSize;
        const dCop = Math.hypot(wx - nearestPolice.x, wy - nearestPolice.y);
        const dSelf = Math.hypot(wx - thief.x, wy - thief.y);
        const exits = countTileExits(map, wx, wy);
        const score = dCop * 1.4 - dSelf * 0.35 + exits * 45;
        if (score > bestScore) {
          bestScore = score;
          bestEscape = { x: wx, y: wy };
        }
      }
      if (bestEscape) {
        mem.targetPos = bestEscape;
        mem.path = findPath(map, thief.x, thief.y, bestEscape.x, bestEscape.y, dangerFn);
        mem.pathTimer = cfg.reactionInterval;
      }
    }
  } else {
    mem.state = 'collect';

    // Sneak briefly if police is moderately close to avoid leaving footprints
    const shouldSneak =
      minPoliceDist < map.tileSize * 6.5 && minPoliceDist >= threatDist && cfg.abilityChance > 0.5;
    if (shouldSneak !== thief.abilities.sneaking) {
      input.secondaryPressed = true;
    }

    // Score uncollected cash bundles by value / distance / safety from police
    let bestCash: Vec2 | null = null;
    let bestScore = -1e9;

    for (const c of sim.cashItems) {
      if (c.collected) continue;
      const distSelf = Math.hypot(c.x - thief.x, c.y - thief.y);
      let distCop = 9999;
      for (const cop of policeList) {
        distCop = Math.min(distCop, Math.hypot(c.x - cop.x, c.y - cop.y));
      }
      if (distCop < map.tileSize * 3.0) continue; // too hot right now
      const score = c.value * 0.7 + Math.min(distCop, 500) * 0.9 - distSelf * 1.2;
      if (score > bestScore) {
        bestScore = score;
        bestCash = { x: c.x, y: c.y };
      }
    }

    if (!bestCash) {
      // All cash collected or too hot — roam safe waypoints far from police
      if (
        !mem.targetPos ||
        Math.hypot(mem.targetPos.x - thief.x, mem.targetPos.y - thief.y) < 36
      ) {
        let farthest: Vec2 | null = null;
        let maxD = -1;
        for (const wp of map.patrolWaypoints) {
          const wx = wp.x * map.tileSize;
          const wy = wp.y * map.tileSize;
          const dCop = nearestPolice
            ? Math.hypot(wx - nearestPolice.x, wy - nearestPolice.y)
            : 500;
          if (dCop > maxD) {
            maxD = dCop;
            farthest = { x: wx, y: wy };
          }
        }
        bestCash = farthest;
      } else {
        bestCash = mem.targetPos;
      }
    }

    if (bestCash && (mem.pathTimer <= 0 || mem.path.length === 0)) {
      mem.targetPos = bestCash;
      mem.path = findPath(map, thief.x, thief.y, bestCash.x, bestCash.y, dangerFn);
      mem.pathTimer = cfg.reactionInterval + 0.25;
    }
  }

  const move = followPath(thief, mem.path, cfg.speedFactor);
  input.moveX = move.moveX;
  input.moveY = move.moveY;
  return input;
}
