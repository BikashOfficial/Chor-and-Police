import { isTileOpaque, isTileWalkable } from './maps.ts';
import type { FurnitureItem, MapDefinition, Vec2 } from './types.ts';

export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Resolves circle collision against a single axis-aligned bounding box.
 * Mutates `pos` in place to avoid GC allocations in 60fps loops.
 */
export function resolveCircleAABB(
  pos: Vec2,
  radius: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): boolean {
  const closestX = Math.max(minX, Math.min(pos.x, maxX));
  const closestY = Math.max(minY, Math.min(pos.y, maxY));
  const dx = pos.x - closestX;
  const dy = pos.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) return false;

  if (distSq > 0.000001) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    pos.x += (dx / dist) * overlap;
    pos.y += (dy / dist) * overlap;
  } else {
    // Center is inside box; push out along minimum penetration axis
    const leftPen = pos.x - minX;
    const rightPen = maxX - pos.x;
    const topPen = pos.y - minY;
    const bottomPen = maxY - pos.y;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === leftPen) pos.x = minX - radius;
    else if (minPen === rightPen) pos.x = maxX + radius;
    else if (minPen === topPen) pos.y = minY - radius;
    else pos.y = maxY + radius;
  }

  return true;
}

/**
 * Moves an entity from (x, y) by (dx, dy) and smoothly resolves collisions
 * against map walls/garden tiles and solid furniture. Never allows wall tunneling.
 */
export function moveWithCollisions(
  map: MapDefinition,
  x: number,
  y: number,
  dx: number,
  dy: number,
  radius: number,
): Vec2 {
  const ts = map.tileSize;
  const dist = Math.hypot(dx, dy);
  const maxStep = Math.max(4, radius * 0.55);
  const steps = Math.max(1, Math.ceil(dist / maxStep));
  const stepX = dx / steps;
  const stepY = dy / steps;

  const minBound = ts + radius;
  const maxBoundX = (map.cols - 1) * ts - radius;
  const maxBoundY = (map.rows - 1) * ts - radius;

  const pos: Vec2 = { x, y };

  for (let s = 0; s < steps; s++) {
    pos.x = Math.max(minBound, Math.min(maxBoundX, pos.x + stepX));
    pos.y = Math.max(minBound, Math.min(maxBoundY, pos.y + stepY));

    // Two relaxation passes keep corner sliding crisp; resolve walls LAST so furniture never squeezes into walls
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < map.furniture.length; i++) {
        const f = map.furniture[i];
        if (!f.solid) continue;
        if (
          pos.x + radius < f.x ||
          pos.x - radius > f.x + f.w ||
          pos.y + radius < f.y ||
          pos.y - radius > f.y + f.h
        ) {
          continue;
        }
        resolveCircleAABB(pos, radius, f.x, f.y, f.x + f.w, f.y + f.h);
      }

      const minCol = Math.max(0, Math.floor((pos.x - radius) / ts) - 1);
      const maxCol = Math.min(map.cols - 1, Math.floor((pos.x + radius) / ts) + 1);
      const minRow = Math.max(0, Math.floor((pos.y - radius) / ts) - 1);
      const maxRow = Math.min(map.rows - 1, Math.floor((pos.y + radius) / ts) + 1);

      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          if (!isTileWalkable(map, c, r)) {
            resolveCircleAABB(pos, radius, c * ts, r * ts, (c + 1) * ts, (r + 1) * ts);
          }
        }
      }
    }
  }

  return pos;
}

/**
 * Checks whether a point is clear of solid walls and furniture.
 */
export function isPositionClear(
  map: MapDefinition,
  x: number,
  y: number,
  radius: number,
): boolean {
  const ts = map.tileSize;
  const col = Math.floor(x / ts);
  const row = Math.floor(y / ts);
  if (!isTileWalkable(map, col, row)) return false;

  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = col - 1; c <= col + 1; c++) {
      if (!isTileWalkable(map, c, r)) {
        const cx = Math.max(c * ts, Math.min(x, (c + 1) * ts));
        const cy = Math.max(r * ts, Math.min(y, (r + 1) * ts));
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy < radius * radius) return false;
      }
    }
  }

  for (let i = 0; i < map.furniture.length; i++) {
    const f = map.furniture[i];
    if (!f.solid) continue;
    const cx = Math.max(f.x, Math.min(x, f.x + f.w));
    const cy = Math.max(f.y, Math.min(y, f.y + f.h));
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < radius * radius) return false;
  }

  return true;
}

/**
 * Ray-AABB slab intersection distance in [0, maxDist]. Returns maxDist if no hit.
 */
export function intersectRayAABB(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): number {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return maxDist;
  } else {
    const invD = 1 / dx;
    let t1 = (minX - ox) * invD;
    let t2 = (maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return maxDist;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return maxDist;
  } else {
    const invD = 1 / dy;
    let t1 = (minY - oy) * invD;
    let t2 = (maxY - oy) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return maxDist;
  }

  return tmin >= 0 ? tmin : maxDist;
}

/**
 * Casts a single ray from (ox, oy) in unit direction (dx, dy) up to maxDist
 * against opaque map tiles (DDA) and light-blocking furniture.
 * Returns exact hit distance (never leaks through walls).
 */
export function castOpaqueRay(
  map: MapDefinition,
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  lightBlockers?: FurnitureItem[],
): number {
  const ts = map.tileSize;
  let bestDist = maxDist;

  // 1. Fast Grid DDA
  let tileX = Math.floor(ox / ts);
  let tileY = Math.floor(oy / ts);

  if (isTileOpaque(map, tileX, tileY)) {
    return 0;
  }

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;

  const tDeltaX = Math.abs(dx) < 1e-8 ? 1e9 : Math.abs(ts / dx);
  const tDeltaY = Math.abs(dy) < 1e-8 ? 1e9 : Math.abs(ts / dy);

  let tMaxX =
    Math.abs(dx) < 1e-8
      ? 1e9
      : dx > 0
        ? ((tileX + 1) * ts - ox) / dx
        : (ox - tileX * ts) / -dx;

  let tMaxY =
    Math.abs(dy) < 1e-8
      ? 1e9
      : dy > 0
        ? ((tileY + 1) * ts - oy) / dy
        : (oy - tileY * ts) / -dy;

  let dist = 0;
  let steps = 0;
  const maxSteps = Math.ceil(maxDist / ts) * 3 + 4;

  while (dist < maxDist && steps < maxSteps) {
    steps++;
    if (tMaxX < tMaxY) {
      dist = tMaxX;
      tMaxX += tDeltaX;
      tileX += stepX;
    } else {
      dist = tMaxY;
      tMaxY += tDeltaY;
      tileY += stepY;
    }

    if (dist >= maxDist) {
      bestDist = maxDist;
      break;
    }

    if (isTileOpaque(map, tileX, tileY)) {
      bestDist = dist;
      break;
    }
  }

  // 2. Tall light-blocking furniture (bookshelves, vaults, cabinets, statues)
  const items = lightBlockers ?? map.furniture;
  for (let i = 0; i < items.length; i++) {
    const f = items[i];
    if (!f.blocksLight) continue;
    const hit = intersectRayAABB(ox, oy, dx, dy, bestDist, f.x, f.y, f.x + f.w, f.y + f.h);
    if (hit < bestDist) {
      bestDist = hit;
    }
  }

  return bestDist;
}

/**
 * Checks whether there is clear, unobstructed line of sight between (x1, y1) and (x2, y2).
 */
export function hasLineOfSight(
  map: MapDefinition,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  checkFurniture = true,
): boolean {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const dist = Math.hypot(vx, vy);
  if (dist < 1e-4) return true;
  const dx = vx / dist;
  const dy = vy / dist;
  const hit = castOpaqueRay(
    map,
    x1,
    y1,
    dx,
    dy,
    dist,
    checkFurniture ? map.furniture : [],
  );
  return hit >= dist - 2;
}
