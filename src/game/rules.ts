import { isPositionClear } from './collision.ts';
import { getNavGrid } from './pathfinding.ts';
import type {
  CashItem,
  CashKind,
  Difficulty,
  GameMode,
  LeaderboardEntry,
  LobbyPlayer,
  MapDefinition,
  MatchResultSummary,
  PlayerCustomization,
  PlayerEntity,
  Role,
  UserProfile,
  UserSettings,
} from './types.ts';

export const MATCH_DURATION_SEC = 120;
export const COUNTDOWN_DURATION_SEC = 3;

// Movement speeds (px/sec) — Police slightly faster base speed than Thief to balance fog-of-war
export const POLICE_BASE_SPEED = 178;
export const THIEF_BASE_SPEED = 166;
export const THIEF_SNEAK_SPEED = 98;
export const SPRINT_MULTIPLIER = 1.48;

// Ability durations & cooldowns (seconds)
export const POLICE_SPRINT_DURATION = 2.5;
export const POLICE_SPRINT_COOLDOWN = 8.0;
export const POLICE_SCAN_DURATION = 3.0;
export const POLICE_SCAN_COOLDOWN = 20.0;
export const POLICE_CAPTURE_RANGE = 54;
export const POLICE_CAPTURE_COOLDOWN = 0.7;

export const THIEF_SPRINT_DURATION = 2.2;
export const THIEF_SPRINT_COOLDOWN = 9.0;
export const THIEF_DECOY_COOLDOWN = 14.0;
export const THIEF_DECOY_DURATION = 5.5;

export const FOOTPRINT_LIFETIME = 7.5;
export const COLLECTION_CLUE_LIFETIME = 11.0;
export const CASH_PICKUP_RADIUS = 30;
export const PLAYER_RADIUS = 16;

export const CASH_VALUES: Record<CashKind, number> = {
  small: 100,
  medium: 250,
  large: 500,
  'gold-bar': 1000,
  diamond: 2500,
};

export const CASH_LABELS: Record<CashKind, string> = {
  small: 'Cash Stack',
  medium: 'Cash Bundle',
  large: 'Vault Bundle',
  'gold-bar': 'Gold Bar',
  diamond: 'Rare Diamond',
};

export interface CosmeticItem {
  id: string;
  category: 'policeSkin' | 'thiefSkin' | 'flashlightStyle' | 'bagStyle';
  value: string;
  name: string;
  description: string;
  cost: number;
  previewPrimary: string;
  previewSecondary: string;
}

export const COSMETIC_CATALOG: CosmeticItem[] = [
  {
    id: 'police-classic-blue',
    category: 'policeSkin',
    value: 'classic-blue',
    name: 'Metro Officer',
    description: 'Classic cobalt uniform with gold precinct badge',
    cost: 0,
    previewPrimary: '#2563eb',
    previewSecondary: '#fbbf24',
  },
  {
    id: 'police-midnight-swat',
    category: 'policeSkin',
    value: 'midnight-swat',
    name: 'Midnight SWAT',
    description: 'Stealth tactical navy vest with cyan trim',
    cost: 350,
    previewPrimary: '#1e293b',
    previewSecondary: '#38bdf8',
  },
  {
    id: 'police-gold-captain',
    category: 'policeSkin',
    value: 'gold-captain',
    name: 'Gold Captain',
    description: 'Ceremonial navy uniform with gilded shoulder braids',
    cost: 750,
    previewPrimary: '#1d4ed8',
    previewSecondary: '#f59e0b',
  },
  {
    id: 'police-crimson-chief',
    category: 'policeSkin',
    value: 'crimson-chief',
    name: 'Detective Chief',
    description: 'Burgundy trench overcoat with brass shield',
    cost: 1200,
    previewPrimary: '#991b1b',
    previewSecondary: '#fde047',
  },
  {
    id: 'thief-classic-stripe',
    category: 'thiefSkin',
    value: 'classic-stripe',
    name: 'Classic Burglar',
    description: 'Iconic black-and-white stripes with knit beanie',
    cost: 0,
    previewPrimary: '#18181b',
    previewSecondary: '#f8fafc',
  },
  {
    id: 'thief-shadow-ninja',
    category: 'thiefSkin',
    value: 'shadow-ninja',
    name: 'Shadow Shinobi',
    description: 'Charcoal stealth wraps with crimson headband',
    cost: 400,
    previewPrimary: '#0f172a',
    previewSecondary: '#ef4444',
  },
  {
    id: 'thief-royal-phantom',
    category: 'thiefSkin',
    value: 'royal-phantom',
    name: 'Velvet Phantom',
    description: 'Deep violet heist jacket with silver domino mask',
    cost: 800,
    previewPrimary: '#581c87',
    previewSecondary: '#e2e8f0',
  },
  {
    id: 'thief-neon-bandit',
    category: 'thiefSkin',
    value: 'neon-bandit',
    name: 'Emerald Rogue',
    description: 'Forest stealth suit with gilded thief crest',
    cost: 1100,
    previewPrimary: '#065f46',
    previewSecondary: '#34d399',
  },
  {
    id: 'flash-warm-beam',
    category: 'flashlightStyle',
    value: 'warm-beam',
    name: 'Halogen Beam',
    description: 'Classic warm yellow-white patrol beam',
    cost: 0,
    previewPrimary: '#fef08a',
    previewSecondary: '#f59e0b',
  },
  {
    id: 'flash-arctic-beam',
    category: 'flashlightStyle',
    value: 'arctic-beam',
    name: 'Tactical LED',
    description: 'Crisp ice-white spotlight tint (cosmetic only)',
    cost: 300,
    previewPrimary: '#e0f2fe',
    previewSecondary: '#38bdf8',
  },
  {
    id: 'flash-amber-gold',
    category: 'flashlightStyle',
    value: 'amber-gold',
    name: 'Vintage Amber',
    description: 'Warm golden lantern glow (cosmetic only)',
    cost: 550,
    previewPrimary: '#fde68a',
    previewSecondary: '#ea580c',
  },
  {
    id: 'bag-canvas-sack',
    category: 'bagStyle',
    value: 'canvas-sack',
    name: 'Canvas Loot Sack',
    description: 'Classic stitched heist sack',
    cost: 0,
    previewPrimary: '#a16207',
    previewSecondary: '#fef3c7',
  },
  {
    id: 'bag-gold-duffel',
    category: 'bagStyle',
    value: 'gold-duffel',
    name: 'Golden Duffel',
    description: 'Luxury stitched golden vault bag',
    cost: 450,
    previewPrimary: '#d97706',
    previewSecondary: '#fde047',
  },
  {
    id: 'bag-emerald-pack',
    category: 'bagStyle',
    value: 'emerald-pack',
    name: 'Emerald Pack',
    description: 'Sleek emerald heist backpack',
    cost: 650,
    previewPrimary: '#059669',
    previewSecondary: '#a7f3d0',
  },
];

export const DEFAULT_CUSTOMIZATION: PlayerCustomization = {
  policeSkin: 'classic-blue',
  thiefSkin: 'classic-stripe',
  flashlightStyle: 'warm-beam',
  bagStyle: 'canvas-sack',
};

export const DEFAULT_SETTINGS: UserSettings = {
  musicVolume: 0.45,
  sfxVolume: 0.75,
  muted: false,
  graphicsQuality: 'high',
  joystickMode: 'auto',
  showControlsHint: true,
};

export const DEFAULT_PROFILE: UserProfile = {
  playerName: 'AgentShadow',
  coins: 500,
  xp: 240,
  level: 2,
  bestThiefScore: 0,
  totalCaptures: 0,
  matchesWon: 0,
  matchesPlayed: 0,
  unlockedSkins: [
    'police-classic-blue',
    'thief-classic-stripe',
    'flash-warm-beam',
    'bag-canvas-sack',
  ],
  customization: { ...DEFAULT_CUSTOMIZATION },
};

export const SEED_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    name: 'VelvetFox',
    role: 'thief',
    mode: 'classic-1v1',
    score: 5750,
    captures: 0,
    survivalTime: 120,
    mapId: 'luxury-mansion',
    date: '2026-12-10',
  },
  {
    id: 'seed-2',
    name: 'CaptVance',
    role: 'police',
    mode: 'cash-rush',
    score: 4200,
    captures: 4,
    survivalTime: 84,
    mapId: 'secret-bank',
    date: '2026-12-11',
  },
  {
    id: 'seed-3',
    name: 'SilkMask',
    role: 'thief',
    mode: 'cash-rush',
    score: 4850,
    captures: 0,
    survivalTime: 120,
    mapId: 'museum-heist',
    date: '2026-12-11',
  },
  {
    id: 'seed-4',
    name: 'OfficerK',
    role: 'police',
    mode: 'classic-1v1',
    score: 2600,
    captures: 1,
    survivalTime: 47,
    mapId: 'luxury-mansion',
    date: '2026-12-12',
  },
  {
    id: 'seed-5',
    name: 'NightProwler',
    role: 'thief',
    mode: 'team-heist',
    score: 6100,
    captures: 0,
    survivalTime: 120,
    mapId: 'midnight-mall',
    date: '2026-12-12',
  },
  {
    id: 'seed-6',
    name: 'ChiefMiller',
    role: 'police',
    mode: 'team-heist',
    score: 3900,
    captures: 3,
    survivalTime: 102,
    mapId: 'luxury-mansion',
    date: '2026-12-13',
  },
];

/**
 * Deterministic seeded PRNG (Mulberry32) so matches and unit tests can be reproducible
 * while live matches vary cash placements every match.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMatchSeed(): number {
  return ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
}

const HIGH_RISK_ROOM_RE = /vault|security|crown|rotunda|jewelry|tech|safe|treasury|director|office/i;

/**
 * Generates genuinely randomized cash items across ALL reachable clear interior floor tiles
 * for every match. Places high-value Rare Diamond ($2,500) and Gold Bars ($1,000) in riskier
 * rooms (vaults, security rooms, or deep rooms farther from thief spawns) while scattering
 * regular bundles across random rooms & corridors with spacing and clearance guarantees.
 */
export function spawnCashForMatch(
  map: MapDefinition,
  mode: GameMode,
  seed: number = generateMatchSeed(),
): CashItem[] {
  const rng = createRng(seed);
  const ts = map.tileSize;
  const nav = getNavGrid(map);

  const shuffle = <T,>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  // BFS from first police spawn to collect every reachable walkable interior tile
  const startSpot = map.policeSpawns[0] ?? { x: 2.5, y: 2.5 };
  const startCol = Math.max(0, Math.min(map.cols - 1, Math.floor(startSpot.x)));
  const startRow = Math.max(0, Math.min(map.rows - 1, Math.floor(startSpot.y)));
  const visited = new Uint8Array(map.cols * map.rows);
  const queue: number[] = [];

  const startIdx = startRow * map.cols + startCol;
  if (nav[startIdx]) {
    visited[startIdx] = 1;
    queue.push(startIdx);
  }

  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  interface CandidateSpot {
    x: number;
    y: number;
    risk: 'high' | 'medium' | 'low';
    roomId: string;
  }

  const allSpawns = [...map.policeSpawns, ...map.thiefSpawns];
  const findRoomAt = (col: number, row: number) =>
    map.rooms.find(
      (rm) => col >= rm.x && col < rm.x + rm.w && row >= rm.y && row < rm.y + rm.h,
    );

  const candidates: CandidateSpot[] = [];

  while (head < queue.length) {
    const idx = queue[head++];
    const row = Math.floor(idx / map.cols);
    const col = idx % map.cols;

    for (const [dc, dr] of dirs) {
      const nc = col + dc;
      const nr = row + dr;
      if (nc < 0 || nc >= map.cols || nr < 0 || nr >= map.rows) continue;
      const nIdx = nr * map.cols + nc;
      if (visited[nIdx] || !nav[nIdx]) continue;
      visited[nIdx] = 1;
      queue.push(nIdx);
    }

    // Only spawn cash on interior floor tiles (not outdoor garden grass or hidden secret tunnels)
    if (map.grid[row]?.[col] !== 'floor') continue;

    // Keep cash away from immediate player spawn points so nobody spawns on instant cash
    const tileCenterX = (col + 0.5) * ts;
    const tileCenterY = (row + 0.5) * ts;
    const nearSpawn = allSpawns.some(
      (sp) => Math.hypot(sp.x * ts - tileCenterX, sp.y * ts - tileCenterY) < ts * 1.45,
    );
    if (nearSpawn) continue;

    // Try slight organic random jitter inside the tile first, falling back to exact tile center
    let wx = tileCenterX;
    let wy = tileCenterY;
    const jx = tileCenterX + (rng() - 0.5) * ts * 0.36;
    const jy = tileCenterY + (rng() - 0.5) * ts * 0.36;
    if (isPositionClear(map, jx, jy, 20)) {
      wx = jx;
      wy = jy;
    } else if (!isPositionClear(map, wx, wy, 20)) {
      continue;
    }

    const room = findRoomAt(col, row);
    const roomId = room?.id ?? 'corridor';
    const minPoliceDist = map.policeSpawns.reduce(
      (best, sp) => Math.min(best, Math.hypot(sp.x * ts - wx, sp.y * ts - wy)),
      Infinity,
    );
    const minThiefDist = map.thiefSpawns.reduce(
      (best, sp) => Math.min(best, Math.hypot(sp.x * ts - wx, sp.y * ts - wy)),
      Infinity,
    );

    let risk: 'high' | 'medium' | 'low' = 'low';
    if (
      (room && (HIGH_RISK_ROOM_RE.test(room.id) || HIGH_RISK_ROOM_RE.test(room.name))) ||
      (minPoliceDist < ts * 8.5 && minThiefDist > ts * 7.5)
    ) {
      risk = 'high';
    } else if (room && room.id !== 'hallway' && room.id !== 'corridor') {
      risk = 'medium';
    }

    candidates.push({ x: wx, y: wy, risk, roomId });
  }

  // Fallback to curated map spots if a custom/tiny map ever yielded too few candidates
  if (candidates.length < 10) {
    for (const sp of map.cashSpots) {
      candidates.push({
        x: sp.x * ts,
        y: sp.y * ts,
        risk: sp.risk,
        roomId: `spot-${sp.risk}`,
      });
    }
  }

  const highPool = shuffle(candidates.filter((c) => c.risk === 'high'));
  const medPool = shuffle(candidates.filter((c) => c.risk === 'medium'));
  const lowPool = shuffle(candidates.filter((c) => c.risk === 'low'));
  const fallbackPool = shuffle([...candidates]);

  const targetCount = mode === 'cash-rush' || mode === 'team-heist' ? 14 : 10;
  const items: CashItem[] = [];
  const usedRooms = new Map<string, number>();

  const pickFromPool = (pools: CandidateSpot[][], kind: CashKind, minSpacingPx: number): boolean => {
    for (const pool of pools) {
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[i];
        const tooClose = items.some(
          (existing) => Math.hypot(existing.x - cand.x, existing.y - cand.y) < minSpacingPx,
        );
        if (tooClose) continue;
        // Prefer spreading loot across different rooms when spacing is strict
        const roomCount = usedRooms.get(cand.roomId) ?? 0;
        if (minSpacingPx >= ts * 2.2 && roomCount >= 2 && cand.roomId !== 'corridor') continue;

        pool.splice(i, 1);
        usedRooms.set(cand.roomId, roomCount + 1);
        items.push({
          id: `cash-${items.length}-${Math.floor(rng() * 100000)}`,
          kind,
          value: CASH_VALUES[kind],
          x: cand.x,
          y: cand.y,
          collected: false,
        });
        return true;
      }
    }
    return false;
  };

  const placeWithRelaxedSpacing = (pools: CandidateSpot[][], kind: CashKind) => {
    if (pickFromPool(pools, kind, ts * 2.6)) return;
    if (pickFromPool(pools, kind, ts * 1.9)) return;
    pickFromPool([...pools, fallbackPool], kind, ts * 1.2);
  };

  // Build exact tiered loot roster: 1 Rare Diamond ($2,500), 2 Gold Bars ($1,000), plus varied bundles
  placeWithRelaxedSpacing([highPool, medPool, lowPool], 'diamond');
  placeWithRelaxedSpacing([highPool, medPool, lowPool], 'gold-bar');
  placeWithRelaxedSpacing([highPool, medPool, lowPool], 'gold-bar');

  const remainingSlots = Math.max(0, targetCount - items.length);
  for (let i = 0; i < remainingSlots; i++) {
    const r = rng();
    const kind: CashKind = i < 2 ? 'large' : r < 0.35 ? 'large' : r < 0.72 ? 'medium' : 'small';
    const preferredPools =
      kind === 'large'
        ? [medPool, highPool, lowPool]
        : kind === 'medium'
          ? [medPool, lowPool, highPool]
          : [lowPool, medPool, highPool];
    placeWithRelaxedSpacing(preferredPools, kind);
  }

  return items;
}

/**
 * Evaluates win/loss condition and produces full end-of-match summary with
 * rankings, tiebreakers, XP, and reward coins.
 */
export function evaluateMatchEnd(
  mode: GameMode,
  mapId: MapDefinition['id'],
  players: PlayerEntity[],
  cashItems: CashItem[],
  elapsedSec: number,
  matchDurationSec: number,
  forceTimeUp = false,
): MatchResultSummary | null {
  const thieves = players.filter((p) => p.role === 'thief');
  const police = players.filter((p) => p.role === 'police');
  const activeThieves = thieves.filter((t) => !t.captured);

  const allThievesCaptured = thieves.length > 0 && activeThieves.length === 0;
  const timeUp = forceTimeUp || elapsedSec >= matchDurationSec;

  if (!allThievesCaptured && !timeUp) {
    return null;
  }

  const remainingSec = Math.max(0, Math.round(matchDurationSec - elapsedSec));
  const totalCashAvailable = cashItems.reduce((sum, c) => sum + c.value, 0);
  const teamCashTotal = thieves.reduce((sum, t) => sum + t.cashCollected, 0);

  let winnerRole: Role = 'thief';
  let winnerPlayerId: string | undefined;
  let winnerName = 'Thieves';
  let reason = 'Survived until the timer ran out!';

  if (allThievesCaptured) {
    winnerRole = 'police';
    const topOfficer = [...police].sort((a, b) => b.capturesCount - a.capturesCount)[0];
    winnerPlayerId = topOfficer?.id;
    winnerName = police.length > 1 ? 'Police Squad' : (topOfficer?.name ?? 'Police');
    reason =
      thieves.length === 1
        ? `Captured the thief with ${remainingSec}s remaining!`
        : `Captured all ${thieves.length} thieves before time ran out!`;
  } else {
    winnerRole = 'thief';
    if (mode === 'team-heist') {
      winnerName = 'Heist Crew';
      winnerPlayerId = activeThieves[0]?.id;
      reason = `${activeThieves.length} thief${activeThieves.length > 1 ? 's' : ''} escaped with $${teamCashTotal.toLocaleString()}!`;
    } else {
      // Competitive tiebreaker: highest cash among UNCAPTURED thieves; ties broken by earliest lastScoreTime
      const rankedSurvivors = [...activeThieves].sort((a, b) => {
        if (b.cashCollected !== a.cashCollected) return b.cashCollected - a.cashCollected;
        return a.lastScoreTime - b.lastScoreTime;
      });
      const champ = rankedSurvivors[0];
      winnerPlayerId = champ?.id;
      winnerName = champ?.name ?? 'Thief';
      reason =
        thieves.length > 1
          ? `${winnerName} escaped with the top haul of $${(champ?.cashCollected ?? 0).toLocaleString()}!`
          : `Escaped the building with $${(champ?.cashCollected ?? 0).toLocaleString()}!`;
    }
  }

  // Rank all players cleanly
  const rankedPlayers = players
    .map((p) => {
      const survivalTime = p.captured
        ? Math.round(p.capturedAt ?? elapsedSec)
        : Math.round(Math.min(elapsedSec, matchDurationSec));

      const isWinner =
        p.role === winnerRole &&
        (mode === 'team-heist' ||
          p.role === 'police' ||
          p.id === winnerPlayerId ||
          (thieves.length === 1 && !p.captured));

      const baseXP = isWinner ? 180 : 75;
      const bonusXP =
        p.role === 'thief'
          ? Math.round(p.cashCollected / 40)
          : p.capturesCount * 90 + (allThievesCaptured ? remainingSec : 0);
      const xpEarned = baseXP + bonusXP;
      const coinsEarned = Math.round(xpEarned * 0.65) + (isWinner ? 75 : 20);

      return {
        id: p.id,
        name: p.name,
        role: p.role,
        isAI: p.isAI,
        captured: p.captured,
        cashCollected: p.cashCollected,
        bundlesCollected: p.bundlesCollected,
        capturesCount: p.capturesCount,
        survivalTime,
        rank: 1,
        xpEarned,
        coinsEarned,
        _sortScore:
          (isWinner ? 1_000_000 : 0) +
          (p.role === 'thief'
            ? (p.captured ? 0 : 100_000) + p.cashCollected - p.lastScoreTime * 0.01
            : p.capturesCount * 50_000 + remainingSec * 100),
      };
    })
    .sort((a, b) => b._sortScore - a._sortScore)
    .map(({ _sortScore: _unused, ...rest }, idx) => ({
      ...rest,
      rank: idx + 1,
    }));

  return {
    winnerRole,
    winnerPlayerId,
    winnerName,
    reason,
    durationSec: Math.round(Math.min(elapsedSec, matchDurationSec)),
    remainingSec,
    mode,
    mapId,
    players: rankedPlayers,
    teamCashTotal,
    totalCashAvailable,
  };
}

export function getDifficultyConfig(difficulty: Difficulty) {
  switch (difficulty) {
    case 'easy':
      return {
        reactionInterval: 0.42,
        speedFactor: 0.86,
        abilityChance: 0.35,
        clueMemorySec: 4.5,
      };
    case 'hard':
      return {
        reactionInterval: 0.14,
        speedFactor: 1.0,
        abilityChance: 0.9,
        clueMemorySec: 11.0,
      };
    case 'medium':
    default:
      return {
        reactionInterval: 0.25,
        speedFactor: 0.94,
        abilityChance: 0.65,
        clueMemorySec: 7.5,
      };
  }
}

export function getModePlayerSetup(mode: GameMode): {
  policeCount: number;
  thiefCount: number;
  label: string;
  description: string;
} {
  switch (mode) {
    case 'cash-rush':
      return {
        policeCount: 1,
        thiefCount: 4,
        label: 'Cash Rush',
        description: '1 Police vs 4 Thieves competing for the highest cash haul.',
      };
    case 'team-heist':
      return {
        policeCount: 2,
        thiefCount: 4,
        label: 'Team Heist',
        description: '2 Police Officers vs 4 Thieves sharing a combined crew score.',
      };
    case 'private-room':
      return {
        policeCount: 1,
        thiefCount: 1,
        label: 'Private Room',
        description: 'Invite friends with a unique 6-character room code.',
      };
    case 'offline-practice':
      return {
        policeCount: 1,
        thiefCount: 1,
        label: 'Offline Practice',
        description: 'Train solo against smart AI Police or AI Thieves anytime.',
      };
    case 'classic-1v1':
    default:
      return {
        policeCount: 1,
        thiefCount: 1,
        label: 'Classic 1v1',
        description: '1 Police Officer hunts 1 Master Thief in a tense 2-minute heist.',
      };
  }
}

export function isOneVsOneMode(mode: GameMode): boolean {
  const setup = getModePlayerSetup(mode);
  return setup.policeCount === 1 && setup.thiefCount === 1;
}

export function getOppositeRole(role: Role): Role {
  return role === 'police' ? 'thief' : 'police';
}

/**
 * Swaps each lobby player's role (police <-> thief) based on the actual role they played
 * in the completed 1v1 match so rematches cleanly alternate Thief and Police.
 */
export function swapLobbyRolesFromLastMatch(
  lobbyPlayers: Iterable<LobbyPlayer>,
  previousSimPlayers?: ReadonlyArray<{ id: string; role: Role }>,
): void {
  const prevRoleById = new Map<string, Role>();
  if (previousSimPlayers) {
    for (const p of previousSimPlayers) {
      prevRoleById.set(p.id, p.role);
    }
  }

  for (const player of lobbyPlayers) {
    const lastRole = prevRoleById.get(player.id);
    if (lastRole) {
      player.role = getOppositeRole(lastRole);
    } else if (player.role === 'police' || player.role === 'thief') {
      player.role = getOppositeRole(player.role);
    }
  }
}
