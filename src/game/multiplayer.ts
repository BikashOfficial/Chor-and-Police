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
  public connected = false;
  public selfId = '';

  public setCallbacks(cbs: MultiplayerCallbacks) {
    this.callbacks = cbs;
  }

  public connect(): Socket {
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return this.socket;
    }

    const socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 800,
    });

    socket.on('connect', () => {
      this.connected = true;
      this.selfId = socket.id ?? '';
      this.callbacks.onConnectionChange?.(true);
    });

    socket.on('disconnect', () => {
      this.connected = false;
      this.callbacks.onConnectionChange?.(false);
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

    this.socket = socket;
    return socket;
  }

  public createRoom(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; error?: string }> {
    const s = this.connect();
    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: false, error: 'Server connection timed out. Try Offline Practice or retry.' });
      }, 4500);
      s.emit('room:create', payload, (resp: { ok: boolean; room?: RoomInfo; error?: string }) => {
        window.clearTimeout(timeout);
        resolve(resp ?? { ok: false, error: 'No response from server.' });
      });
    });
  }

  public joinRoom(payload: {
    code: string;
    name: string;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }): Promise<{ ok: boolean; room?: RoomInfo; error?: string }> {
    const s = this.connect();
    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: false, error: 'Server connection timed out.' });
      }, 4500);
      s.emit('room:join', payload, (resp: { ok: boolean; room?: RoomInfo; error?: string }) => {
        window.clearTimeout(timeout);
        resolve(resp ?? { ok: false, error: 'Unable to join room.' });
      });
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

  public joinMatchmaking(payload: {
    name: string;
    mode: GameMode;
    mapId: MapId;
    role: Role | 'auto';
    customization: PlayerCustomization;
  }) {
    const s = this.connect();
    s.emit('matchmaking:join', payload);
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
