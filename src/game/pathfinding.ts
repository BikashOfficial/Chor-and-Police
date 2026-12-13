import { isPositionClear } from './collision.ts';
import { isTileWalkable } from './maps.ts';
import type { MapDefinition, Vec2 } from './types.ts';

interface PathNode {
  col: number;
  row: number;
  g: number;
  f: number;
  parent: PathNode | null;
}

const DIRS_8: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];

// Cache walkability grids per map so A* runs in < 0.15ms
const navGridCache = new Map<string, Uint8Array>();

export function getNavGrid(map: MapDefinition): Uint8Array {
  const cached = navGridCache.get(map.id);
  if (cached) return cached;

  const grid = new Uint8Array(map.rows * map.cols);
  const ts = map.tileSize;

  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      if (!isTileWalkable(map, c, r)) {
        grid[r * map.cols + c] = 0;
        continue;
      }
      // Check if center of tile is blocked by solid furniture
      const cx = (c + 0.5) * ts;
      const cy = (r + 0.5) * ts;
      const clear = isPositionClear(map, cx, cy, 10);
      grid[r * map.cols + c] = clear ? 1 : 0;
    }
  }

  navGridCache.set(map.id, grid);
  return grid;
}

function findNearestNavTile(
  map: MapDefinition,
  nav: Uint8Array,
  startCol: number,
  startRow: number,
): { col: number; row: number } {
  const clampC = Math.max(1, Math.min(map.cols - 2, startCol));
  const clampR = Math.max(1, Math.min(map.rows - 2, startRow));
  if (nav[clampR * map.cols + clampC] === 1) {
    return { col: clampC, row: clampR };
  }
  for (let radius = 1; radius <= 4; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const nc = clampC + dc;
        const nr = clampR + dr;
        if (nc >= 1 && nc < map.cols - 1 && nr >= 1 && nr < map.rows - 1) {
          if (nav[nr * map.cols + nc] === 1) {
            return { col: nc, row: nr };
          }
        }
      }
    }
  }
  return { col: clampC, row: clampR };
}

/**
 * Fast A* pathfinder returning world-space pixel waypoints from start to goal.
 * Optional `dangerFn` adds extra traversal cost (used by AI Thief to steer away from Police!).
 */
export function findPath(
  map: MapDefinition,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  dangerFn?: (worldX: number, worldY: number) => number,
): Vec2[] {
  const ts = map.tileSize;
  const nav = getNavGrid(map);
  const cols = map.cols;
  const rows = map.rows;

  const startTile = findNearestNavTile(map, nav, Math.floor(startX / ts), Math.floor(startY / ts));
  const goalTile = findNearestNavTile(map, nav, Math.floor(goalX / ts), Math.floor(goalY / ts));

  if (startTile.col === goalTile.col && startTile.row === goalTile.row) {
    return [{ x: goalX, y: goalY }];
  }

  const total = cols * rows;
  const closed = new Uint8Array(total);
  const gScore = new Float32Array(total);
  gScore.fill(1e9);

  const startIdx = startTile.row * cols + startTile.col;
  gScore[startIdx] = 0;

  const open: PathNode[] = [
    {
      col: startTile.col,
      row: startTile.row,
      g: 0,
      f: Math.hypot(goalTile.col - startTile.col, goalTile.row - startTile.row),
      parent: null,
    },
  ];

  let found: PathNode | null = null;
  let iterations = 0;

  while (open.length > 0 && iterations < 2500) {
    iterations++;
    // Pop lowest f node
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const curr = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();

    const cIdx = curr.row * cols + curr.col;
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;

    if (curr.col === goalTile.col && curr.row === goalTile.row) {
      found = curr;
      break;
    }

    for (let d = 0; d < DIRS_8.length; d++) {
      const [dc, dr, baseCost] = DIRS_8[d];
      const nc = curr.col + dc;
      const nr = curr.row + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx] || nav[nIdx] === 0) continue;

      // Prevent diagonal corner cutting around walls/furniture
      if (dc !== 0 && dr !== 0) {
        if (nav[curr.row * cols + nc] === 0 || nav[nr * cols + curr.col] === 0) {
          continue;
        }
      }

      let stepCost = baseCost;
      if (dangerFn) {
        stepCost += dangerFn((nc + 0.5) * ts, (nr + 0.5) * ts);
      }

      const tentativeG = curr.g + stepCost;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        const h = Math.hypot(goalTile.col - nc, goalTile.row - nr);
        open.push({
          col: nc,
          row: nr,
          g: tentativeG,
          f: tentativeG + h,
          parent: curr,
        });
      }
    }
  }

  if (!found) return [];

  const path: Vec2[] = [];
  let node: PathNode | null = found;
  while (node && node.parent) {
    path.push({
      x: (node.col + 0.5) * ts,
      y: (node.row + 0.5) * ts,
    });
    node = node.parent;
  }
  path.reverse();

  if (path.length > 0) {
    path[path.length - 1] = { x: goalX, y: goalY };
  }
  return path;
}

/**
 * Counts navigable adjacent exits from a tile (used by Thief AI to detect risky dead ends).
 */
export function countTileExits(map: MapDefinition, worldX: number, worldY: number): number {
  const ts = map.tileSize;
  const nav = getNavGrid(map);
  const c = Math.floor(worldX / ts);
  const r = Math.floor(worldY / ts);
  let exits = 0;
  const cardinals = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dc, dr] of cardinals) {
    const nc = c + dc;
    const nr = r + dr;
    if (nc >= 0 && nc < map.cols && nr >= 0 && nr < map.rows) {
      if (nav[nr * map.cols + nc] === 1) exits++;
    }
  }
  return exits;
}
