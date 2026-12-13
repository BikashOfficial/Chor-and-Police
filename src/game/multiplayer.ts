import { io, type Socket } from 'socket.io-client';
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

class MultiplayerClient {
  private socket: Socket | null = null;
  private callbacks: MultiplayerCallbacks = {};
  private transportFallbackUsed = false;
  public connected = false;
  public selfId = '';

  public setCallbacks(cbs: MultiplayerCallbacks) {
    this.callbacks = cbs;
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
      // If polling fails (e.g. Cloud Run multi-instance without sticky sessions), fall back cleanly to pure WebSocket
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

  public connect(): Socket {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return this.socket;
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    const socket = io(origin, {
      path: '/socket.io/',
      // Polling first succeeds fast through HTTPS/mobile proxies & upgrades cleanly to WebSocket;
      // automatic connect_error fallback switches to pure WebSocket if polling hits non-sticky load balancing.
      transports: ['polling', 'websocket'],
      upgrade: true,
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 600,
      reconnectionDelayMax: 2500,
      timeout: 12000,
      withCredentials: false,
    });

    this.bindSocketEvents(socket);
    this.socket = socket;
    return socket;
  }

  /**
   * Waits until the Socket.IO connection is actively established before emitting room RPCs.
   * Prevents silent packet loss or premature timeout during cold starts or transport fallback.
   */
  public ensureConnected(timeoutMs = 10000): Promise<Socket> {
    const s = this.connect();
    if (s.connected) {
      this.connected = true;
      this.selfId = s.id ?? this.selfId;
      return Promise.resolve(s);
    }

    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error('Could not reach the multiplayer room server. Please retry.'));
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
      if (!s.active) {
        s.connect();
      }
    });
  }

  public async createRoom(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; selfId?: string; error?: string }> {
    let s: Socket;
    try {
      s = await this.ensureConnected(10000);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to connect to room server.',
      };
    }

    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: false, error: 'Room server took too long to respond. Please retry.' });
      }, 8000);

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
  }

  public async joinRoom(payload: {
    code: string;
    name: string;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; selfId?: string; error?: string }> {
    let s: Socket;
    try {
      s = await this.ensureConnected(10000);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to connect to room server.',
      };
    }

    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: false, error: 'Room server took too long to respond. Please retry.' });
      }, 8000);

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
  }

  public updatePlayer(payload: { role?: Role | 'auto'; ready?: boolean }) {
    this.socket?.emit('room:update-player', payload);
  }

  public updateRoomSettings(payload: { mode?: GameMode; mapId?: MapId }) {
    this.socket?.emit('room:update-settings', payload);
  }

  public startRoom() {
    this.socket?.emit('room:start');
  }

  public rematchRoom() {
    this.socket?.emit('room:rematch');
  }

  public leaveRoom() {
    this.socket?.emit('room:leave');
  }

  public async joinMatchmaking(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<boolean> {
    try {
      const s = await this.ensureConnected(10000);
      s.emit('matchmaking:join', payload);
      return true;
    } catch {
      return false;
    }
  }

  public cancelMatchmaking() {
    this.socket?.emit('matchmaking:cancel');
  }

  public sendInput(input: PlayerInputState) {
    if (!this.socket?.connected) return;
    this.socket.emit('match:input', input);
  }
}

export const multiplayerClient = new MultiplayerClient();
