import assert from 'node:assert/strict';
import test from 'node:test';
import { hasLineOfSight, isPositionClear, moveWithCollisions } from './collision';
import { computeJoystickStep, detectControlScale } from './controls';
import { getMapById, MAP_LIST, validateMapConnectivity } from './maps';
import { findPath } from './pathfinding';
import {
  computeFlashlightPolygon,
  FLASHLIGHT_BASE_TILES,
  FLASHLIGHT_FOV_RAD,
  isTargetVisibleToPolice,
} from './raycast';
import {
  CASH_VALUES,
  DEFAULT_CUSTOMIZATION,
  evaluateMatchEnd,
  getOppositeRole,
  isOneVsOneMode,
  spawnCashForMatch,
  swapLobbyRolesFromLastMatch,
} from './rules';
import {
  createMatchSimulation,
  filterStateForViewer,
  stepMatchSimulation,
} from './simulation';
import type { LobbyPlayer, PlayerInputState } from './types';

test('all 4 heist maps pass full BFS connectivity validation (spawns, cash, patrol waypoints)', () => {
  for (const map of MAP_LIST) {
    const res = validateMapConnectivity(map);
    assert.equal(
      res.valid,
      true,
      `Map ${map.id} has unreachable spots: ${res.unreachable.join(', ')}`,
    );
    assert.ok(map.cashSpots.length >= 10, `Map ${map.id} should have >= 10 cash spots`);
  }
});

test('characters cannot walk through solid walls or furniture', () => {
  const map = getMapById('luxury-mansion');
  const ts = map.tileSize;
  // Open central corridor at col 14.5, row 7.5 — row 6 col 14 is solid wall '#'
  const startX = 14.5 * ts;
  const startY = 7.5 * ts;
  const res = moveWithCollisions(map, startX, startY, 0, -250, 16);
  // Row 6 bottom edge is at y = 7 * ts; circle radius is 16 -> res.y must be >= 7 * ts + 16
  assert.ok(res.y >= 7 * ts + 15.5, `Character penetrated wall! y=${res.y}, limit=${7 * ts + 16}`);
});

test('flashlight raycasting blocks cleanly on walls and never reveals hidden thief behind wall', () => {
  const map = getMapById('luxury-mansion');
  const ts = map.tileSize;
  // Police in corridor at row 7, facing straight UP toward living room wall at row 6 (col 2 is '#')
  const policeX = 2.5 * ts;
  const policeY = 7.5 * ts;
  const facingUp = -Math.PI / 2;
  const range = FLASHLIGHT_BASE_TILES * ts;

  // Target in Living Room directly behind solid wall at col 2, row 5
  const hiddenThiefX = 2.5 * ts;
  const hiddenThiefY = 5.2 * ts;

  assert.equal(
    hasLineOfSight(map, policeX, policeY, hiddenThiefX, hiddenThiefY, true),
    false,
    'Line of sight should be blocked by wall between row 7 and row 5',
  );
  assert.equal(
    isTargetVisibleToPolice(
      map,
      policeX,
      policeY,
      facingUp,
      range,
      hiddenThiefX,
      hiddenThiefY,
      16,
      FLASHLIGHT_FOV_RAD,
    ),
    false,
    'Thief behind a solid wall must NEVER be visible to police flashlight',
  );

  // Flashlight polygon rays pointing up must stop at wall y = 7 * ts
  const poly = computeFlashlightPolygon(map, policeX, policeY, facingUp, FLASHLIGHT_FOV_RAD, range, 36);
  const centerRay = poly[1 + 18];
  assert.ok(
    centerRay.y >= 7 * ts - 1,
    `Center ray bled through wall! y=${centerRay.y}, wallEdge=${7 * ts}`,
  );
});

test('flashlight reveals thief in clear open corridor inside 75-deg cone and hides thief behind back', () => {
  const map = getMapById('luxury-mansion');
  const ts = map.tileSize;
  // Wide horizontal main corridor is row 7 (cols 2..29 all open)
  const policeX = 12.5 * ts;
  const policeY = 7.5 * ts;
  const facingRight = 0;
  const range = FLASHLIGHT_BASE_TILES * ts;

  // Thief 3 tiles ahead to the right in same open corridor -> VISIBLE
  assert.equal(
    isTargetVisibleToPolice(map, policeX, policeY, facingRight, range, 15.5 * ts, 7.5 * ts),
    true,
  );

  // Thief 3 tiles behind to the left -> HIDDEN
  assert.equal(
    isTargetVisibleToPolice(map, policeX, policeY, facingRight, range, 9.5 * ts, 7.5 * ts),
    false,
  );
});

test('server-side visibility filter strips hidden thief from Police network state', () => {
  const sim = createMatchSimulation({
    mode: 'classic-1v1',
    mapId: 'luxury-mansion',
    difficulty: 'medium',
    skipCountdown: true,
    players: [
      { id: 'cop-1', name: 'Officer', role: 'police', isAI: false },
      { id: 'thief-1', name: 'Shadow', role: 'thief', isAI: false },
    ],
  });

  // Put thief far away in living room behind walls
  const ts = sim.map.tileSize;
  sim.state.players[0].x = 15.5 * ts;
  sim.state.players[0].y = 13.5 * ts;
  sim.state.players[0].facing = Math.PI / 2; // facing down
  sim.state.players[1].x = 3.5 * ts;
  sim.state.players[1].y = 3.5 * ts;

  const policeView = filterStateForViewer(sim.state, sim.map, 'cop-1');
  assert.equal(
    policeView.players.some((p) => p.id === 'thief-1'),
    false,
    'Hidden thief must be omitted from Police viewer state',
  );

  const thiefView = filterStateForViewer(sim.state, sim.map, 'thief-1');
  assert.equal(
    thiefView.players.some((p) => p.id === 'cop-1'),
    true,
    'Thief must always see Police officer location',
  );
});

test('A* pathfinding routes around walls across the mansion', () => {
  const map = getMapById('luxury-mansion');
  const ts = map.tileSize;
  const path = findPath(map, 4.5 * ts, 4.5 * ts, 26.5 * ts, 16.5 * ts);
  assert.ok(path.length > 5, 'A* should return multi-step path across mansion');
  const last = path[path.length - 1];
  assert.ok(Math.hypot(last.x - 26.5 * ts, last.y - 16.5 * ts) < 10);
});

test('cash collection increments score, creates police clue, and never respawns', () => {
  const sim = createMatchSimulation({
    mode: 'classic-1v1',
    mapId: 'luxury-mansion',
    difficulty: 'easy',
    skipCountdown: true,
    seed: 42,
    players: [
      { id: 'cop-1', name: 'Officer', role: 'police', isAI: false },
      { id: 'thief-1', name: 'Shadow', role: 'thief', isAI: false },
    ],
  });

  const targetCash = sim.state.cashItems[0];
  const thief = sim.state.players[1];
  thief.x = targetCash.x;
  thief.y = targetCash.y;

  const inputs = new Map<string, PlayerInputState>();
  stepMatchSimulation(sim, 0.016, inputs);

  assert.equal(targetCash.collected, true);
  assert.equal(thief.cashCollected, targetCash.value);
  assert.equal(sim.state.collectionClues.length, 1);

  // Step again on same spot — must NOT double-collect or respawn
  stepMatchSimulation(sim, 0.016, inputs);
  assert.equal(thief.cashCollected, targetCash.value);

  // Verify tiered values exist in spawnCashForMatch
  const items = spawnCashForMatch(sim.map, 'classic-1v1', 99);
  assert.ok(items.some((i) => i.value === CASH_VALUES.diamond));
  assert.ok(items.some((i) => i.value === CASH_VALUES['gold-bar']));
});

test('Cash Rush tiebreaker awards victory to uncaptured thief who reached tied cash score first', () => {
  const sim = createMatchSimulation({
    mode: 'cash-rush',
    mapId: 'luxury-mansion',
    difficulty: 'medium',
    skipCountdown: true,
    players: [
      { id: 'cop-1', name: 'Officer', role: 'police', isAI: false },
      { id: 'thief-a', name: 'Alpha', role: 'thief', isAI: false },
      { id: 'thief-b', name: 'Beta', role: 'thief', isAI: false },
      { id: 'thief-c', name: 'Gamma', role: 'thief', isAI: false },
    ],
  });

  // Gamma has more cash but was captured (cannot win!)
  sim.state.players[3].cashCollected = 3000;
  sim.state.players[3].captured = true;

  // Alpha and Beta tied at $1,500, Beta reached it earlier at t=40s vs Alpha at t=75s
  sim.state.players[1].cashCollected = 1500;
  sim.state.players[1].lastScoreTime = 75;
  sim.state.players[2].cashCollected = 1500;
  sim.state.players[2].lastScoreTime = 40;

  const result = evaluateMatchEnd(
    'cash-rush',
    'luxury-mansion',
    sim.state.players,
    sim.state.cashItems,
    120,
    120,
    true,
  );

  assert.ok(result);
  assert.equal(result.winnerRole, 'thief');
  assert.equal(result.winnerPlayerId, 'thief-b');
});

test('Police capture ends Classic 1v1 immediately with Police victory', () => {
  const sim = createMatchSimulation({
    mode: 'classic-1v1',
    mapId: 'luxury-mansion',
    difficulty: 'medium',
    skipCountdown: true,
    players: [
      { id: 'cop-1', name: 'Officer', role: 'police', isAI: false },
      { id: 'thief-1', name: 'Shadow', role: 'thief', isAI: false },
    ],
  });

  const ts = sim.map.tileSize;
  // Place in open central corridor 36px apart
  sim.state.players[0].x = 12 * ts;
  sim.state.players[0].y = 7.5 * ts;
  sim.state.players[1].x = 12 * ts + 36;
  sim.state.players[1].y = 7.5 * ts;

  const inputs = new Map<string, PlayerInputState>([
    [
      'cop-1',
      {
        moveX: 1,
        moveY: 0,
        sprintPressed: false,
        secondaryPressed: false,
        actionPressed: true,
      },
    ],
  ]);

  stepMatchSimulation(sim, 0.016, inputs);
  assert.equal(sim.state.players[1].captured, true);
  assert.equal(sim.state.phase, 'ended');
  assert.equal(sim.state.result?.winnerRole, 'police');
});

test('cash spawns at distinct valid reachable non-overlapping random locations every match across all 4 maps', () => {
  for (const map of MAP_LIST) {
    const matchA = spawnCashForMatch(map, 'classic-1v1', 10101);
    const matchB = spawnCashForMatch(map, 'classic-1v1', 90909);

    assert.equal(matchA.length, 10, `${map.id} classic-1v1 should spawn 10 cash bundles`);
    assert.equal(matchB.length, 10, `${map.id} classic-1v1 should spawn 10 cash bundles`);

    // Must include 1 diamond and 2 gold bars
    assert.equal(matchA.filter((c) => c.kind === 'diamond').length, 1);
    assert.equal(matchA.filter((c) => c.kind === 'gold-bar').length, 2);

    // Every single cash position must be clear of walls/furniture and reachable from police spawn
    const spawn = map.policeSpawns[0];
    const sx = spawn.x * map.tileSize;
    const sy = spawn.y * map.tileSize;

    for (const item of [...matchA, ...matchB]) {
      assert.equal(
        isPositionClear(map, item.x, item.y, 18),
        true,
        `${map.id} cash (${item.x.toFixed(1)}, ${item.y.toFixed(1)}) overlaps wall or furniture`,
      );
      const path = findPath(map, sx, sy, item.x, item.y);
      assert.ok(path.length > 0, `${map.id} cash at (${item.x}, ${item.y}) is unreachable`);
    }

    // Verify pairwise spacing so bundles never stack on top of each other
    for (let i = 0; i < matchA.length; i++) {
      for (let j = i + 1; j < matchA.length; j++) {
        const d = Math.hypot(matchA[i].x - matchA[j].x, matchA[i].y - matchA[j].y);
        assert.ok(d >= map.tileSize * 1.1, `${map.id} cash bundles stacked too close: ${d}px`);
      }
    }

    // Verify different seeds produce genuinely different placements
    const sigA = matchA.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`).sort().join('|');
    const sigB = matchB.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`).sort().join('|');
    assert.notEqual(sigA, sigB, `${map.id} produced identical cash placements across different seeds`);
  }
});

test('1v1 rematch swaps Thief to Police and Police to Thief including auto-assigned players', () => {
  assert.equal(isOneVsOneMode('classic-1v1'), true);
  assert.equal(isOneVsOneMode('offline-practice'), true);
  assert.equal(isOneVsOneMode('private-room'), true);
  assert.equal(isOneVsOneMode('cash-rush'), false);
  assert.equal(isOneVsOneMode('team-heist'), false);

  assert.equal(getOppositeRole('police'), 'thief');
  assert.equal(getOppositeRole('thief'), 'police');

  const lobbyPlayers: LobbyPlayer[] = [
    {
      id: 'p1',
      name: 'Host',
      role: 'auto',
      ready: true,
      isHost: true,
      customization: { ...DEFAULT_CUSTOMIZATION },
    },
    {
      id: 'p2',
      name: 'Guest',
      role: 'auto',
      ready: true,
      isHost: false,
      customization: { ...DEFAULT_CUSTOMIZATION },
    },
  ];

  // Match 1 actual roles: p1 played Police, p2 played Thief
  swapLobbyRolesFromLastMatch(lobbyPlayers, [
    { id: 'p1', role: 'police' },
    { id: 'p2', role: 'thief' },
  ]);
  assert.equal(lobbyPlayers[0].role, 'thief', 'Police player must become Thief on rematch');
  assert.equal(lobbyPlayers[1].role, 'police', 'Thief player must become Police on rematch');

  // Match 2 rematch swaps back again
  swapLobbyRolesFromLastMatch(lobbyPlayers, [
    { id: 'p1', role: 'thief' },
    { id: 'p2', role: 'police' },
  ]);
  assert.equal(lobbyPlayers[0].role, 'police');
  assert.equal(lobbyPlayers[1].role, 'thief');
});

test('touch control presets classify phones, tablets, and desktop accurately and joystick soft-leash works', () => {
  assert.equal(detectControlScale(390, 844, true), 'mobile-portrait');
  assert.equal(detectControlScale(844, 390, true), 'mobile-landscape');
  assert.equal(detectControlScale(768, 1024, true), 'tablet-portrait');
  assert.equal(detectControlScale(1024, 768, true), 'tablet-landscape');
  assert.equal(detectControlScale(1366, 1024, true), 'tablet-landscape');
  assert.equal(detectControlScale(1440, 900, false), 'desktop');

  const bounds = { minX: 60, maxX: 300, minY: 400, maxY: 800 };

  // Within deadzone -> zero movement
  const dead = computeJoystickStep(120, 650, 122, 651, 44, bounds);
  assert.equal(dead.moveX, 0);
  assert.equal(dead.moveY, 0);

  // Beyond soft leash -> origin smoothly follows toward thumb while staying clamped inside bounds
  const pulled = computeJoystickStep(120, 650, 220, 650, 44, bounds);
  assert.ok(pulled.originX > 120, 'Soft leash should pull origin toward far drag');
  assert.ok(pulled.originX <= bounds.maxX);
  assert.equal(pulled.magnitude, 1);
  assert.ok(pulled.moveX > 0.99);
});
