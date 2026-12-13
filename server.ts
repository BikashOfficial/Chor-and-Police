import express from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import {
  DEFAULT_CUSTOMIZATION,
  generateMatchSeed,
  getModePlayerSetup,
  isOneVsOneMode,
  SEED_LEADERBOARD,
  swapLobbyRolesFromLastMatch,
} from './src/game/rules.ts';
import {
  createMatchSimulation,
  filterStateForViewer,
  stepMatchSimulation,
  type MatchSimulation,
  type PlayerSpawnConfig,
} from './src/game/simulation.ts';
import type {
  GameMode,
  LeaderboardEntry,
  LobbyPlayer,
  MapId,
  PlayerCustomization,
  PlayerInputState,
  Role,
  RoomInfo,
} from './src/game/types.ts';

interface ServerRoom {
  code: string;
  hostId: string;
  mode: GameMode;
  mapId: MapId;
  maxPlayers: number;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  players: Map<string, LobbyPlayer>;
  sim: MatchSimulation | null;
  inputs: Map<string, PlayerInputState>;
  tickHandle: ReturnType<typeof setInterval> | null;
  lastTickMs: number;
}

interface MatchmakingEntry {
  socketId: string;
  name: string;
  preferredRole: Role | 'auto';
  mode: GameMode;
  mapId: MapId;
  customization: PlayerCustomization;
}

const rooms = new Map<string, ServerRoom>();
const socketToRoom = new Map<string, string>();
const matchmakingQueue: MatchmakingEntry[] = [];
const leaderboard: LeaderboardEntry[] = [...SEED_LEADERBOARD];

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `H${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

function serializeRoom(room: ServerRoom): RoomInfo {
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    players: Array.from(room.players.values()),
    maxPlayers: room.maxPlayers,
    status: room.status,
  };
}

function stopRoomTick(room: ServerRoom) {
  if (room.tickHandle) {
    clearInterval(room.tickHandle);
    room.tickHandle = null;
  }
}

function buildSpawnRoster(room: ServerRoom): PlayerSpawnConfig[] {
  const setup = getModePlayerSetup(room.mode);
  const humans = Array.from(room.players.values());
  const roster: PlayerSpawnConfig[] = [];

  let policeAssigned = 0;
  let thiefAssigned = 0;

  // Assign explicit role preferences first
  for (const h of humans) {
    if (h.role === 'police' && policeAssigned < setup.policeCount) {
      policeAssigned++;
      roster.push({
        id: h.id,
        name: h.name,
        role: 'police',
        isAI: false,
        customization: h.customization,
      });
    } else if (h.role === 'thief' && thiefAssigned < setup.thiefCount) {
      thiefAssigned++;
      roster.push({
        id: h.id,
        name: h.name,
        role: 'thief',
        isAI: false,
        customization: h.customization,
      });
    }
  }

  // Assign remaining 'auto' or overflow humans
  const assignedIds = new Set(roster.map((r) => r.id));
  for (const h of humans) {
    if (assignedIds.has(h.id)) continue;
    if (policeAssigned < setup.policeCount) {
      policeAssigned++;
      roster.push({
        id: h.id,
        name: h.name,
        role: 'police',
        isAI: false,
        customization: h.customization,
      });
    } else {
      thiefAssigned++;
      roster.push({
        id: h.id,
        name: h.name,
        role: 'thief',
        isAI: false,
        customization: h.customization,
      });
    }
  }

  // Fill any open slots with smart AI so matches always have proper teams
  const botPoliceNames = ['Officer Vance', 'Sgt. Cole'];
  const botThiefNames = ['Shadow Fox', 'Velvet Jack', 'Silk Crow', 'Sly Viper'];

  while (policeAssigned < setup.policeCount) {
    const idx = policeAssigned;
    policeAssigned++;
    roster.push({
      id: `ai-police-${idx}`,
      name: botPoliceNames[idx % botPoliceNames.length],
      role: 'police',
      isAI: true,
      customization: { ...DEFAULT_CUSTOMIZATION },
    });
  }

  while (thiefAssigned < setup.thiefCount) {
    const idx = thiefAssigned;
    thiefAssigned++;
    roster.push({
      id: `ai-thief-${idx}`,
      name: botThiefNames[idx % botThiefNames.length],
      role: 'thief',
      isAI: true,
      customization: { ...DEFAULT_CUSTOMIZATION },
    });
  }

  return roster;
}

function startRoomMatch(io: SocketIOServer, room: ServerRoom) {
  stopRoomTick(room);
  const roster = buildSpawnRoster(room);

  room.sim = createMatchSimulation({
    matchId: `${room.code}-${Date.now()}`,
    mode: room.mode,
    mapId: room.mapId,
    difficulty: 'medium',
    players: roster,
    seed: generateMatchSeed(),
    isOnline: true,
  });

  room.inputs.clear();
  room.status = 'countdown';
  room.lastTickMs = Date.now();

  io.to(room.code).emit('room:updated', serializeRoom(room));

  // Send personalized initial state to each socket
  for (const playerId of room.players.keys()) {
    const filtered = filterStateForViewer(room.sim.state, room.sim.map, playerId);
    io.to(playerId).emit('match:started', {
      roomCode: room.code,
      selfId: playerId,
      state: filtered,
    });
  }

  // Authoritative 30Hz simulation loop
  room.tickHandle = setInterval(() => {
    if (!room.sim) {
      stopRoomTick(room);
      return;
    }

    const nowMs = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - room.lastTickMs) / 1000));
    room.lastTickMs = nowMs;

    stepMatchSimulation(room.sim, dt, room.inputs);

    // Clear edge-triggered one-shot action presses after consuming them on this tick
    for (const inp of room.inputs.values()) {
      inp.sprintPressed = false;
      inp.secondaryPressed = false;
      inp.actionPressed = false;
    }

    if (room.sim.state.phase === 'playing' && room.status === 'countdown') {
      room.status = 'playing';
    }

    // Send individually visibility-filtered authoritative snapshots to every human in the room!
    for (const playerId of room.players.keys()) {
      const filtered = filterStateForViewer(room.sim.state, room.sim.map, playerId);
      io.to(playerId).emit('match:state', filtered);
    }

    if (room.sim.state.phase === 'ended') {
      room.status = 'ended';
      stopRoomTick(room);

      // Record human winners to server leaderboard
      const res = room.sim.state.result;
      if (res) {
        for (const p of res.players) {
          if (!p.isAI && (p.cashCollected > 0 || p.capturesCount > 0)) {
            leaderboard.unshift({
              id: `online-${Date.now()}-${p.id.slice(0, 4)}`,
              name: p.name,
              role: p.role,
              mode: res.mode,
              score: p.role === 'thief' ? p.cashCollected : p.capturesCount * 1200 + res.remainingSec * 20,
              captures: p.capturesCount,
              survivalTime: p.survivalTime,
              mapId: res.mapId,
              date: new Date().toISOString().slice(0, 10),
            });
          }
        }
        leaderboard.sort((a, b) => b.score - a.score);
        if (leaderboard.length > 40) leaderboard.length = 40;
      }

      io.to(room.code).emit('room:updated', serializeRoom(room));
    }
  }, 33); // ~30Hz authoritative tick
}

function leaveCurrentRoom(io: SocketIOServer, socket: Socket) {
  // Remove from matchmaking queue if present
  const qIdx = matchmakingQueue.findIndex((m) => m.socketId === socket.id);
  if (qIdx >= 0) matchmakingQueue.splice(qIdx, 1);

  const code = socketToRoom.get(socket.id);
  if (!code) return;
  socketToRoom.delete(socket.id);
  socket.leave(code);

  const room = rooms.get(code);
  if (!room) return;

  room.players.delete(socket.id);
  room.inputs.delete(socket.id);

  // If match is running, convert disconnected human to AI so match continues seamlessly
  if (room.sim) {
    const entity = room.sim.state.players.find((p) => p.id === socket.id);
    if (entity) {
      entity.isAI = true;
      entity.name = `${entity.name} (Bot)`;
    }
  }

  if (room.players.size === 0) {
    stopRoomTick(room);
    rooms.delete(code);
    return;
  }

  if (room.hostId === socket.id) {
    const nextHost = room.players.values().next().value;
    if (nextHost) {
      room.hostId = nextHost.id;
      nextHost.isHost = true;
    }
  }

  io.to(room.code).emit('room:updated', serializeRoom(room));
}

async function bootstrapServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  const httpServer = createHttpServer(app);
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io/',
    cors: { origin: '*', methods: ['GET', 'POST'] },
    transports: ['polling', 'websocket'],
    allowUpgrades: true,
    pingInterval: 20000,
    pingTimeout: 25000,
    connectTimeout: 15000,
    cookie: false,
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  // REST API: Leaderboard
  app.get('/api/leaderboard', (_req, res) => {
    res.json({ entries: leaderboard });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body as Partial<LeaderboardEntry>;
    if (!body || typeof body.name !== 'string' || typeof body.score !== 'number') {
      res.status(400).json({ error: 'Invalid leaderboard payload' });
      return;
    }
    const cleanName = body.name.trim().slice(0, 18) || 'Player';
    const entry: LeaderboardEntry = {
      id: `lb-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      role: body.role === 'police' ? 'police' : 'thief',
      mode: body.mode ?? 'classic-1v1',
      score: Math.max(0, Math.min(50000, Math.round(body.score))),
      captures: Math.max(0, Math.min(20, Math.round(body.captures ?? 0))),
      survivalTime: Math.max(0, Math.min(120, Math.round(body.survivalTime ?? 0))),
      mapId: body.mapId ?? 'luxury-mansion',
      date: new Date().toISOString().slice(0, 10),
    };
    leaderboard.unshift(entry);
    leaderboard.sort((a, b) => b.score - a.score);
    if (leaderboard.length > 40) leaderboard.length = 40;
    res.json({ ok: true, entries: leaderboard });
  });

  // Socket.IO Real-Time Multiplayer Handlers
  io.on('connection', (socket) => {
    socket.on(
      'room:create',
      (
        payload: {
          name: string;
          mode: GameMode;
          mapId: MapId;
          role: Role | 'auto';
          customization?: PlayerCustomization;
        },
        ack?: (resp: { ok: boolean; room?: RoomInfo; selfId?: string; error?: string }) => void,
      ) => {
        leaveCurrentRoom(io, socket);
        const code = generateRoomCode();
        const mode: GameMode = payload.mode ?? 'classic-1v1';
        const setup = getModePlayerSetup(mode);
        const maxPlayers = Math.max(2, setup.policeCount + setup.thiefCount);

        const room: ServerRoom = {
          code,
          hostId: socket.id,
          mode,
          mapId: payload.mapId ?? 'luxury-mansion',
          maxPlayers,
          status: 'waiting',
          players: new Map(),
          sim: null,
          inputs: new Map(),
          tickHandle: null,
          lastTickMs: Date.now(),
        };

        const player: LobbyPlayer = {
          id: socket.id,
          name: (payload.name || 'Player').trim().slice(0, 16) || 'Player',
          role: payload.role ?? 'auto',
          ready: true,
          isHost: true,
          customization: payload.customization ?? { ...DEFAULT_CUSTOMIZATION },
        };

        room.players.set(socket.id, player);
        rooms.set(code, room);
        socketToRoom.set(socket.id, code);
        socket.join(code);

        const info = serializeRoom(room);
        ack?.({ ok: true, room: info, selfId: socket.id });
        io.to(code).emit('room:updated', info);
      },
    );

    socket.on(
      'room:join',
      (
        payload: {
          code: string;
          name: string;
          role?: Role | 'auto';
          customization?: PlayerCustomization;
        },
        ack?: (resp: { ok: boolean; room?: RoomInfo; selfId?: string; error?: string }) => void,
      ) => {
        const cleanCode = (payload.code || '').trim().toUpperCase();
        const room = rooms.get(cleanCode);
        if (!room) {
          ack?.({ ok: false, error: 'Room code not found. Double-check the 6-character code.' });
          return;
        }
        if (room.status !== 'waiting' && room.status !== 'ended') {
          ack?.({ ok: false, error: 'That match is already in progress.' });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          ack?.({ ok: false, error: 'This room is currently full.' });
          return;
        }

        leaveCurrentRoom(io, socket);
        const player: LobbyPlayer = {
          id: socket.id,
          name: (payload.name || 'Player').trim().slice(0, 16) || 'Player',
          role: payload.role ?? 'auto',
          ready: false,
          isHost: false,
          customization: payload.customization ?? { ...DEFAULT_CUSTOMIZATION },
        };
        room.players.set(socket.id, player);
        socketToRoom.set(socket.id, cleanCode);
        socket.join(cleanCode);

        const info = serializeRoom(room);
        ack?.({ ok: true, room: info, selfId: socket.id });
        io.to(cleanCode).emit('room:updated', info);
      },
    );

    socket.on('room:leave', () => {
      leaveCurrentRoom(io, socket);
    });

    socket.on(
      'room:update-player',
      (payload: { role?: Role | 'auto'; ready?: boolean }) => {
        const code = socketToRoom.get(socket.id);
        if (!code) return;
        const room = rooms.get(code);
        if (!room) return;
        const p = room.players.get(socket.id);
        if (!p) return;
        if (payload.role) p.role = payload.role;
        if (typeof payload.ready === 'boolean') p.ready = payload.ready;
        io.to(code).emit('room:updated', serializeRoom(room));
      },
    );

    socket.on(
      'room:update-settings',
      (payload: { mode?: GameMode; mapId?: MapId }) => {
        const code = socketToRoom.get(socket.id);
        if (!code) return;
        const room = rooms.get(code);
        if (!room || room.hostId !== socket.id) return;
        if (payload.mode) {
          room.mode = payload.mode;
          const setup = getModePlayerSetup(payload.mode);
          room.maxPlayers = Math.max(2, setup.policeCount + setup.thiefCount);
        }
        if (payload.mapId) room.mapId = payload.mapId;
        io.to(code).emit('room:updated', serializeRoom(room));
      },
    );

    socket.on('room:start', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = rooms.get(code);
      if (!room || room.hostId !== socket.id) return;
      startRoomMatch(io, room);
    });

    socket.on('room:rematch', () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = rooms.get(code);
      if (!room) return;
      if (isOneVsOneMode(room.mode)) {
        swapLobbyRolesFromLastMatch(room.players.values(), room.sim?.state.players);
      }
      startRoomMatch(io, room);
    });

    // Public Matchmaking
    socket.on(
      'matchmaking:join',
      (payload: {
        name: string;
        mode: GameMode;
        mapId: MapId;
        role: Role | 'auto';
        customization?: PlayerCustomization;
      }) => {
        leaveCurrentRoom(io, socket);
        const mode: GameMode = payload.mode ?? 'classic-1v1';
        const entry: MatchmakingEntry = {
          socketId: socket.id,
          name: (payload.name || 'Player').trim().slice(0, 16) || 'Player',
          preferredRole: payload.role ?? 'auto',
          mode,
          mapId: payload.mapId ?? 'luxury-mansion',
          customization: payload.customization ?? { ...DEFAULT_CUSTOMIZATION },
        };
        matchmakingQueue.push(entry);

        const sameMode = matchmakingQueue.filter((m) => m.mode === mode);
        io.to(socket.id).emit('matchmaking:status', {
          inQueue: true,
          playersFound: sameMode.length,
          needed: 2,
        });

        // Pair immediately when >= 2 humans are queued for the same mode
        if (sameMode.length >= 2) {
          const picked = sameMode.slice(0, 2);
          for (const item of picked) {
            const idx = matchmakingQueue.findIndex((m) => m.socketId === item.socketId);
            if (idx >= 0) matchmakingQueue.splice(idx, 1);
          }

          const code = generateRoomCode();
          const setup = getModePlayerSetup(mode);
          const room: ServerRoom = {
            code,
            hostId: picked[0].socketId,
            mode,
            mapId: picked[0].mapId,
            maxPlayers: Math.max(2, setup.policeCount + setup.thiefCount),
            status: 'waiting',
            players: new Map(),
            sim: null,
            inputs: new Map(),
            tickHandle: null,
            lastTickMs: Date.now(),
          };

          picked.forEach((item, idx) => {
            room.players.set(item.socketId, {
              id: item.socketId,
              name: item.name,
              role: item.preferredRole,
              ready: true,
              isHost: idx === 0,
              customization: item.customization,
            });
            socketToRoom.set(item.socketId, code);
            io.sockets.sockets.get(item.socketId)?.join(code);
          });

          rooms.set(code, room);
          startRoomMatch(io, room);
        }
      },
    );

    socket.on('matchmaking:cancel', () => {
      const idx = matchmakingQueue.findIndex((m) => m.socketId === socket.id);
      if (idx >= 0) matchmakingQueue.splice(idx, 1);
    });

    // Authoritative player input stream (validated & clamped on server tick)
    socket.on('match:input', (input: Partial<PlayerInputState>) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = rooms.get(code);
      if (!room || !room.sim) return;

      const existing = room.inputs.get(socket.id) ?? {
        moveX: 0,
        moveY: 0,
        sprintPressed: false,
        secondaryPressed: false,
        actionPressed: false,
      };

      existing.moveX = typeof input.moveX === 'number' ? Math.max(-1, Math.min(1, input.moveX)) : 0;
      existing.moveY = typeof input.moveY === 'number' ? Math.max(-1, Math.min(1, input.moveY)) : 0;
      // Latch edge-triggered presses until server tick consumes them
      if (input.sprintPressed) existing.sprintPressed = true;
      if (input.secondaryPressed) existing.secondaryPressed = true;
      if (input.actionPressed) existing.actionPressed = true;

      room.inputs.set(socket.id, existing);
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(io, socket);
    });
  });

  // Mount Vite middleware in dev, or serve production dist/
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Midnight Heist authoritative server listening on http://localhost:${port}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
