import { castOpaqueRay, hasLineOfSight } from './collision.ts';
import type { MapDefinition, Vec2 } from './types.ts';

export const FLASHLIGHT_FOV_DEG = 75;
export const FLASHLIGHT_FOV_RAD = (FLASHLIGHT_FOV_DEG * Math.PI) / 180;
export const FLASHLIGHT_BASE_TILES = 5.2;
export const FLASHLIGHT_SCAN_TILES = 8.2;
export const POLICE_CLOSE_SENSE_RADIUS = 38; // tiny immediate touch radius around officer

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function angleDiff(a: number, b: number): number {
  return normalizeAngle(a - b);
}

const lightBlockerCache = new Map<string, MapDefinition['furniture']>();

function getLightBlockers(map: MapDefinition) {
  let cached = lightBlockerCache.get(map.id);
  if (!cached) {
    cached = map.furniture.filter((f) => f.blocksLight);
    lightBlockerCache.set(map.id, cached);
  }
  return cached;
}

/**
 * Computes the flashlight cone visibility polygon using high-resolution angular
 * raycasting with dynamic wall and obstacle occlusion.
 */
export function computeFlashlightPolygon(
  map: MapDefinition,
  originX: number,
  originY: number,
  facingAngle: number,
  fovRad: number,
  rangePx: number,
  rayCount = 60,
): Vec2[] {
  const halfFov = fovRad * 0.5;
  const startAngle = facingAngle - halfFov;
  const step = fovRad / rayCount;
  const blockers = getLightBlockers(map);

  const points: Vec2[] = new Array(rayCount + 2);
  points[0] = { x: originX, y: originY };

  for (let i = 0; i <= rayCount; i++) {
    const angle = startAngle + i * step;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const dist = castOpaqueRay(map, originX, originY, dx, dy, rangePx, blockers);
    points[i + 1] = {
      x: originX + dx * dist,
      y: originY + dy * dist,
    };
  }

  return points;
}

/**
 * Computes a small 360-degree close ambient light circle around the police officer
 * (strictly wall-clipped so it never peeks into adjacent rooms).
 */
export function computeAmbientCirclePolygon(
  map: MapDefinition,
  originX: number,
  originY: number,
  radiusPx: number,
  rayCount = 28,
): Vec2[] {
  const blockers = getLightBlockers(map);
  const points: Vec2[] = new Array(rayCount);
  const step = (Math.PI * 2) / rayCount;

  for (let i = 0; i < rayCount; i++) {
    const angle = i * step;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const dist = castOpaqueRay(map, originX, originY, dx, dy, radiusPx, blockers);
    points[i] = {
      x: originX + dx * dist,
      y: originY + dy * dist,
    };
  }

  return points;
}

/**
 * Authoritative visibility check used by:
 * 1) Server-side anti-cheat visibility filtering (never sends hidden thieves to Police clients!)
 * 2) Client-side rendering (never renders hidden thief or clues outside flashlight!)
 * 3) AI Police perception (AI follows exact same rules as human police!)
 */
export function isTargetVisibleToPolice(
  map: MapDefinition,
  policeX: number,
  policeY: number,
  policeFacing: number,
  flashlightRangePx: number,
  targetX: number,
  targetY: number,
  targetRadius = 14,
  fovRad = FLASHLIGHT_FOV_RAD,
): boolean {
  const dx = targetX - policeX;
  const dy = targetY - policeY;
  const dist = Math.hypot(dx, dy);

  // Outside maximum range
  if (dist > flashlightRangePx + targetRadius) return false;

  // Immediate body contact (still requires clear line of sight so walls ALWAYS block!)
  if (dist <= POLICE_CLOSE_SENSE_RADIUS + targetRadius) {
    return hasLineOfSight(map, policeX, policeY, targetX, targetY, true);
  }

  // Cone angular test (accounting for target silhouette angular width)
  const angleToTarget = Math.atan2(dy, dx);
  const angularMargin = Math.asin(Math.min(0.95, targetRadius / Math.max(dist, 1)));
  const diff = Math.abs(angleDiff(angleToTarget, policeFacing));
  if (diff > fovRad * 0.5 + angularMargin) {
    return false;
  }

  // Raycast line-of-sight check against center and slight side offsets of target
  if (hasLineOfSight(map, policeX, policeY, targetX, targetY, true)) {
    return true;
  }

  // Check perpendicular edge points of target body so half-exposed thieves are spotted fairly
  const perpX = (-dy / Math.max(dist, 1)) * (targetRadius * 0.65);
  const perpY = (dx / Math.max(dist, 1)) * (targetRadius * 0.65);
  if (hasLineOfSight(map, policeX, policeY, targetX + perpX, targetY + perpY, true)) {
    return true;
  }
  if (hasLineOfSight(map, policeX, policeY, targetX - perpX, targetY - perpY, true)) {
    return true;
  }

  return false;
}
