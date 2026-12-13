import Peer, { type DataConnection } from 'peerjs';
import {
  DEFAULT_CUSTOMIZATION,
  generateMatchSeed,
  getModePlayerSetup,
  isOneVsOneMode,
  swapLobbyRolesFromLastMatch,
} from './rules';
import {
  createMatchSimulation,
  filterStateForViewer,
  stepMatchSimulation,
  type MatchSimulation,
  type PlayerSpawnConfig,
} from './simulation';
import type {
  GameMode,
  LobbyPlayer,
  MapId,
  PlayerCustomization,
  PlayerInputState,
  Role,
  RoomInfo,
  SimState,
} from './types';

const PEER_PREFIX = 'tvp-heist-v1-';

const RTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
];

type P2PMessage =
  | {
      type: 'guest:join';
      name: string;
      role: Role | 'auto';
      customization: PlayerCustomization;
    }
  | { type: 'room:joined'; ok: boolean; room?: RoomInfo; selfId?: string; error?: string }
  | { type: 'room:updated'; room: RoomInfo }
  | { type: 'room:update-player'; role?: Role | 'auto'; ready?: boolean }
  | { type: 'room:rematch' }
  | { type: 'match:started'; roomCode: string; selfId: string; state: SimState }
  | { type: 'match:state'; state: SimState }
  | { type: 'match:input'; input: PlayerInputState };

export interface P2PCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onRoomUpdated?: (room: RoomInfo) => void;
  onMatchStarted?: (payload: { roomCode: string; selfId: string; state: SimState }) => void;
  onMatchState?: (state: SimState) => void;
  onMatchmakingStatus?: (status: { inQueue: boolean; playersFound: number; needed: number }) => void;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Host-authoritative WebRTC P2P multiplayer room manager (via PeerJS).
 * Automatically activates when the app is deployed on static hosts like Vercel / Netlify
 * where no stateful Node.js Socket.IO server is running!
 */
export class P2PRoomManager {
  private peer: Peer | null = null;
  private isHost = false;
  private hostConn: DataConnection | null = null;
  private guestConns = new Map<string, DataConnection>();
  private callbacks: P2PCallbacks = {};

  public selfId = '';
  public connected = false;

  // Host-only authoritative room state
  private roomCode = '';
  private mode: GameMode = 'classic-1v1';
  private mapId: MapId = 'luxury-mansion';
  private maxPlayers = 2;
  private status: RoomInfo['status'] = 'waiting';
  private players = new Map<string, LobbyPlayer>();
  private inputs = new Map<string, PlayerInputState>();
  private sim: MatchSimulation | null = null;
  private tickHandle: number | null = null;
  private lastTickMs = 0;
  private autoStartOnJoin = false;

  public setCallbacks(cbs: P2PCallbacks) {
    this.callbacks = cbs;
  }

  private stopTick() {
    if (this.tickHandle !== null) {
      window.clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  public destroy() {
    this.stopTick();
    this.autoStartOnJoin = false;
    this.sim = null;
    this.inputs.clear();
    this.players.clear();

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    for (const conn of this.guestConns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.guestConns.clear();

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.isHost = false;
    this.connected = false;
    this.roomCode = '';
  }

  private serializeRoom(): RoomInfo {
    return {
      code: this.roomCode,
      hostId: this.selfId,
      mode: this.mode,
      mapId: this.mapId,
      players: Array.from(this.players.values()),
      maxPlayers: this.maxPlayers,
      status: this.status,
    };
  }

  private broadcastRoom() {
    const info = this.serializeRoom();
    this.callbacks.onRoomUpdated?.(info);
    const msg: P2PMessage = { type: 'room:updated', room: info };
    for (const conn of this.guestConns.values()) {
      if (conn.open) conn.send(msg);
    }
  }

  private buildSpawnRoster(): PlayerSpawnConfig[] {
    const setup = getModePlayerSetup(this.mode);
    const humans = Array.from(this.players.values());
    const roster: PlayerSpawnConfig[] = [];

    let policeAssigned = 0;
    let thiefAssigned = 0;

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

    const botPoliceNames = ['Officer Vance', 'Sgt. Cole'];
    const botThiefNames = ['Shadow Fox', 'Velvet Jack', 'Silk Crow', 'Sly Viper'];

    while (policeAssigned < setup.policeCount) {
      const idx = policeAssigned++;
      roster.push({
        id: `ai-police-${idx}`,
        name: botPoliceNames[idx % botPoliceNames.length],
        role: 'police',
        isAI: true,
        customization: { ...DEFAULT_CUSTOMIZATION },
      });
    }

    while (thiefAssigned < setup.thiefCount) {
      const idx = thiefAssigned++;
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

  private openPeer(customId?: string): Promise<Peer> {
    return new Promise((resolve, reject) => {
      const peer = customId
        ? new Peer(customId, { config: { iceServers: RTC_ICE_SERVERS } })
        : new Peer({ config: { iceServers: RTC_ICE_SERVERS } });

      const timer = window.setTimeout(() => {
        try {
          peer.destroy();
        } catch {
          // ignore
        }
        reject(new Error('Peer connection timed out. Please retry.'));
      }, 9000);

      peer.once('open', () => {
        window.clearTimeout(timer);
        resolve(peer);
      });

      peer.once('error', (err) => {
        window.clearTimeout(timer);
        try {
          peer.destroy();
        } catch {
          // ignore
        }
        reject(err);
      });
    });
  }

  private attachGuestConnection(conn: DataConnection) {
    const guestId = conn.peer;

    conn.on('data', (raw) => {
      const msg = raw as P2PMessage;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'guest:join') {
        if (this.status !== 'waiting' && this.status !== 'ended') {
          conn.send({
            type: 'room:joined',
            ok: false,
            error: 'That match is already in progress.',
          } satisfies P2PMessage);
          return;
        }
        if (this.players.size >= this.maxPlayers && !this.players.has(guestId)) {
          conn.send({
            type: 'room:joined',
            ok: false,
            error: 'This room is currently full.',
          } satisfies P2PMessage);
          return;
        }

        const player: LobbyPlayer = {
          id: guestId,
          name: (msg.name || 'Player').trim().slice(0, 16) || 'Player',
          role: msg.role ?? 'auto',
          ready: this.autoStartOnJoin,
          isHost: false,
          customization: msg.customization ?? { ...DEFAULT_CUSTOMIZATION },
        };
        this.players.set(guestId, player);
        this.guestConns.set(guestId, conn);

        const roomInfo = this.serializeRoom();
        conn.send({
          type: 'room:joined',
          ok: true,
          room: roomInfo,
          selfId: guestId,
        } satisfies P2PMessage);
        this.broadcastRoom();

        if (this.autoStartOnJoin && this.players.size >= 2) {
          this.autoStartOnJoin = false;
          this.startHostMatch();
        }
      } else if (msg.type === 'room:update-player') {
        const p = this.players.get(guestId);
        if (!p) return;
        if (msg.role) p.role = msg.role;
        if (typeof msg.ready === 'boolean') p.ready = msg.ready;
        this.broadcastRoom();
      } else if (msg.type === 'room:rematch') {
        this.triggerHostRematch();
      } else if (msg.type === 'match:input') {
        this.recordInput(guestId, msg.input);
      }
    });

    const handleClose = () => {
      this.guestConns.delete(guestId);
      this.players.delete(guestId);
      this.inputs.delete(guestId);
      if (this.sim) {
        const ent = this.sim.state.players.find((p) => p.id === guestId);
        if (ent) {
          ent.isAI = true;
          ent.name = `${ent.name} (Bot)`;
        }
      }
      this.broadcastRoom();
    };

    conn.on('close', handleClose);
    conn.on('error', handleClose);
  }

  private recordInput(playerId: string, input: Partial<PlayerInputState>) {
    const existing = this.inputs.get(playerId) ?? {
      moveX: 0,
      moveY: 0,
      sprintPressed: false,
      secondaryPressed: false,
      actionPressed: false,
    };
    existing.moveX = typeof input.moveX === 'number' ? Math.max(-1, Math.min(1, input.moveX)) : 0;
    existing.moveY = typeof input.moveY === 'number' ? Math.max(-1, Math.min(1, input.moveY)) : 0;
    if (input.sprintPressed) existing.sprintPressed = true;
    if (input.secondaryPressed) existing.secondaryPressed = true;
    if (input.actionPressed) existing.actionPressed = true;
    this.inputs.set(playerId, existing);
  }

  public async createRoom(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
    customCode?: string;
    autoStartOnJoin?: boolean;
  }): Promise<{ ok: boolean; room?: RoomInfo; selfId?: string; error?: string }> {
    this.destroy();

    let code = payload.customCode ?? generateRoomCode();
    let peer: Peer | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        peer = await this.openPeer(`${PEER_PREFIX}${code}`);
        break;
      } catch (err: unknown) {
        const type = (err as { type?: string } | null)?.type;
        if (type === 'unavailable-id' && !payload.customCode) {
          code = generateRoomCode();
          continue;
        }
        return {
          ok: false,
          error: 'Could not open online room channel. Check internet connection or retry.',
        };
      }
    }

    if (!peer) {
      return { ok: false, error: 'Unable to reserve a room code. Please try again.' };
    }

    this.peer = peer;
    this.isHost = true;
    this.connected = true;
    this.selfId = peer.id;
    this.roomCode = code;
    this.mode = payload.mode ?? 'classic-1v1';
    this.mapId = payload.mapId ?? 'luxury-mansion';
    const setup = getModePlayerSetup(this.mode);
    this.maxPlayers = Math.max(2, setup.policeCount + setup.thiefCount);
    this.status = 'waiting';
    this.autoStartOnJoin = Boolean(payload.autoStartOnJoin);

    this.players.set(this.selfId, {
      id: this.selfId,
      name: (payload.name || 'Player').trim().slice(0, 16) || 'Player',
      role: payload.role ?? 'auto',
      ready: true,
      isHost: true,
      customization: payload.customization ?? { ...DEFAULT_CUSTOMIZATION },
    });

    peer.on('connection', (conn) => {
      this.attachGuestConnection(conn);
    });

    this.callbacks.onConnectionChange?.(true);
    const info = this.serializeRoom();
    this.callbacks.onRoomUpdated?.(info);
    return { ok: true, room: info, selfId: this.selfId };
  }

  public async joinRoom(payload: {
    code: string;
    name: string;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; selfId?: string; error?: string }> {
    this.destroy();
    const cleanCode = (payload.code || '').trim().toUpperCase();
    if (cleanCode.length < 4) {
      return { ok: false, error: 'Enter a valid 6-character room code.' };
    }

    let peer: Peer;
    try {
      peer = await this.openPeer();
    } catch {
      return {
        ok: false,
        error: 'Could not reach peer signaling service. Check internet connection or retry.',
      };
    }

    this.peer = peer;
    this.isHost = false;
    this.selfId = peer.id;

    return new Promise((resolve) => {
      let settled = false;
      const finish = (res: { ok: boolean; room?: RoomInfo; selfId?: string; error?: string }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (!res.ok) this.destroy();
        resolve(res);
      };

      const timer = window.setTimeout(() => {
        finish({
          ok: false,
          error: 'Room code not found or host is offline. Double-check the 6-character code.',
        });
      }, 9000);

      peer.on('error', (err: { type?: string }) => {
        if (err?.type === 'peer-unavailable') {
          finish({
            ok: false,
            error: 'Room code not found. Double-check the 6-character code.',
          });
        } else {
          finish({
            ok: false,
            error: 'Could not connect to the room host. Please retry.',
          });
        }
      });

      const conn = peer.connect(`${PEER_PREFIX}${cleanCode}`, { reliable: true });
      this.hostConn = conn;

      conn.on('open', () => {
        this.connected = true;
        this.callbacks.onConnectionChange?.(true);
        conn.send({
          type: 'guest:join',
          name: payload.name,
          role: payload.role,
          customization: payload.customization,
        } satisfies P2PMessage);
      });

      conn.on('data', (raw) => {
        const msg = raw as P2PMessage;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'room:joined') {
          if (msg.ok && msg.room) {
            this.roomCode = msg.room.code;
            if (msg.selfId) this.selfId = msg.selfId;
            this.callbacks.onRoomUpdated?.(msg.room);
            finish({ ok: true, room: msg.room, selfId: this.selfId });
          } else {
            finish({ ok: false, error: msg.error ?? 'Unable to join room.' });
          }
        } else if (msg.type === 'room:updated') {
          this.callbacks.onRoomUpdated?.(msg.room);
        } else if (msg.type === 'match:started') {
          this.selfId = msg.selfId;
          this.callbacks.onMatchStarted?.({
            roomCode: msg.roomCode,
            selfId: msg.selfId,
            state: msg.state,
          });
        } else if (msg.type === 'match:state') {
          this.callbacks.onMatchState?.(msg.state);
        }
      });

      conn.on('close', () => {
        this.connected = false;
        this.callbacks.onConnectionChange?.(false);
        if (!settled) {
          finish({ ok: false, error: 'Host closed the room connection.' });
        }
      });
    });
  }

  public async joinQuickMatchmaking(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<void> {
    const pubCode = `PUB${payload.mode.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase()}`;
    this.callbacks.onMatchmakingStatus?.({ inQueue: true, playersFound: 1, needed: 2 });

    // Try joining an existing waiting player first; if nobody is waiting, host the public slot!
    const joinRes = await this.joinRoom({
      code: pubCode,
      name: payload.name,
      role: payload.role,
      customization: payload.customization,
    });
    if (joinRes.ok) {
      this.callbacks.onMatchmakingStatus?.({ inQueue: true, playersFound: 2, needed: 2 });
      return;
    }

    await this.createRoom({
      name: payload.name,
      mode: payload.mode,
      mapId: payload.mapId,
      role: payload.role,
      customization: payload.customization,
      customCode: pubCode,
      autoStartOnJoin: true,
    });
  }

  public updatePlayer(patch: { role?: Role | 'auto'; ready?: boolean }) {
    if (this.isHost) {
      const me = this.players.get(this.selfId);
      if (!me) return;
      if (patch.role) me.role = patch.role;
      if (typeof patch.ready === 'boolean') me.ready = patch.ready;
      this.broadcastRoom();
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'room:update-player', ...patch } satisfies P2PMessage);
    }
  }

  public updateRoomSettings(patch: { mode?: GameMode; mapId?: MapId }) {
    if (!this.isHost) return;
    if (patch.mode) {
      this.mode = patch.mode;
      const setup = getModePlayerSetup(patch.mode);
      this.maxPlayers = Math.max(2, setup.policeCount + setup.thiefCount);
    }
    if (patch.mapId) this.mapId = patch.mapId;
    this.broadcastRoom();
  }

  public startRoom() {
    if (this.isHost) {
      this.startHostMatch();
    }
  }

  private triggerHostRematch() {
    if (isOneVsOneMode(this.mode)) {
      swapLobbyRolesFromLastMatch(this.players.values(), this.sim?.state.players);
    }
    this.startHostMatch();
  }

  public rematchRoom() {
    if (this.isHost) {
      this.triggerHostRematch();
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'room:rematch' } satisfies P2PMessage);
    }
  }

  public sendInput(input: PlayerInputState) {
    if (this.isHost) {
      this.recordInput(this.selfId, input);
    } else if (this.hostConn?.open) {
      this.hostConn.send({ type: 'match:input', input } satisfies P2PMessage);
    }
  }

  private startHostMatch() {
    this.stopTick();
    const roster = this.buildSpawnRoster();

    this.sim = createMatchSimulation({
      matchId: `${this.roomCode}-${Date.now()}`,
      mode: this.mode,
      mapId: this.mapId,
      difficulty: 'medium',
      players: roster,
      seed: generateMatchSeed(),
      isOnline: true,
    });

    this.inputs.clear();
    this.status = 'countdown';
    this.lastTickMs = Date.now();
    this.broadcastRoom();

    // Notify host locally
    const hostInit = filterStateForViewer(this.sim.state, this.sim.map, this.selfId);
    this.callbacks.onMatchStarted?.({
      roomCode: this.roomCode,
      selfId: this.selfId,
      state: hostInit,
    });

    // Notify every connected guest with their visibility-filtered initial state
    for (const [guestId, conn] of this.guestConns.entries()) {
      if (!conn.open) continue;
      const filtered = filterStateForViewer(this.sim.state, this.sim.map, guestId);
      conn.send({
        type: 'match:started',
        roomCode: this.roomCode,
        selfId: guestId,
        state: filtered,
      } satisfies P2PMessage);
    }

    // Host-authoritative 30Hz simulation loop
    this.tickHandle = window.setInterval(() => {
      if (!this.sim) {
        this.stopTick();
        return;
      }

      const nowMs = Date.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTickMs) / 1000));
      this.lastTickMs = nowMs;

      stepMatchSimulation(this.sim, dt, this.inputs);

      for (const inp of this.inputs.values()) {
        inp.sprintPressed = false;
        inp.secondaryPressed = false;
        inp.actionPressed = false;
      }

      if (this.sim.state.phase === 'playing' && this.status === 'countdown') {
        this.status = 'playing';
      }

      // Send visibility-filtered authoritative snapshots to host & every guest!
      const hostView = filterStateForViewer(this.sim.state, this.sim.map, this.selfId);
      this.callbacks.onMatchState?.(hostView);

      for (const [guestId, conn] of this.guestConns.entries()) {
        if (!conn.open) continue;
        const guestView = filterStateForViewer(this.sim.state, this.sim.map, guestId);
        conn.send({ type: 'match:state', state: guestView } satisfies P2PMessage);
      }

      if (this.sim.state.phase === 'ended') {
        this.status = 'ended';
        this.stopTick();
        this.broadcastRoom();
      }
    }, 33);
  }
}
