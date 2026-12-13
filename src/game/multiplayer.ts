import { io, type Socket } from 'socket.io-client';
import { P2PRoomManager } from './p2pRoom';
import type {
  GameMode,
  MapId,
  PlayerCustomization,
  PlayerInputState,
  Role,
  RoomInfo,
  SimState,
} from './types';

export interface MultiplayerCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onRoomUpdated?: (room: RoomInfo) => void;
  onMatchStarted?: (payload: { roomCode: string; selfId: string; state: SimState }) => void;
  onMatchState?: (state: SimState) => void;
  onMatchmakingStatus?: (status: { inQueue: boolean; playersFound: number; needed: number }) => void;
}

type TransportBackend = 'unknown' | 'socketio' | 'p2p';

/**
 * Hybrid Multiplayer Client:
 * - Automatically probes `/api/health` (or optional `VITE_SERVER_URL`).
 * - When the Express + Socket.IO server (`server.ts`) is live (AI Studio / Cloud Run / localhost),
 *   uses authoritative Socket.IO rooms.
 * - When deployed to static hosting like Vercel (`*.vercel.app`), Netlify, or GitHub Pages where
 *   no stateful Node server exists, seamlessly falls back to host-authoritative WebRTC P2P (`PeerJS`)
 *   so Create Private Room, Join by Code, and online matches work everywhere with zero setup!
 */
class MultiplayerClient {
  private socket: Socket | null = null;
  private p2p = new P2PRoomManager();
  private callbacks: MultiplayerCallbacks = {};
  private backend: TransportBackend = 'unknown';
  private probePromise: Promise<'socketio' | 'p2p'> | null = null;
  private transportFallbackUsed = false;

  public connected = false;
  public selfId = '';

  private getServerBaseUrl(): string {
    const configured = (import.meta as unknown as { env?: Record<string, string | undefined> })
      .env?.VITE_SERVER_URL;
    if (configured && configured.trim()) {
      return configured.trim().replace(/\/+$/, '');
    }
    return typeof window !== 'undefined' ? window.location.origin : '';
  }

  public setCallbacks(cbs: MultiplayerCallbacks) {
    this.callbacks = cbs;
    this.p2p.setCallbacks({
      onConnectionChange: (c) => {
        if (this.backend === 'p2p') {
          this.connected = c;
          cbs.onConnectionChange?.(c);
        }
      },
      onRoomUpdated: (room) => {
        if (this.backend === 'p2p') cbs.onRoomUpdated?.(room);
      },
      onMatchStarted: (payload) => {
        if (this.backend === 'p2p') {
          this.selfId = payload.selfId;
          cbs.onMatchStarted?.(payload);
        }
      },
      onMatchState: (state) => {
        if (this.backend === 'p2p') cbs.onMatchState?.(state);
      },
      onMatchmakingStatus: (status) => {
        if (this.backend === 'p2p') cbs.onMatchmakingStatus?.(status);
      },
    });
  }

  private async detectBackend(): Promise<'socketio' | 'p2p'> {
    if (this.backend !== 'unknown') return this.backend;
    if (this.probePromise) return this.probePromise;

    this.probePromise = (async () => {
      const base = this.getServerBaseUrl();
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 2200);
        const res = await fetch(`${base}/api/health`, {
          method: 'GET',
          signal: controller.signal,
          cache: 'no-store',
        });
        window.clearTimeout(timer);

        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { ok?: boolean };
          if (data && data.ok === true) {
            this.backend = 'socketio';
            return 'socketio';
          }
        }
      } catch {
        // Static host (e.g. Vercel) or unreachable API -> fall back to WebRTC P2P
      }
      this.backend = 'p2p';
      return 'p2p';
    })();

    const result = await this.probePromise;
    this.probePromise = null;
    return result;
  }

  private bindSocketEvents(socket: Socket) {
    socket.on('connect', () => {
      this.connected = true;
      this.selfId = socket.id ?? '';
      this.callbacks.onConnectionChange?.(true);
    });

    socket.on('disconnect', () => {
      this.connected = false;
      this.callbacks.onConnectionChange?.(false);
    });

    socket.on('connect_error', () => {
      this.connected = false;
      this.callbacks.onConnectionChange?.(false);
      if (!this.transportFallbackUsed && this.socket === socket) {
        this.transportFallbackUsed = true;
        socket.io.opts.transports = ['websocket'];
      }
    });

    socket.on('room:updated', (room: RoomInfo) => {
      this.callbacks.onRoomUpdated?.(room);
    });

    socket.on('match:started', (payload: { roomCode: string; selfId: string; state: SimState }) => {
      this.selfId = payload.selfId;
      this.callbacks.onMatchStarted?.(payload);
    });

    socket.on('match:state', (state: SimState) => {
      this.callbacks.onMatchState?.(state);
    });

    socket.on(
      'matchmaking:status',
      (status: { inQueue: boolean; playersFound: number; needed: number }) => {
        this.callbacks.onMatchmakingStatus?.(status);
      },
    );
  }

  private connectSocket(): Socket {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return this.socket;
    }

    const base = this.getServerBaseUrl();
    const socket = io(base || undefined, {
      path: '/socket.io/',
      transports: ['polling', 'websocket'],
      upgrade: true,
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 600,
      reconnectionDelayMax: 2000,
      timeout: 8000,
      withCredentials: false,
    });

    this.bindSocketEvents(socket);
    this.socket = socket;
    return socket;
  }

  public connect(): void {
    void this.detectBackend().then((mode) => {
      if (mode === 'socketio') {
        this.connectSocket();
      }
    });
  }

  private ensureSocketConnected(timeoutMs = 5500): Promise<Socket> {
    const s = this.connectSocket();
    if (s.connected) {
      this.connected = true;
      this.selfId = s.id ?? this.selfId;
      return Promise.resolve(s);
    }

    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error('Socket server timed out'));
      }, timeoutMs);

      const onConnect = () => {
        cleanup();
        this.connected = true;
        this.selfId = s.id ?? this.selfId;
        resolve(s);
      };

      const cleanup = () => {
        window.clearTimeout(timer);
        s.off('connect', onConnect);
      };

      s.once('connect', onConnect);
      if (!s.active) s.connect();
    });
  }

  public async createRoom(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; selfId?: string; error?: string }> {
    const mode = await this.detectBackend();

    if (mode === 'socketio') {
      try {
        const s = await this.ensureSocketConnected(5500);
        return await new Promise((resolve) => {
          const timeout = window.setTimeout(() => {
            resolve({ ok: false, error: 'Room server took too long to respond. Please retry.' });
          }, 7000);

          s.emit(
            'room:create',
            payload,
            (resp: { ok: boolean; room?: RoomInfo; selfId?: string; error?: string }) => {
              window.clearTimeout(timeout);
              if (resp?.selfId) this.selfId = resp.selfId;
              else if (s.id) this.selfId = s.id;
              resolve(resp ?? { ok: false, error: 'No response from room server.' });
            },
          );
        });
      } catch {
        // If Socket.IO handshake fails behind an unexpected proxy, gracefully fall back to WebRTC P2P!
        this.backend = 'p2p';
      }
    }

    const res = await this.p2p.createRoom(payload);
    if (res.selfId) this.selfId = res.selfId;
    return res;
  }

  public async joinRoom(payload: {
    code: string;
    name: string;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; selfId?: string; error?: string }> {
    const mode = await this.detectBackend();

    if (mode === 'socketio') {
      try {
        const s = await this.ensureSocketConnected(5500);
        return await new Promise((resolve) => {
          const timeout = window.setTimeout(() => {
            resolve({ ok: false, error: 'Room server took too long to respond. Please retry.' });
          }, 7000);

          s.emit(
            'room:join',
            payload,
            (resp: { ok: boolean; room?: RoomInfo; selfId?: string; error?: string }) => {
              window.clearTimeout(timeout);
              if (resp?.selfId) this.selfId = resp.selfId;
              else if (s.id) this.selfId = s.id;
              resolve(resp ?? { ok: false, error: 'Unable to join room.' });
            },
          );
        });
      } catch {
        this.backend = 'p2p';
      }
    }

    const res = await this.p2p.joinRoom(payload);
    if (res.selfId) this.selfId = res.selfId;
    return res;
  }

  public updatePlayer(payload: { role?: Role | 'auto'; ready?: boolean }) {
    if (this.backend === 'p2p') {
      this.p2p.updatePlayer(payload);
      return;
    }
    this.socket?.emit('room:update-player', payload);
  }

  public updateRoomSettings(payload: { mode?: GameMode; mapId?: MapId }) {
    if (this.backend === 'p2p') {
      this.p2p.updateRoomSettings(payload);
      return;
    }
    this.socket?.emit('room:update-settings', payload);
  }

  public startRoom() {
    if (this.backend === 'p2p') {
      this.p2p.startRoom();
      return;
    }
    this.socket?.emit('room:start');
  }

  public rematchRoom() {
    if (this.backend === 'p2p') {
      this.p2p.rematchRoom();
      return;
    }
    this.socket?.emit('room:rematch');
  }

  public leaveRoom() {
    this.p2p.destroy();
    this.socket?.emit('room:leave');
  }

  public async joinMatchmaking(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<boolean> {
    const mode = await this.detectBackend();
    if (mode === 'socketio') {
      try {
        const s = await this.ensureSocketConnected(5500);
        s.emit('matchmaking:join', payload);
        return true;
      } catch {
        this.backend = 'p2p';
      }
    }
    await this.p2p.joinQuickMatchmaking(payload);
    return true;
  }

  public cancelMatchmaking() {
    if (this.backend === 'p2p') {
      this.p2p.destroy();
      return;
    }
    this.socket?.emit('matchmaking:cancel');
  }

  public sendInput(input: PlayerInputState) {
    if (this.backend === 'p2p') {
      this.p2p.sendInput(input);
      return;
    }
    if (!this.socket?.connected) return;
    this.socket.emit('match:input', input);
  }
}

export const multiplayerClient = new MultiplayerClient();
