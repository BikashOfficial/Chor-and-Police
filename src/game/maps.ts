import type {
  CashSpawnSpot,
  FurnitureItem,
  FurnitureKind,
  MapDefinition,
  MapId,
  RoomZone,
  TileKind,
  Vec2,
} from './types.ts';

export const TILE_SIZE = 56;

interface MapBlueprint {
  id: MapId;
  name: string;
  subtitle: string;
  themeColor: string;
  difficultyLabel: string;
  layout: string[];
  rooms: RoomZone[];
  furnitureSpecs: {
    kind: FurnitureKind;
    col: number;
    row: number;
    wTiles: number;
    hTiles: number;
    solid?: boolean;
    blocksLight?: boolean;
    rotation?: number;
  }[];
  policeSpawns: Vec2[];
  thiefSpawns: Vec2[];
  patrolWaypoints: Vec2[];
  cashSpots: CashSpawnSpot[];
  lanternTiles: Vec2[];
}

function parseGrid(layout: string[]): TileKind[][] {
  return layout.map((row) =>
    row.split('').map((ch): TileKind => {
      if (ch === 'G') return 'garden';
      if (ch === '#') return 'wall';
      if (ch === 'S') return 'secret';
      return 'floor';
    }),
  );
}

function buildMap(bp: MapBlueprint): MapDefinition {
  const grid = parseGrid(bp.layout);
  const rows = grid.length;
  const cols = grid[0].length;

  const furniture: FurnitureItem[] = bp.furnitureSpecs.map((f, idx) => ({
    id: `${bp.id}-furn-${idx}`,
    kind: f.kind,
    x: f.col * TILE_SIZE,
    y: f.row * TILE_SIZE,
    w: f.wTiles * TILE_SIZE,
    h: f.hTiles * TILE_SIZE,
    solid: f.solid ?? true,
    blocksLight: f.blocksLight ?? false,
    rotation: f.rotation ?? 0,
  }));

  const lanterns: Vec2[] = bp.lanternTiles.map((p) => ({
    x: (p.x + 0.5) * TILE_SIZE,
    y: (p.y + 0.5) * TILE_SIZE,
  }));

  const secretPassages: { x: number; y: number; w: number; h: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === 'secret') {
        secretPassages.push({
          x: c * TILE_SIZE,
          y: r * TILE_SIZE,
          w: TILE_SIZE,
          h: TILE_SIZE,
        });
      }
    }
  }

  return {
    id: bp.id,
    name: bp.name,
    subtitle: bp.subtitle,
    themeColor: bp.themeColor,
    difficultyLabel: bp.difficultyLabel,
    tileSize: TILE_SIZE,
    cols,
    rows,
    grid,
    rooms: bp.rooms,
    furniture,
    policeSpawns: bp.policeSpawns,
    thiefSpawns: bp.thiefSpawns,
    patrolWaypoints: bp.patrolWaypoints,
    cashSpots: bp.cashSpots,
    lanterns,
    secretPassages,
  };
}

/**
 * MAP 1: LUXURY MANSION (32 x 20 tiles)
 * Inspired by the 4 reference images:
 * - Warm golden-orange interconnected corridors & central plaza with pillars/loops
 * - Living room (top-left), Executive Study/Office (top-center), Kitchen & Dining (top-right)
 * - Purple Library (mid-left), Storage & Security wing (center-right), Blue Bathroom (mid-right)
 * - Master Bedroom (bottom-left), Bank-Style Vault (bottom-center-left), Guest Bedroom (bottom-right)
 * - Secret Passages ('S') connecting Library <-> Living Room & Vault <-> Storage
 * - Lush Outdoor Garden ('G') border with glowing entrance lanterns!
 */
const LUXURY_MANSION_BP: MapBlueprint = {
  id: 'luxury-mansion',
  name: 'Luxury Mansion',
  subtitle: '14 interconnected rooms, secret passages, and a grand vault',
  themeColor: '#f59e0b',
  difficultyLabel: 'Classic Heist',
  // 32 columns x 20 rows
  // G = outdoor garden, # = solid cream/blue wall, . = walkable floor, S = secret passage
  layout: [
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG', // 0
    'G##############..##############G', // 1
    'G#......#..............#......#G', // 2
    'G#......#......##......#......#G', // 3
    'G#......#..............#......#G', // 4
    'G#......#..............#......#G', // 5
    'G###..####..########..####..###G', // 6
    'G#............................#G', // 7
    'G#..####..####..####..####..###G', // 8
    'G#S.#.......#....#.......#....#G', // 9
    'G####.......#....#.......#....#G', // 10
    'G#......#...#....#...##..#....#G', // 11
    'G#......#............##..###..#G', // 12
    'G#......#.....................#G', // 13
    'G###..####..####..####..####..#G', // 14
    'G#......#...#....#...#........#G', // 15
    'G#......#...#....S...#........#G', // 16
    'G#..........#....#............#G', // 17
    'G##############..##############G', // 18
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG', // 19
  ],
  rooms: [
    { id: 'living', name: 'Living Room', x: 2, y: 2, w: 6, h: 4, floor: 'living', rugColor: '#d49a6a' },
    { id: 'office', name: 'Executive Office', x: 9, y: 2, w: 14, h: 4, floor: 'office' },
    { id: 'kitchen', name: 'Kitchen & Dining', x: 24, y: 2, w: 6, h: 4, floor: 'kitchen' },
    { id: 'library', name: 'Grand Library', x: 2, y: 11, w: 6, h: 3, floor: 'library', rugColor: '#6d3587' },
    { id: 'storage', name: 'Storage Room', x: 5, y: 9, w: 7, h: 2, floor: 'storage' },
    { id: 'security', name: 'Security Hub', x: 18, y: 9, w: 7, h: 3, floor: 'security' },
    { id: 'bathroom', name: 'Marble Bathroom', x: 26, y: 9, w: 4, h: 3, floor: 'bathroom' },
    { id: 'bedroom-master', name: 'Master Bedroom', x: 2, y: 15, w: 6, h: 3, floor: 'bedroom-blue' },
    { id: 'vault', name: 'Mansion Vault', x: 13, y: 15, w: 4, h: 3, floor: 'vault' },
    { id: 'bedroom-guest', name: 'Guest Suite', x: 22, y: 15, w: 8, h: 3, floor: 'bedroom-pink', rugColor: '#c96f93' },
    { id: 'corridor-main', name: 'Central Hall', x: 2, y: 7, w: 28, h: 1, floor: 'corridor' },
  ],
  furnitureSpecs: [
    // Living room (x:2..7, y:2..5)
    { kind: 'sofa-red', col: 3.1, row: 2.15, wTiles: 2.4, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'coffee-table', col: 3.6, row: 3.55, wTiles: 1.4, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'tv-stand', col: 2.1, row: 3.1, wTiles: 0.65, hTiles: 1.8, solid: true, blocksLight: false },
    { kind: 'lamp', col: 6.1, row: 2.15, wTiles: 0.7, hTiles: 0.7, solid: true, blocksLight: false },
    { kind: 'plant', col: 2.15, row: 2.15, wTiles: 0.7, hTiles: 0.7, solid: true, blocksLight: false },
    { kind: 'armchair-red', col: 6.15, row: 4.1, wTiles: 0.95, hTiles: 0.95, solid: true, blocksLight: false },

    // Executive Office (x:9..22, y:2..5)
    { kind: 'desk-exec', col: 11.2, row: 3.1, wTiles: 2.6, hTiles: 1.0, solid: true, blocksLight: false },
    { kind: 'chair-office', col: 12.1, row: 2.2, wTiles: 0.8, hTiles: 0.8, solid: true, blocksLight: false },
    { kind: 'bookshelf', col: 9.15, row: 2.1, wTiles: 1.3, hTiles: 0.65, solid: true, blocksLight: true },
    { kind: 'filing-cabinet', col: 21.8, row: 2.15, wTiles: 0.95, hTiles: 0.95, solid: true, blocksLight: true },
    { kind: 'desk-exec', col: 17.6, row: 3.1, wTiles: 2.4, hTiles: 1.0, solid: true, blocksLight: false },
    { kind: 'plant', col: 15.15, row: 2.1, wTiles: 0.7, hTiles: 0.7, solid: true, blocksLight: false },
    { kind: 'plant', col: 16.15, row: 2.1, wTiles: 0.7, hTiles: 0.7, solid: true, blocksLight: false },

    // Kitchen & Dining (x:24..29, y:2..5)
    { kind: 'fridge', col: 24.15, row: 2.1, wTiles: 0.95, hTiles: 0.95, solid: true, blocksLight: true },
    { kind: 'counter-sink', col: 25.3, row: 2.1, wTiles: 2.2, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'stove', col: 27.8, row: 2.1, wTiles: 1.9, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'dining-table', col: 26.2, row: 3.65, wTiles: 1.8, hTiles: 1.5, solid: true, blocksLight: false },
    { kind: 'plant', col: 29.1, row: 4.9, wTiles: 0.75, hTiles: 0.75, solid: true, blocksLight: false },

    // Library (x:2..7, y:11..13)
    { kind: 'bookshelf', col: 2.1, row: 11.1, wTiles: 1.8, hTiles: 0.65, solid: true, blocksLight: true },
    { kind: 'bookshelf', col: 4.2, row: 11.1, wTiles: 1.8, hTiles: 0.65, solid: true, blocksLight: true },
    { kind: 'globe', col: 6.9, row: 11.15, wTiles: 0.85, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'armchair-blue', col: 2.2, row: 12.85, wTiles: 0.95, hTiles: 0.95, solid: true, blocksLight: false },

    // Storage (x:5..11, y:9..10)
    { kind: 'crate-stack', col: 5.2, row: 9.15, wTiles: 1.1, hTiles: 1.1, solid: true, blocksLight: true },
    { kind: 'crate-stack', col: 9.8, row: 9.15, wTiles: 1.1, hTiles: 1.1, solid: true, blocksLight: true },

    // Security Hub (x:18..24, y:9..11)
    { kind: 'security-desk', col: 19.3, row: 9.2, wTiles: 2.4, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'filing-cabinet', col: 23.8, row: 9.15, wTiles: 0.95, hTiles: 0.95, solid: true, blocksLight: true },

    // Bathroom (x:26..29, y:9..11)
    { kind: 'toilet', col: 26.2, row: 9.15, wTiles: 0.85, hTiles: 1.0, solid: true, blocksLight: false },
    { kind: 'shower', col: 28.4, row: 9.1, wTiles: 1.45, hTiles: 1.6, solid: true, blocksLight: false },
    { kind: 'bath-sink', col: 26.2, row: 10.9, wTiles: 0.85, hTiles: 0.85, solid: true, blocksLight: false },

    // Master Bedroom (x:2..7, y:15..17)
    { kind: 'bed-blue', col: 3.5, row: 15.6, wTiles: 1.7, hTiles: 2.1, solid: true, blocksLight: false },
    { kind: 'nightstand', col: 2.2, row: 16.5, wTiles: 0.85, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'wardrobe', col: 6.9, row: 15.15, wTiles: 0.85, hTiles: 1.5, solid: true, blocksLight: true },

    // Mansion Vault (x:13..16, y:15..17)
    { kind: 'vault-safe', col: 13.2, row: 16.4, wTiles: 1.35, hTiles: 1.35, solid: true, blocksLight: true },
    { kind: 'gold-shelf', col: 15.0, row: 16.75, wTiles: 1.75, hTiles: 0.95, solid: true, blocksLight: false },

    // Guest Bedroom (x:22..29, y:15..17)
    { kind: 'bed-pink', col: 26.2, row: 15.2, wTiles: 2.1, hTiles: 1.5, solid: true, blocksLight: false },
    { kind: 'lamp', col: 28.9, row: 15.2, wTiles: 0.8, hTiles: 0.8, solid: true, blocksLight: false },
    { kind: 'armchair-blue', col: 22.3, row: 16.7, wTiles: 0.95, hTiles: 0.95, solid: true, blocksLight: false },
    { kind: 'coffee-table', col: 23.7, row: 16.7, wTiles: 1.0, hTiles: 0.85, solid: true, blocksLight: false },

    // Hallway potted plants tucked into spacious wide hall alcoves (never blocking passages!)
    { kind: 'plant', col: 12.15, row: 12.15, wTiles: 0.65, hTiles: 0.65, solid: true, blocksLight: false },
    { kind: 'plant', col: 18.15, row: 12.15, wTiles: 0.65, hTiles: 0.65, solid: true, blocksLight: false },
    { kind: 'plant', col: 10.15, row: 12.15, wTiles: 0.65, hTiles: 0.65, solid: true, blocksLight: false },
    { kind: 'plant', col: 28.2, row: 12.15, wTiles: 0.65, hTiles: 0.65, solid: true, blocksLight: false },
  ],
  policeSpawns: [
    { x: 15.5, y: 12.5 },
    { x: 15.5, y: 7.5 },
  ],
  thiefSpawns: [
    { x: 4.5, y: 7.5 },
    { x: 27.5, y: 7.5 },
    { x: 4.5, y: 13.5 },
    { x: 25.5, y: 13.5 },
    { x: 15.5, y: 4.5 },
  ],
  patrolWaypoints: [
    { x: 4.5, y: 4.8 },
    { x: 10.5, y: 4.8 },
    { x: 20.5, y: 4.8 },
    { x: 25.5, y: 4.8 },
    { x: 25.5, y: 7.5 },
    { x: 15.5, y: 7.5 },
    { x: 4.5, y: 7.5 },
    { x: 7.5, y: 10.2 },
    { x: 15.5, y: 13.2 },
    { x: 20.2, y: 11.2 },
    { x: 27.5, y: 11.2 },
    { x: 5.5, y: 12.8 },
    { x: 6.2, y: 17.2 },
    { x: 14.5, y: 15.5 },
    { x: 24.5, y: 15.5 },
  ],
  cashSpots: [
    { x: 6.2, y: 3.1, risk: 'low', roomId: 'living' },
    { x: 14.5, y: 4.8, risk: 'medium', roomId: 'office' },
    { x: 20.8, y: 4.8, risk: 'medium', roomId: 'office' },
    { x: 28.8, y: 3.8, risk: 'low', roomId: 'kitchen' },
    { x: 24.8, y: 4.8, risk: 'low', roomId: 'kitchen' },
    { x: 4.5, y: 12.6, risk: 'medium', roomId: 'library' },
    { x: 7.5, y: 10.2, risk: 'medium', roomId: 'storage' },
    { x: 21.8, y: 10.8, risk: 'high', roomId: 'security' },
    { x: 27.5, y: 11.2, risk: 'medium', roomId: 'bathroom' },
    { x: 5.8, y: 16.8, risk: 'medium', roomId: 'bedroom-master' },
    { x: 15.5, y: 15.4, risk: 'high', roomId: 'vault' },
    { x: 14.2, y: 15.4, risk: 'high', roomId: 'vault' },
    { x: 24.6, y: 15.4, risk: 'low', roomId: 'bedroom-guest' },
    { x: 28.8, y: 17.1, risk: 'medium', roomId: 'bedroom-guest' },
    { x: 11.2, y: 13.2, risk: 'low', roomId: 'corridor-main' },
    { x: 20.5, y: 13.2, risk: 'low', roomId: 'corridor-main' },
  ],
  lanternTiles: [
    { x: 14, y: 18.8 },
    { x: 17, y: 18.8 },
    { x: 14, y: 0.2 },
    { x: 17, y: 0.2 },
  ],
};

/**
 * MAP 2: SECRET BANK (30 x 19 tiles)
 */
const SECRET_BANK_BP: MapBlueprint = {
  id: 'secret-bank',
  name: 'Secret Bank',
  subtitle: 'Marble lobby, teller cages, twin vaults, and service tunnels',
  themeColor: '#3b82f6',
  difficultyLabel: 'High Stakes',
  layout: [
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG',
    'G############################G',
    'G#......#............#......#G',
    'G#......#............#......#G',
    'G#......#....####....#......#G',
    'G###..###............###..###G',
    'G#..........................#G',
    'G#..####..####..####..####..#G',
    'G#..#.....#........#.....#..#G',
    'G#S.#.....#...##...#.....#S.#G',
    'G#..#.....#........#.....#..#G',
    'G#..####..####..####..####..#G',
    'G#..........................#G',
    'G###..#####..####..#####..###G',
    'G#........#........#........#G',
    'G#........#........#........#G',
    'G#........#........#........#G',
    'G#############..#############G',
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG',
  ],
  rooms: [
    { id: 'vault-nw', name: 'North Vault', x: 2, y: 2, w: 6, h: 3, floor: 'vault' },
    { id: 'marble-hall', name: 'Grand Atrium', x: 9, y: 2, w: 12, h: 3, floor: 'marble' },
    { id: 'vault-ne', name: 'Bullion Room', x: 22, y: 2, w: 6, h: 3, floor: 'vault' },
    { id: 'teller-west', name: 'West Tellers', x: 5, y: 8, w: 5, h: 3, floor: 'security' },
    { id: 'central-ring', name: 'Rotunda', x: 11, y: 8, w: 8, h: 3, floor: 'marble' },
    { id: 'teller-east', name: 'East Tellers', x: 20, y: 8, w: 5, h: 3, floor: 'security' },
    { id: 'manager', name: 'Manager Suite', x: 2, y: 14, w: 8, h: 3, floor: 'office' },
    { id: 'lobby', name: 'Main Lobby', x: 11, y: 14, w: 8, h: 3, floor: 'marble' },
    { id: 'records', name: 'Archive Room', x: 20, y: 14, w: 8, h: 3, floor: 'storage' },
  ],
  furnitureSpecs: [
    { kind: 'vault-safe', col: 2.2, row: 2.2, wTiles: 1.3, hTiles: 1.3, solid: true, blocksLight: true },
    { kind: 'gold-shelf', col: 5.5, row: 2.2, wTiles: 1.8, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'vault-safe', col: 26.4, row: 2.2, wTiles: 1.3, hTiles: 1.3, solid: true, blocksLight: true },
    { kind: 'gold-shelf', col: 22.3, row: 2.2, wTiles: 1.8, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'desk-exec', col: 3.2, row: 15.0, wTiles: 2.4, hTiles: 1.0, solid: true, blocksLight: false },
    { kind: 'security-desk', col: 6.2, row: 9.0, wTiles: 2.2, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'security-desk', col: 21.5, row: 9.0, wTiles: 2.2, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'crate-stack', col: 24.5, row: 14.3, wTiles: 1.1, hTiles: 1.1, solid: true, blocksLight: true },
    { kind: 'filing-cabinet', col: 26.6, row: 14.3, wTiles: 1.0, hTiles: 1.0, solid: true, blocksLight: true },
    { kind: 'bench', col: 13.8, row: 15.1, wTiles: 2.2, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'plant', col: 9.2, row: 2.2, wTiles: 0.75, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'plant', col: 19.9, row: 2.2, wTiles: 0.75, hTiles: 0.75, solid: true, blocksLight: false },
  ],
  policeSpawns: [
    { x: 14.5, y: 12.5 },
    { x: 14.5, y: 6.5 },
  ],
  thiefSpawns: [
    { x: 3.5, y: 6.5 },
    { x: 26.5, y: 6.5 },
    { x: 3.5, y: 12.5 },
    { x: 26.5, y: 12.5 },
    { x: 14.5, y: 2.8 },
  ],
  patrolWaypoints: [
    { x: 4.5, y: 4.2 },
    { x: 14.5, y: 3.0 },
    { x: 24.5, y: 4.2 },
    { x: 26.5, y: 6.5 },
    { x: 14.5, y: 6.5 },
    { x: 3.5, y: 6.5 },
    { x: 7.5, y: 10.2 },
    { x: 22.5, y: 10.2 },
    { x: 5.5, y: 16.0 },
    { x: 14.5, y: 16.0 },
    { x: 23.5, y: 16.0 },
  ],
  cashSpots: [
    { x: 4.3, y: 3.5, risk: 'high', roomId: 'vault-nw' },
    { x: 6.8, y: 3.9, risk: 'high', roomId: 'vault-nw' },
    { x: 24.8, y: 3.6, risk: 'high', roomId: 'vault-ne' },
    { x: 23.2, y: 4.2, risk: 'high', roomId: 'vault-ne' },
    { x: 11.5, y: 3.2, risk: 'low', roomId: 'marble-hall' },
    { x: 18.2, y: 3.2, risk: 'low', roomId: 'marble-hall' },
    { x: 6.5, y: 10.3, risk: 'medium', roomId: 'teller-west' },
    { x: 23.0, y: 10.3, risk: 'medium', roomId: 'teller-east' },
    { x: 12.5, y: 9.5, risk: 'medium', roomId: 'central-ring' },
    { x: 17.2, y: 9.5, risk: 'medium', roomId: 'central-ring' },
    { x: 7.5, y: 15.8, risk: 'medium', roomId: 'manager' },
    { x: 22.5, y: 15.8, risk: 'low', roomId: 'records' },
    { x: 26.2, y: 16.2, risk: 'medium', roomId: 'records' },
    { x: 14.5, y: 16.3, risk: 'low', roomId: 'lobby' },
  ],
  lanternTiles: [
    { x: 13, y: 17.8 },
    { x: 16, y: 17.8 },
  ],
};

/**
 * MAP 3: MUSEUM HEIST (30 x 19 tiles)
 */
const MUSEUM_HEIST_BP: MapBlueprint = {
  id: 'museum-heist',
  name: 'Museum Heist',
  subtitle: 'Circular art galleries, jewel rotunda, and curator shortcuts',
  themeColor: '#a855f7',
  difficultyLabel: 'Stealth Maze',
  layout: [
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG',
    'G############################G',
    'G#........#........#........#G',
    'G#...##...#........#...##...#G',
    'G#........#........#........#G',
    'G####..####...##...####..####G',
    'G#..........................#G',
    'G#..###...##########...###..#G',
    'G#..#.....#........#.....#..#G',
    'G#..#..S..#........#..S..#..#G',
    'G#..#.....#........#.....#..#G',
    'G#..###...###....###...###..#G',
    'G#..........................#G',
    'G####..####..####..####..####G',
    'G#........#........#........#G',
    'G#........#........#........#G',
    'G#........#........#........#G',
    'G#############..#############G',
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG',
  ],
  rooms: [
    { id: 'egypt-wing', name: 'Egypt Wing', x: 2, y: 2, w: 8, h: 3, floor: 'gallery' },
    { id: 'crown-hall', name: 'Crown Jewels', x: 11, y: 2, w: 8, h: 3, floor: 'library', rugColor: '#7e22ce' },
    { id: 'sculpture', name: 'Sculpture Hall', x: 20, y: 2, w: 8, h: 3, floor: 'gallery' },
    { id: 'rotunda', name: 'Diamond Rotunda', x: 11, y: 8, w: 8, h: 3, floor: 'marble' },
    { id: 'curator', name: 'Curator Office', x: 2, y: 14, w: 8, h: 3, floor: 'office' },
    { id: 'foyer', name: 'Grand Foyer', x: 11, y: 14, w: 8, h: 3, floor: 'gallery' },
    { id: 'archive', name: 'Artifact Storage', x: 20, y: 14, w: 8, h: 3, floor: 'storage' },
  ],
  furnitureSpecs: [
    { kind: 'display-case', col: 12.2, row: 2.3, wTiles: 1.5, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'display-case', col: 16.2, row: 2.3, wTiles: 1.5, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'statue', col: 14.5, row: 9.0, wTiles: 1.0, hTiles: 1.0, solid: true, blocksLight: true },
    { kind: 'display-case', col: 2.3, row: 2.2, wTiles: 1.4, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'display-case', col: 26.2, row: 2.2, wTiles: 1.4, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'desk-exec', col: 3.2, row: 14.6, wTiles: 2.4, hTiles: 0.95, solid: true, blocksLight: false },
    { kind: 'bookshelf', col: 7.4, row: 14.2, wTiles: 1.8, hTiles: 0.65, solid: true, blocksLight: true },
    { kind: 'crate-stack', col: 25.5, row: 14.4, wTiles: 1.1, hTiles: 1.1, solid: true, blocksLight: true },
    { kind: 'bench', col: 13.9, row: 15.3, wTiles: 2.2, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'plant', col: 11.2, row: 14.2, wTiles: 0.75, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'plant', col: 18.0, row: 14.2, wTiles: 0.75, hTiles: 0.75, solid: true, blocksLight: false },
  ],
  policeSpawns: [
    { x: 14.5, y: 12.5 },
    { x: 14.5, y: 6.5 },
  ],
  thiefSpawns: [
    { x: 3.5, y: 6.5 },
    { x: 26.5, y: 6.5 },
    { x: 3.5, y: 12.5 },
    { x: 26.5, y: 12.5 },
    { x: 14.5, y: 3.8 },
  ],
  patrolWaypoints: [
    { x: 4.5, y: 4.3 },
    { x: 14.5, y: 3.8 },
    { x: 25.5, y: 4.3 },
    { x: 26.5, y: 6.5 },
    { x: 14.5, y: 6.5 },
    { x: 3.5, y: 6.5 },
    { x: 12.5, y: 9.5 },
    { x: 17.5, y: 9.5 },
    { x: 5.5, y: 16.0 },
    { x: 14.5, y: 16.0 },
    { x: 23.5, y: 16.0 },
  ],
  cashSpots: [
    { x: 8.5, y: 3.4, risk: 'medium', roomId: 'egypt-wing' },
    { x: 14.8, y: 2.8, risk: 'high', roomId: 'crown-hall' },
    { x: 14.8, y: 4.3, risk: 'high', roomId: 'crown-hall' },
    { x: 21.5, y: 3.4, risk: 'medium', roomId: 'sculpture' },
    { x: 12.5, y: 9.5, risk: 'high', roomId: 'rotunda' },
    { x: 17.3, y: 9.5, risk: 'high', roomId: 'rotunda' },
    { x: 3.5, y: 9.5, risk: 'low', roomId: 'egypt-wing' },
    { x: 26.5, y: 9.5, risk: 'low', roomId: 'sculpture' },
    { x: 6.5, y: 16.0, risk: 'medium', roomId: 'curator' },
    { x: 22.5, y: 15.8, risk: 'low', roomId: 'archive' },
    { x: 26.5, y: 16.2, risk: 'medium', roomId: 'archive' },
    { x: 14.8, y: 14.4, risk: 'low', roomId: 'foyer' },
  ],
  lanternTiles: [
    { x: 13, y: 17.8 },
    { x: 16, y: 17.8 },
  ],
};

/**
 * MAP 4: MIDNIGHT SHOPPING MALL (30 x 19 tiles)
 */
const MIDNIGHT_MALL_BP: MapBlueprint = {
  id: 'midnight-mall',
  name: 'Midnight Mall',
  subtitle: 'Wide central atrium, boutiques, food court, and back corridors',
  themeColor: '#10b981',
  difficultyLabel: 'Fast Chase',
  layout: [
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG',
    'G############################G',
    'G#......#............#......#G',
    'G#......#............#......#G',
    'G#......#............#......#G',
    'G###..####..######..####..###G',
    'G#..........................#G',
    'G#..###...##......##...###..#G',
    'G#..#....................#..#G',
    'G#..#.......####.........#..#G',
    'G#..#....................#..#G',
    'G#..###...##......##...###..#G',
    'G#..........................#G',
    'G###..####..######..####..###G',
    'G#......#............#......#G',
    'G#......#............#......#G',
    'G#......#............#......#G',
    'G#############..#############G',
    'GGGGGGGGGGGGGGGGGGGGGGGGGGGGGG',
  ],
  rooms: [
    { id: 'jewelry', name: 'Jewelry Boutique', x: 2, y: 2, w: 6, h: 3, floor: 'library', rugColor: '#9d174d' },
    { id: 'food-court', name: 'Food Court', x: 9, y: 2, w: 12, h: 3, floor: 'kitchen' },
    { id: 'tech-store', name: 'Tech Store', x: 22, y: 2, w: 6, h: 3, floor: 'security' },
    { id: 'atrium', name: 'Central Atrium', x: 6, y: 7, w: 18, h: 5, floor: 'atrium' },
    { id: 'mall-sec', name: 'Mall Security', x: 2, y: 14, w: 6, h: 3, floor: 'vault' },
    { id: 'plaza', name: 'South Entrance', x: 9, y: 14, w: 12, h: 3, floor: 'marble' },
    { id: 'stockroom', name: 'Back Stockroom', x: 22, y: 14, w: 6, h: 3, floor: 'storage' },
  ],
  furnitureSpecs: [
    { kind: 'display-case', col: 3.1, row: 2.3, wTiles: 2.0, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'dining-table', col: 11.2, row: 2.7, wTiles: 1.7, hTiles: 1.4, solid: true, blocksLight: false },
    { kind: 'dining-table', col: 16.5, row: 2.7, wTiles: 1.7, hTiles: 1.4, solid: true, blocksLight: false },
    { kind: 'counter-shop', col: 23.2, row: 2.3, wTiles: 2.8, hTiles: 0.85, solid: true, blocksLight: false },
    { kind: 'security-desk', col: 2.6, row: 15.0, wTiles: 2.2, hTiles: 0.9, solid: true, blocksLight: false },
    { kind: 'crate-stack', col: 25.8, row: 14.3, wTiles: 1.2, hTiles: 1.2, solid: true, blocksLight: true },
    { kind: 'bench', col: 10.5, row: 15.0, wTiles: 2.2, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'bench', col: 17.0, row: 15.0, wTiles: 2.2, hTiles: 0.75, solid: true, blocksLight: false },
    { kind: 'plant', col: 8.2, row: 8.2, wTiles: 0.8, hTiles: 0.8, solid: true, blocksLight: false },
    { kind: 'plant', col: 21.0, row: 8.2, wTiles: 0.8, hTiles: 0.8, solid: true, blocksLight: false },
  ],
  policeSpawns: [
    { x: 14.5, y: 12.5 },
    { x: 14.5, y: 6.5 },
  ],
  thiefSpawns: [
    { x: 3.5, y: 6.5 },
    { x: 26.5, y: 6.5 },
    { x: 3.5, y: 12.5 },
    { x: 26.5, y: 12.5 },
    { x: 14.5, y: 3.5 },
  ],
  patrolWaypoints: [
    { x: 4.5, y: 4.2 },
    { x: 14.5, y: 3.5 },
    { x: 25.5, y: 4.2 },
    { x: 26.5, y: 6.5 },
    { x: 14.5, y: 8.2 },
    { x: 14.5, y: 10.8 },
    { x: 3.5, y: 6.5 },
    { x: 6.5, y: 15.8 },
    { x: 14.5, y: 15.8 },
    { x: 24.0, y: 15.8 },
  ],
  cashSpots: [
    { x: 5.8, y: 3.8, risk: 'high', roomId: 'jewelry' },
    { x: 2.8, y: 4.1, risk: 'high', roomId: 'jewelry' },
    { x: 14.5, y: 3.5, risk: 'low', roomId: 'food-court' },
    { x: 19.5, y: 3.5, risk: 'low', roomId: 'food-court' },
    { x: 25.5, y: 4.1, risk: 'high', roomId: 'tech-store' },
    { x: 10.0, y: 9.5, risk: 'medium', roomId: 'atrium' },
    { x: 19.8, y: 9.5, risk: 'medium', roomId: 'atrium' },
    { x: 6.2, y: 15.6, risk: 'high', roomId: 'mall-sec' },
    { x: 14.5, y: 15.8, risk: 'low', roomId: 'plaza' },
    { x: 23.5, y: 15.8, risk: 'medium', roomId: 'stockroom' },
    { x: 26.2, y: 16.2, risk: 'medium', roomId: 'stockroom' },
    { x: 3.2, y: 9.5, risk: 'low', roomId: 'atrium' },
  ],
  lanternTiles: [
    { x: 13, y: 17.8 },
    { x: 16, y: 17.8 },
  ],
};

const MAPS: Record<MapId, MapDefinition> = {
  'luxury-mansion': buildMap(LUXURY_MANSION_BP),
  'secret-bank': buildMap(SECRET_BANK_BP),
  'museum-heist': buildMap(MUSEUM_HEIST_BP),
  'midnight-mall': buildMap(MIDNIGHT_MALL_BP),
};

export const MAP_LIST: MapDefinition[] = [
  MAPS['luxury-mansion'],
  MAPS['secret-bank'],
  MAPS['museum-heist'],
  MAPS['midnight-mall'],
];

export function getMapById(id: MapId): MapDefinition {
  return MAPS[id] ?? MAPS['luxury-mansion'];
}

export function isTileWalkable(map: MapDefinition, col: number, row: number): boolean {
  if (row < 0 || row >= map.rows || col < 0 || col >= map.cols) return false;
  const tile = map.grid[row][col];
  return tile === 'floor' || tile === 'secret';
}

export function isTileOpaque(map: MapDefinition, col: number, row: number): boolean {
  if (row < 0 || row >= map.rows || col < 0 || col >= map.cols) return true;
  const tile = map.grid[row][col];
  return tile === 'wall' || tile === 'garden';
}

/**
 * Validates that every police spawn, thief spawn, patrol waypoint, and cash spot
 * sits on a walkable tile and is mutually connected via BFS.
 */
export function validateMapConnectivity(map: MapDefinition): {
  valid: boolean;
  unreachable: string[];
} {
  const start = map.policeSpawns[0];
  const startCol = Math.floor(start.x);
  const startRow = Math.floor(start.y);
  const unreachable: string[] = [];

  if (!isTileWalkable(map, startCol, startRow)) {
    return { valid: false, unreachable: [`policeSpawn0(${startCol},${startRow})`] };
  }

  const visited = new Set<string>();
  const queue: [number, number][] = [[startCol, startRow]];
  visited.add(`${startCol},${startRow}`);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const [c, r] = queue.shift()!;
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      const key = `${nc},${nr}`;
      if (!visited.has(key) && isTileWalkable(map, nc, nr)) {
        visited.add(key);
        queue.push([nc, nr]);
      }
    }
  }

  map.policeSpawns.forEach((p, i) => {
    const k = `${Math.floor(p.x)},${Math.floor(p.y)}`;
    if (!visited.has(k)) unreachable.push(`policeSpawn[${i}](${k})`);
  });

  map.thiefSpawns.forEach((p, i) => {
    const k = `${Math.floor(p.x)},${Math.floor(p.y)}`;
    if (!visited.has(k)) unreachable.push(`thiefSpawn[${i}](${k})`);
  });

  map.cashSpots.forEach((spot, i) => {
    const k = `${Math.floor(spot.x)},${Math.floor(spot.y)}`;
    if (!visited.has(k)) unreachable.push(`cashSpot[${i}](${k})`);
  });

  map.patrolWaypoints.forEach((p, i) => {
    const k = `${Math.floor(p.x)},${Math.floor(p.y)}`;
    if (!visited.has(k)) unreachable.push(`patrol[${i}](${k})`);
  });

  return { valid: unreachable.length === 0, unreachable };
}
