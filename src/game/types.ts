export type Role = 'police' | 'thief';

export type GameMode =
  | 'classic-1v1'
  | 'cash-rush'
  | 'team-heist'
  | 'offline-practice'
  | 'private-room';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type MapId =
  | 'luxury-mansion'
  | 'secret-bank'
  | 'museum-heist'
  | 'midnight-mall';

export type ScreenId =
  | 'splash'
  | 'main-menu'
  | 'play-menu'
  | 'role-select'
  | 'mode-select'
  | 'map-select'
  | 'matchmaking'
  | 'create-room'
  | 'join-room'
  | 'lobby'
  | 'countdown'
  | 'gameplay'
  | 'results'
  | 'leaderboard'
  | 'customize'
  | 'settings'
  | 'tutorial';

export type TileKind = 'garden' | 'wall' | 'floor' | 'secret';

export type RoomFloorStyle =
  | 'corridor'
  | 'living'
  | 'office'
  | 'kitchen'
  | 'library'
  | 'bedroom-blue'
  | 'bedroom-pink'
  | 'bathroom'
  | 'vault'
  | 'storage'
  | 'security'
  | 'dining'
  | 'secret'
  | 'marble'
  | 'gallery'
  | 'atrium';

export type FurnitureKind =
  | 'sofa-red'
  | 'armchair-red'
  | 'armchair-blue'
  | 'coffee-table'
  | 'tv-stand'
  | 'desk-exec'
  | 'chair-office'
  | 'bookshelf'
  | 'globe'
  | 'bed-blue'
  | 'bed-pink'
  | 'nightstand'
  | 'wardrobe'
  | 'fridge'
  | 'counter-sink'
  | 'stove'
  | 'dining-table'
  | 'toilet'
  | 'shower'
  | 'bath-sink'
  | 'vault-safe'
  | 'gold-shelf'
  | 'crate-stack'
  | 'filing-cabinet'
  | 'plant'
  | 'lamp'
  | 'security-desk'
  | 'display-case'
  | 'statue'
  | 'bench'
  | 'counter-shop'
  | 'lantern';

export type CashKind = 'small' | 'medium' | 'large' | 'gold-bar' | 'diamond';

export interface Vec2 {
  x: number;
  y: number;
}

export interface RoomZone {
  id: string;
  name: string;
  x: number; // tile col
  y: number; // tile row
  w: number; // tiles
  h: number; // tiles
  floor: RoomFloorStyle;
  rugColor?: string;
}

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  x: number; // world px (top-left)
  y: number; // world px (top-left)
  w: number;
  h: number;
  solid: boolean;
  blocksLight: boolean;
  rotation?: number; // radians
}

export interface CashSpawnSpot {
  x: number; // tile col (float center)
  y: number; // tile row (float center)
  risk: 'low' | 'medium' | 'high';
  roomId: string;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  themeColor: string;
  difficultyLabel: string;
  tileSize: number;
  cols: number;
  rows: number;
  grid: TileKind[][]; // [row][col]
  rooms: RoomZone[];
  furniture: FurnitureItem[];
  policeSpawns: Vec2[]; // tile coords
  thiefSpawns: Vec2[]; // tile coords
  patrolWaypoints: Vec2[]; // tile coords
  cashSpots: CashSpawnSpot[];
  lanterns: Vec2[]; // world px
  secretPassages: { x: number; y: number; w: number; h: number }[];
}

export interface CashItem {
  id: string;
  kind: CashKind;
  value: number;
  x: number; // world px
  y: number; // world px
  collected: boolean;
  collectedAt?: number;
  collectedBy?: string;
}

export interface FootprintClue {
  id: string;
  x: number;
  y: number;
  angle: number;
  createdAt: number; // match elapsed sec
  expiresAt: number;
  ownerId: string;
  side: 'left' | 'right';
}

export interface CollectionClue {
  id: string;
  x: number;
  y: number;
  value: number;
  kind: CashKind;
  createdAt: number;
  expiresAt: number;
}

export interface DecoyPing {
  id: string;
  x: number;
  y: number;
  ownerId: string;
  createdAt: number;
  expiresAt: number;
}

export type PlayerAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'sneak'
  | 'capture'
  | 'caught'
  | 'victory'
  | 'defeat';

export interface PlayerCustomization {
  policeSkin: 'classic-blue' | 'midnight-swat' | 'gold-captain' | 'crimson-chief';
  thiefSkin: 'classic-stripe' | 'shadow-ninja' | 'royal-phantom' | 'neon-bandit';
  flashlightStyle: 'warm-beam' | 'arctic-beam' | 'amber-gold';
  bagStyle: 'canvas-sack' | 'gold-duffel' | 'emerald-pack';
}

export interface AbilityState {
  sprintActiveUntil: number;
  sprintCooldownUntil: number;
  scanActiveUntil: number; // police only
  scanCooldownUntil: number;
  captureCooldownUntil: number; // police only
  sneaking: boolean; // thief only
  decoyCooldownUntil: number; // thief only
}

export interface PlayerInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1
  sprintPressed: boolean;
  secondaryPressed: boolean; // Scan (police) or Sneak toggle (thief)
  actionPressed: boolean; // Capture (police) or Decoy (thief)
}

export interface PlayerEntity {
  id: string;
  name: string;
  role: Role;
  isAI: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // radians
  speed: number;
  radius: number;
  captured: boolean;
  capturedAt?: number;
  capturedBy?: string;
  cashCollected: number;
  bundlesCollected: number;
  lastScoreTime: number;
  capturesCount: number;
  animState: PlayerAnimState;
  walkCycle: number;
  squashX: number;
  squashY: number;
  alertTimer: number;
  abilities: AbilityState;
  customization: PlayerCustomization;
  // Optional AI patrol preview (only sent/shown for AI police to Thief)
  aiPathPreview?: Vec2[];
  // Recent trail for human police direction cue
  recentTrail?: Vec2[];
}

export type SimPhase = 'countdown' | 'playing' | 'ended';

export interface FloatingTextEvent {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  createdAt: number;
}

export interface GameEvent {
  type:
    | 'cash-collected'
    | 'capture'
    | 'decoy'
    | 'sprint'
    | 'scan'
    | 'countdown-tick'
    | 'match-start'
    | 'match-end'
    | 'clue-spotted';
  x: number;
  y: number;
  actorId?: string;
  value?: number;
  label?: string;
  timestamp: number;
}

export interface MatchResultSummary {
  winnerRole: Role;
  winnerPlayerId?: string;
  winnerName: string;
  reason: string;
  durationSec: number;
  remainingSec: number;
  mode: GameMode;
  mapId: MapId;
  players: {
    id: string;
    name: string;
    role: Role;
    isAI: boolean;
    captured: boolean;
    cashCollected: number;
    bundlesCollected: number;
    capturesCount: number;
    survivalTime: number;
    rank: number;
    xpEarned: number;
    coinsEarned: number;
  }[];
  teamCashTotal: number;
  totalCashAvailable: number;
}

export interface SimState {
  matchId: string;
  mode: GameMode;
  mapId: MapId;
  difficulty: Difficulty;
  phase: SimPhase;
  countdownRemaining: number; // 3 -> 0
  matchDuration: number; // 120
  timeRemaining: number; // 120 -> 0
  elapsed: number;
  players: PlayerEntity[];
  cashItems: CashItem[];
  footprints: FootprintClue[];
  collectionClues: CollectionClue[];
  decoys: DecoyPing[];
  events: GameEvent[];
  result: MatchResultSummary | null;
  hitstopTimer: number;
  isOnline: boolean;
}

export interface UserSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  graphicsQuality: 'low' | 'medium' | 'high';
  joystickMode: 'auto' | 'always' | 'off';
  showControlsHint: boolean;
}

export interface UserProfile {
  playerName: string;
  coins: number;
  xp: number;
  level: number;
  bestThiefScore: number;
  totalCaptures: number;
  matchesWon: number;
  matchesPlayed: number;
  unlockedSkins: string[];
  customization: PlayerCustomization;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  role: Role;
  mode: GameMode;
  score: number;
  captures: number;
  survivalTime: number;
  mapId: MapId;
  date: string;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  role: Role | 'auto';
  ready: boolean;
  isHost: boolean;
  isAI?: boolean;
  customization: PlayerCustomization;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  mode: GameMode;
  mapId: MapId;
  players: LobbyPlayer[];
  maxPlayers: number;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
}
