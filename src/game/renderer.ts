import { isTileOpaque } from './maps';
import {
  computeAmbientCirclePolygon,
  computeFlashlightPolygon,
  FLASHLIGHT_BASE_TILES,
  FLASHLIGHT_FOV_RAD,
  FLASHLIGHT_SCAN_TILES,
  isTargetVisibleToPolice,
} from './raycast';
import type {
  CashItem,
  FurnitureItem,
  GameEvent,
  MapDefinition,
  PlayerEntity,
  Role,
  RoomFloorStyle,
  SimState,
  Vec2,
} from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'circle' | 'star' | 'ring';
}

interface FloatingLabel {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 180;
const MAX_FLOATING = 24;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class GameCanvasRenderer {
  private staticMapCanvas: HTMLCanvasElement | null = null;
  private cachedMapId: string | null = null;
  private fogCanvas: HTMLCanvasElement;
  private fogCtx: CanvasRenderingContext2D;
  private glowSprites: Record<'green' | 'gold' | 'cyan' | 'lantern', HTMLCanvasElement>;
  private particles: Particle[];
  private floatingLabels: FloatingLabel[];
  private particleHead = 0;
  private labelHead = 0;

  // Smooth damped camera & micro-shake
  public camX = 0;
  public camY = 0;
  private camInitialized = false;
  private shakeTrauma = 0;
  private processedEventTimestamps = new Set<string>();

  constructor() {
    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = 640;
    this.fogCanvas.height = 360;
    this.fogCtx = this.fogCanvas.getContext('2d')!;

    const makeGlow = (rgbaInner: string): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 96;
      const gctx = c.getContext('2d')!;
      const g = gctx.createRadialGradient(48, 48, 4, 48, 48, 46);
      g.addColorStop(0, rgbaInner);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 96, 96);
      return c;
    };

    this.glowSprites = {
      green: makeGlow('rgba(74, 222, 128, 0.56)'),
      gold: makeGlow('rgba(251, 191, 36, 0.62)'),
      cyan: makeGlow('rgba(56, 189, 248, 0.6)'),
      lantern: makeGlow('rgba(254, 240, 138, 0.45)'),
    };

    // Pre-allocate zero-GC pooled particles and floating text slots
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 1,
      size: 4,
      color: '#fde047',
      shape: 'circle',
    }));

    this.floatingLabels = Array.from({ length: MAX_FLOATING }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -36,
      text: '',
      color: '#fde047',
      life: 0,
      maxLife: 1.1,
    }));
  }

  public resetCamera() {
    this.camInitialized = false;
    this.shakeTrauma = 0;
    this.processedEventTimestamps.clear();
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i].active = false;
    for (let i = 0; i < MAX_FLOATING; i++) this.floatingLabels[i].active = false;
  }

  public spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    size = 4,
    shape: Particle['shape'] = 'circle',
  ) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleHead];
      this.particleHead = (this.particleHead + 1) % MAX_PARTICLES;
      const angle = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.maxLife = 0.35 + Math.random() * 0.4;
      p.life = p.maxLife;
      p.size = size * (0.7 + Math.random() * 0.6);
      p.color = color;
      p.shape = shape;
    }
  }

  public spawnFloatingText(x: number, y: number, text: string, color: string) {
    const lbl = this.floatingLabels[this.labelHead];
    this.labelHead = (this.labelHead + 1) % MAX_FLOATING;
    lbl.active = true;
    lbl.x = x;
    lbl.y = y - 16;
    lbl.vy = -42;
    lbl.text = text;
    lbl.color = color;
    lbl.maxLife = 1.15;
    lbl.life = 1.15;
  }

  public triggerShake(amount: number) {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  public ingestEvents(events: GameEvent[], viewerRole: Role, isVisibleFn: (x: number, y: number) => boolean) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const key = `${ev.type}-${ev.timestamp.toFixed(3)}-${ev.x.toFixed(0)}-${ev.y.toFixed(0)}`;
      if (this.processedEventTimestamps.has(key)) continue;
      this.processedEventTimestamps.add(key);
      if (this.processedEventTimestamps.size > 120) {
        this.processedEventTimestamps.clear();
      }

      if (ev.type === 'cash-collected') {
        if (viewerRole === 'thief' || isVisibleFn(ev.x, ev.y)) {
          this.spawnParticles(ev.x, ev.y, 14, '#4ade80', 45, 135, 5, 'star');
          this.spawnParticles(ev.x, ev.y, 8, '#fde047', 35, 95, 4, 'circle');
          this.spawnFloatingText(ev.x, ev.y, ev.label ?? '+$', '#fde047');
        }
      } else if (ev.type === 'capture') {
        this.spawnParticles(ev.x, ev.y, 26, '#fbbf24', 60, 210, 6, 'star');
        this.spawnParticles(ev.x, ev.y, 16, '#38bdf8', 40, 150, 5, 'circle');
        this.spawnFloatingText(ev.x, ev.y, 'CAPTURED!', '#fbbf24');
        this.triggerShake(0.65);
      } else if (ev.type === 'decoy') {
        this.spawnParticles(ev.x, ev.y, 10, '#38bdf8', 30, 80, 6, 'ring');
        this.spawnFloatingText(ev.x, ev.y, 'SOUND DECOY!', '#38bdf8');
      } else if (ev.type === 'sprint') {
        if (viewerRole === 'thief' || isVisibleFn(ev.x, ev.y)) {
          this.spawnParticles(ev.x, ev.y, 8, '#f8fafc', 25, 70, 4.5, 'circle');
        }
      } else if (ev.type === 'scan') {
        this.spawnParticles(ev.x, ev.y, 10, '#fde047', 50, 120, 5, 'star');
      }
    }
  }

  /**
   * Pre-bakes the entire static map (garden, floors, rugs, 3D cream/blue walls,
   * shadows, furniture) onto an offscreen canvas ONCE per map load for locked 60 FPS!
   */
  private ensureStaticMapBaked(map: MapDefinition) {
    if (this.staticMapCanvas && this.cachedMapId === map.id) return;
    const ts = map.tileSize;
    const worldW = map.cols * ts;
    const worldH = map.rows * ts;

    const canvas = document.createElement('canvas');
    canvas.width = worldW;
    canvas.height = worldH;
    const ctx = canvas.getContext('2d')!;

    // 1. Outdoor Garden Background (lush dark lawn + subtle paved entrance)
    ctx.fillStyle = '#1f4d28';
    ctx.fillRect(0, 0, worldW, worldH);

    // Subtle stone walkway at bottom & top entrances
    const midCol = Math.floor(map.cols / 2);
    ctx.fillStyle = '#7c756c';
    ctx.fillRect((midCol - 2.5) * ts, (map.rows - 2) * ts, 5 * ts, 2 * ts);
    ctx.fillStyle = '#8f877d';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect((midCol - 2.2 + i * 0.95) * ts, (map.rows - 1.35) * ts, ts * 0.8, ts * 0.65);
    }

    // 2. Warm Golden-Orange Corridor Base Tiles across all interior walkable tiles
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const tile = map.grid[r][c];
        if (tile === 'floor' || tile === 'secret') {
          const x = c * ts;
          const y = r * ts;
          const isAlt = (r + c) % 2 === 0;
          ctx.fillStyle = isAlt ? '#f59f1a' : '#eb9114';
          ctx.fillRect(x, y, ts, ts);
          // Warm tile bevel line
          ctx.strokeStyle = 'rgba(180, 92, 6, 0.25)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.75, y + 0.75, ts - 1.5, ts - 1.5);
          // Inner subtle sheen
          ctx.fillStyle = 'rgba(255, 232, 163, 0.14)';
          ctx.fillRect(x + 3, y + 3, ts - 6, 4);

          if (tile === 'secret') {
            // Subtle secret passage floor hatch detail
            ctx.fillStyle = 'rgba(120, 53, 15, 0.28)';
            ctx.fillRect(x + 6, y + 6, ts - 12, ts - 12);
            ctx.strokeStyle = 'rgba(254, 243, 199, 0.42)';
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 8, y + 8, ts - 16, ts - 16);
            ctx.setLineDash([]);
          }
        }
      }
    }

    // 3. Individual Room Floor Themes & Rugs
    for (const room of map.rooms) {
      if (room.floor === 'corridor') continue;
      this.drawRoomFloor(ctx, room.x * ts, room.y * ts, room.w * ts, room.h * ts, ts, room.floor, room.rugColor);
    }

    // 4. Soft Wall Ambient Occlusion / Floor Drop Shadows cast southward & eastward
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        if (map.grid[r][c] === 'wall') {
          const x = c * ts;
          const y = r * ts;
          // Shadow cast below wall onto floor
          if (r + 1 < map.rows && map.grid[r + 1][c] !== 'wall') {
            const grad = ctx.createLinearGradient(x, y + ts, x, y + ts + 22);
            grad.addColorStop(0, 'rgba(15, 20, 38, 0.42)');
            grad.addColorStop(1, 'rgba(15, 20, 38, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(x, y + ts, ts, 22);
          }
          // Shadow cast right of wall
          if (c + 1 < map.cols && map.grid[r][c + 1] !== 'wall') {
            const grad = ctx.createLinearGradient(x + ts, y, x + ts + 14, y);
            grad.addColorStop(0, 'rgba(15, 20, 38, 0.26)');
            grad.addColorStop(1, 'rgba(15, 20, 38, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(x + ts, y, 14, ts);
          }
        }
      }
    }

    // 5. Furniture & Decor (with soft shadows and cartoon outlines)
    for (const f of map.furniture) {
      this.drawFurniture(ctx, f);
    }

    // 6. 3D-Extruded Cream Walls with Royal-Blue Accent Trim (matching references!)
    const wallLipH = 14;
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        if (map.grid[r][c] !== 'wall') continue;
        const x = c * ts;
        const y = r * ts;
        const southOpen = r + 1 < map.rows && map.grid[r + 1][c] !== 'wall';
        const northOpen = r - 1 >= 0 && map.grid[r - 1][c] !== 'wall';
        const westOpen = c - 1 >= 0 && map.grid[r][c - 1] !== 'wall';
        const eastOpen = c + 1 < map.cols && map.grid[r][c + 1] !== 'wall';

        // Warm cream wall top surface
        ctx.fillStyle = '#f6e4c1';
        ctx.fillRect(x, y, ts, ts);

        // Subtle inner beige bevel
        ctx.fillStyle = '#fff3d6';
        ctx.fillRect(x + 2, y + 2, ts - 4, 5);

        // 3D front face when south tile is open
        if (southOpen) {
          ctx.fillStyle = '#cfad7b';
          ctx.fillRect(x, y + ts - wallLipH, ts, wallLipH);
          // Royal-blue lower skirting accent stripe (signature look from references!)
          ctx.fillStyle = '#2563eb';
          ctx.fillRect(x, y + ts - 6, ts, 6);
          // Crisp separator line
          ctx.fillStyle = '#a88352';
          ctx.fillRect(x, y + ts - wallLipH, ts, 2);
        }

        // Royal blue accent edges along interior doorways / open faces
        if (eastOpen && map.grid[r][c + 1] !== 'garden') {
          ctx.fillStyle = '#3b82f6';
          ctx.fillRect(x + ts - 5, y, 5, ts);
        }
        if (westOpen && map.grid[r][c - 1] !== 'garden') {
          ctx.fillStyle = '#3b82f6';
          ctx.fillRect(x, y, 5, ts);
        }

        // Crisp dark cartoon ink outlines on exposed edges
        ctx.fillStyle = '#1b2236';
        if (northOpen) ctx.fillRect(x, y, ts, 2.5);
        if (southOpen) ctx.fillRect(x, y + ts - 2.5, ts, 2.5);
        if (westOpen) ctx.fillRect(x, y, 2.5, ts);
        if (eastOpen) ctx.fillRect(x + ts - 2.5, y, 2.5, ts);
      }
    }

    // 7. Lush Cartoon Bushes & Trees along Outdoor Garden perimeter
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        if (map.grid[r][c] !== 'garden') continue;
        // Skip walkway center gap
        if (r >= map.rows - 2 && Math.abs(c - midCol) <= 2) continue;
        const cx = (c + 0.5) * ts;
        const cy = (r + 0.5) * ts;
        const seed = (r * 37 + c * 17) % 11;
        this.drawGardenBush(ctx, cx + (seed - 5) * 1.6, cy + ((seed * 3) % 7 - 3) * 1.4, 24 + (seed % 7));
      }
    }

    // 8. Entrance Lantern Posts
    for (const l of map.lanterns) {
      ctx.fillStyle = '#3b2616';
      ctx.strokeStyle = '#141826';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, l.x - 9, l.y - 9, 18, 18, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    this.staticMapCanvas = canvas;
    this.cachedMapId = map.id;
  }

  private drawRoomFloor(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ts: number,
    style: RoomFloorStyle,
    rugColor?: string,
  ) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    if (style === 'living' || style === 'bedroom-blue' || style === 'bedroom-pink') {
      // Rich warm wood planks
      ctx.fillStyle = style === 'bedroom-blue' ? '#8c613e' : '#b87a4b';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(72, 41, 18, 0.35)';
      ctx.lineWidth = 1.5;
      for (let py = y; py < y + h; py += 14) {
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x + w, py);
        ctx.stroke();
      }
    } else if (style === 'office') {
      // Lush olive-green study carpet (matches reference top-center room!)
      ctx.fillStyle = '#6da330';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      for (let gx = x; gx < x + w; gx += 16) {
        ctx.fillRect(gx, y, 8, h);
      }
    } else if (style === 'kitchen') {
      // Blue-and-white checkered tile (matches reference top-right room!)
      const cell = ts / 2;
      for (let ry = 0; ry < h; ry += cell) {
        for (let rx = 0; rx < w; rx += cell) {
          const alt = (Math.floor(rx / cell) + Math.floor(ry / cell)) % 2 === 0;
          ctx.fillStyle = alt ? '#85b9e3' : '#6ca2d0';
          ctx.fillRect(x + rx, y + ry, cell, cell);
        }
      }
    } else if (style === 'library') {
      // Deep regal purple carpet (matches reference mid-left room!)
      ctx.fillStyle = '#8546a3';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = x; gx < x + w; gx += 20) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
    } else if (style === 'bathroom') {
      // Bright sky-blue ceramic tiles
      ctx.fillStyle = '#5ba7df';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.5;
      for (let gx = x; gx < x + w; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy < y + h; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    } else if (style === 'vault' || style === 'security') {
      // Steel slate concrete tiles
      ctx.fillStyle = style === 'vault' ? '#5d6b7d' : '#64748b';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 1.5;
      for (let gx = x; gx < x + w; gx += ts) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      for (let gy = y; gy < y + h; gy += ts) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    } else if (style === 'storage') {
      ctx.fillStyle = '#a89f91';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(60, 52, 42, 0.2)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    } else if (style === 'marble' || style === 'gallery' || style === 'atrium') {
      const cell = ts;
      for (let ry = 0; ry < h; ry += cell) {
        for (let rx = 0; rx < w; rx += cell) {
          const alt = (Math.floor(rx / cell) + Math.floor(ry / cell)) % 2 === 0;
          ctx.fillStyle =
            style === 'gallery'
              ? alt
                ? '#e6c79c'
                : '#d9b686'
              : style === 'atrium'
                ? alt
                  ? '#f1dfb9'
                  : '#e5cf9f'
                : alt
                  ? '#e2e8f0'
                  : '#cbd5e1';
          ctx.fillRect(x + rx, y + ry, cell, cell);
        }
      }
    }

    // Optional patterned area rug
    if (rugColor) {
      const padX = Math.min(28, w * 0.14);
      const padY = Math.min(24, h * 0.16);
      ctx.fillStyle = rugColor;
      drawRoundedRect(ctx, x + padX, y + padY, w - padX * 2, h - padY * 2, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, x + padX + 6, y + padY + 6, w - (padX + 6) * 2, h - (padY + 6) * 2, 4);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawGardenBush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.fillStyle = 'rgba(8, 22, 12, 0.45)';
    ctx.beginPath();
    ctx.arc(x + 3, y + 5, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1c5e27';
    ctx.strokeStyle = '#0d2b12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2d8a39';
    ctx.beginPath();
    ctx.arc(x - r * 0.22, y - r * 0.22, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#47b854';
    ctx.beginPath();
    ctx.arc(x - r * 0.32, y - r * 0.32, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawFurniture(ctx: CanvasRenderingContext2D, f: FurnitureItem) {
    const { x, y, w, h, kind } = f;
    ctx.save();

    // Soft grounded shadow under furniture
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    drawRoundedRect(ctx, x + 4, y + 5, w, h, 8);
    ctx.fill();

    const outline = '#1b2236';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;

    switch (kind) {
      case 'sofa-red':
      case 'armchair-red':
      case 'armchair-blue': {
        const isBlue = kind === 'armchair-blue';
        ctx.fillStyle = isBlue ? '#2563eb' : '#b91c1c';
        drawRoundedRect(ctx, x, y, w, h, 9);
        ctx.fill();
        ctx.stroke();
        // Cushions
        ctx.fillStyle = isBlue ? '#3b82f6' : '#dc2626';
        drawRoundedRect(ctx, x + 6, y + 10, w - 12, h - 15, 6);
        ctx.fill();
        // Accent pillow on sofa
        if (kind === 'sofa-red') {
          ctx.fillStyle = '#facc15';
          drawRoundedRect(ctx, x + w - 26, y + 12, 16, 16, 4);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'coffee-table':
      case 'dining-table': {
        if (kind === 'dining-table') {
          // Chairs tucked around
          ctx.fillStyle = '#92400e';
          const cx = x + w / 2;
          const cy = y + h / 2;
          const chR = 11;
          for (const [ox, oy] of [
            [cx - w * 0.44, cy],
            [cx + w * 0.44, cy],
            [cx, cy - h * 0.42],
            [cx, cy + h * 0.42],
          ]) {
            ctx.beginPath();
            ctx.arc(ox, oy, chR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          // Round checkered tablecloth
          const rad = Math.min(w, h) * 0.43;
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fef2f2';
          ctx.beginPath();
          ctx.arc(cx, cy, rad * 0.65, 0, Math.PI * 2);
          ctx.fill();
          // Fruit bowl center
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(cx, cy, 8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#9a5b2c';
          drawRoundedRect(ctx, x, y, w, h, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#b7743f';
          drawRoundedRect(ctx, x + 5, y + 5, w - 10, h - 10, 5);
          ctx.fill();
        }
        break;
      }

      case 'desk-exec':
      case 'security-desk':
      case 'counter-shop': {
        ctx.fillStyle = kind === 'desk-exec' ? '#854d0e' : '#334155';
        drawRoundedRect(ctx, x, y, w, h, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = kind === 'desk-exec' ? '#a16207' : '#475569';
        drawRoundedRect(ctx, x + 4, y + 4, w - 8, h - 8, 4);
        ctx.fill();
        if (kind === 'desk-exec') {
          // Open white book / laptop on desk
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(x + w * 0.36, y + h * 0.22, w * 0.28, h * 0.56);
          ctx.strokeRect(x + w * 0.36, y + h * 0.22, w * 0.28, h * 0.56);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(x + w * 0.49, y + h * 0.22, 2, h * 0.56);
        } else {
          // Security monitors
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(x + 14, y + 8, 22, 12);
          ctx.fillRect(x + w - 36, y + 8, 22, 12);
        }
        break;
      }

      case 'bookshelf': {
        ctx.fillStyle = '#713f12';
        drawRoundedRect(ctx, x, y, w, h, 4);
        ctx.fill();
        ctx.stroke();
        const bookColors = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7'];
        const count = Math.max(4, Math.floor((w - 10) / 10));
        for (let i = 0; i < count; i++) {
          ctx.fillStyle = bookColors[i % bookColors.length];
          ctx.fillRect(x + 6 + i * ((w - 12) / count), y + 6, (w - 14) / count - 2, h - 12);
        }
        break;
      }

      case 'bed-blue':
      case 'bed-pink': {
        const isPink = kind === 'bed-pink';
        ctx.fillStyle = '#78350f';
        drawRoundedRect(ctx, x, y, w, h, 7);
        ctx.fill();
        ctx.stroke();
        // Blanket
        ctx.fillStyle = isPink ? '#ec4899' : '#2563eb';
        drawRoundedRect(ctx, x + 5, y + 5, w - 10, h - 10, 5);
        ctx.fill();
        // Folded sheet & pillows
        ctx.fillStyle = '#f8fafc';
        if (w > h) {
          drawRoundedRect(ctx, x + w - 26, y + 9, 17, h - 18, 4);
          ctx.fill();
          ctx.stroke();
        } else {
          drawRoundedRect(ctx, x + 9, y + 9, w - 18, 20, 4);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'vault-safe': {
        ctx.fillStyle = '#475569';
        drawRoundedRect(ctx, x, y, w, h, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#64748b';
        drawRoundedRect(ctx, x + 7, y + 7, w - 14, h - 14, 5);
        ctx.fill();
        // Vault spinning lock wheel
        const cx = x + w / 2;
        const cy = y + h / 2;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.min(w, h) * 0.26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy);
        ctx.lineTo(cx + 12, cy);
        ctx.moveTo(cx, cy - 12);
        ctx.lineTo(cx, cy + 12);
        ctx.stroke();
        break;
      }

      case 'gold-shelf': {
        ctx.fillStyle = '#475569';
        drawRoundedRect(ctx, x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();
        // Stacked gold bars
        ctx.fillStyle = '#fbbf24';
        for (let i = 0; i < 3; i++) {
          drawRoundedRect(ctx, x + 8 + i * ((w - 16) / 3), y + 9, (w - 22) / 3, h - 18, 3);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'crate-stack': {
        ctx.fillStyle = '#b45309';
        drawRoundedRect(ctx, x, y, w, h, 4);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 5);
        ctx.lineTo(x + w - 5, y + h - 5);
        ctx.moveTo(x + w - 5, y + 5);
        ctx.lineTo(x + 5, y + h - 5);
        ctx.stroke();
        break;
      }

      case 'fridge':
      case 'counter-sink':
      case 'stove': {
        ctx.fillStyle = kind === 'fridge' ? '#cbd5e1' : '#92400e';
        drawRoundedRect(ctx, x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();
        if (kind === 'stove') {
          ctx.fillStyle = '#1e293b';
          const r = 7;
          ctx.beginPath();
          ctx.arc(x + w * 0.3, y + h * 0.35, r, 0, Math.PI * 2);
          ctx.arc(x + w * 0.7, y + h * 0.35, r, 0, Math.PI * 2);
          ctx.arc(x + w * 0.3, y + h * 0.72, r, 0, Math.PI * 2);
          ctx.arc(x + w * 0.7, y + h * 0.72, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (kind === 'counter-sink') {
          ctx.fillStyle = '#94a3b8';
          drawRoundedRect(ctx, x + w * 0.3, y + 7, w * 0.4, h - 14, 4);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'toilet':
      case 'bath-sink':
      case 'shower': {
        ctx.fillStyle = kind === 'shower' ? '#bae6fd' : '#f8fafc';
        drawRoundedRect(ctx, x, y, w, h, kind === 'toilet' ? 12 : 6);
        ctx.fill();
        ctx.stroke();
        if (kind === 'shower') {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
        }
        break;
      }

      case 'plant': {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const rad = Math.min(w, h) * 0.48;
        // Terracotta pot rim
        ctx.fillStyle = '#b45309';
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Lush cartoon leaves
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          ctx.fillStyle = i % 2 === 0 ? '#22c55e' : '#16a34a';
          ctx.beginPath();
          ctx.ellipse(
            cx + Math.cos(a) * rad * 0.48,
            cy + Math.sin(a) * rad * 0.48,
            rad * 0.48,
            rad * 0.24,
            a,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.stroke();
        }
        break;
      }

      case 'lamp': {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const rad = Math.min(w, h) * 0.42;
        // Warm glow halo
        const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad * 2.5);
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.42)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'globe': {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const rad = Math.min(w, h) * 0.44;
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 3, rad * 0.45, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'display-case': {
        ctx.fillStyle = '#bae6fd';
        drawRoundedRect(ctx, x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, 8, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'statue': {
        ctx.fillStyle = '#e2e8f0';
        drawRoundedRect(ctx, x + 4, y + 4, w - 8, h - 8, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, w * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }

      default: {
        ctx.fillStyle = '#78350f';
        drawRoundedRect(ctx, x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();
        break;
      }
    }

    ctx.restore();
  }

  /**
   * Main 60 FPS frame draw routine.
   */
  public render(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    map: MapDefinition,
    sim: SimState,
    viewerId: string,
    dt: number,
    quality: 'low' | 'medium' | 'high' = 'high',
    isTitleShowcase = false,
  ) {
    this.ensureStaticMapBaked(map);
    const staticCanvas = this.staticMapCanvas!;
    const worldW = map.cols * map.tileSize;
    const worldH = map.rows * map.tileSize;

    const viewer = sim.players.find((p) => p.id === viewerId) ?? sim.players[0];
    const viewerRole: Role = isTitleShowcase ? 'thief' : (viewer?.role ?? 'thief');

    // Determine camera scale so mobile (portrait & landscape) and desktop see an ideal tactical area
    const minDim = Math.min(viewW, viewH);
    const baseZoom =
      minDim < 460
        ? Math.max(0.64, Math.min(0.86, minDim / 500))
        : Math.max(0.74, Math.min(1.14, Math.min(viewW / 1180, viewH / 660)));
    const zoom = isTitleShowcase ? Math.max(viewW / worldW, viewH / worldH) * 1.02 : baseZoom;

    const visWorldW = viewW / zoom;
    const visWorldH = viewH / zoom;

    // Smooth camera tracking clamped to map bounds (no jitter!)
    let targetCamX = worldW / 2 - visWorldW / 2;
    let targetCamY = worldH / 2 - visWorldH / 2;

    if (!isTitleShowcase && viewer) {
      targetCamX = viewer.x - visWorldW / 2;
      targetCamY = viewer.y - visWorldH / 2;
    } else if (isTitleShowcase) {
      const t = performance.now() * 0.00022;
      targetCamX = worldW / 2 - visWorldW / 2 + Math.sin(t) * Math.max(0, (worldW - visWorldW) * 0.42);
      targetCamY = worldH / 2 - visWorldH / 2 + Math.cos(t * 0.8) * Math.max(0, (worldH - visWorldH) * 0.35);
    }

    const clampCamX =
      visWorldW >= worldW
        ? (worldW - visWorldW) / 2
        : Math.max(0, Math.min(worldW - visWorldW, targetCamX));
    const clampCamY =
      visWorldH >= worldH
        ? (worldH - visWorldH) / 2
        : Math.max(0, Math.min(worldH - visWorldH, targetCamY));

    if (!this.camInitialized) {
      this.camX = clampCamX;
      this.camY = clampCamY;
      this.camInitialized = true;
    } else {
      const damp = 1 - Math.exp(-10 * dt);
      this.camX += (clampCamX - this.camX) * damp;
      this.camY += (clampCamY - this.camY) * damp;
    }

    // Decaying trauma camera shake (only on captures, zero shake during normal movement!)
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0.001) {
      const mag = this.shakeTrauma * this.shakeTrauma * 12;
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    }

    const policeOfficers = sim.players.filter((p) => p.role === 'police');
    const rayCount = quality === 'low' ? 40 : quality === 'medium' ? 56 : 78;

    const isVisibleToPolice = (tx: number, ty: number, r = 14): boolean => {
      if (viewerRole === 'thief' || sim.phase === 'ended' || isTitleShowcase) return true;
      for (const cop of policeOfficers) {
        const range =
          (cop.abilities.scanActiveUntil > sim.elapsed
            ? FLASHLIGHT_SCAN_TILES
            : FLASHLIGHT_BASE_TILES) * map.tileSize;
        if (
          isTargetVisibleToPolice(
            map,
            cop.x,
            cop.y,
            cop.facing,
            range,
            tx,
            ty,
            r,
            FLASHLIGHT_FOV_RAD,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    // Ingest new sim events into pooled particles & floating text
    this.ingestEvents(sim.events, viewerRole, (x, y) => isVisibleToPolice(x, y, 16));

    // Clear canvas backdrop
    ctx.fillStyle = '#0b1020';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-this.camX + shakeX, -this.camY + shakeY);

    // 1. Single fast GPU-friendly viewport-clipped blit of the pre-baked static mansion map!
    const srcX = Math.max(0, Math.floor(this.camX - 24));
    const srcY = Math.max(0, Math.floor(this.camY - 24));
    const srcW = Math.min(worldW - srcX, Math.ceil(visWorldW + 48));
    const srcH = Math.min(worldH - srcY, Math.ceil(visWorldH + 48));
    if (srcW > 0 && srcH > 0) {
      ctx.drawImage(staticCanvas, srcX, srcY, srcW, srcH, srcX, srcY, srcW, srcH);
    }

    const nowSec = performance.now() * 0.001;

    // 2. Animated warm entrance lantern halos (pre-baked glow sprite for 60fps!)
    for (const l of map.lanterns) {
      const r = 60 * (0.94 + Math.sin(nowSec * 5 + l.x) * 0.06);
      ctx.drawImage(this.glowSprites.lantern, l.x - r, l.y - r, r * 2, r * 2);
    }

    // 3. Draw Police flashlight cones on lit floor (in Thief view or Showcase)
    if (viewerRole === 'thief' || isTitleShowcase) {
      for (const cop of policeOfficers) {
        const isScan = cop.abilities.scanActiveUntil > sim.elapsed;
        const range = (isScan ? FLASHLIGHT_SCAN_TILES : FLASHLIGHT_BASE_TILES) * map.tileSize;
        const poly = computeFlashlightPolygon(
          map,
          cop.x,
          cop.y,
          cop.facing,
          FLASHLIGHT_FOV_RAD,
          range,
          rayCount,
        );
        this.drawFlashlightBeam(ctx, cop, poly, range, isScan, false);
        this.drawAwarenessRing(ctx, cop.x, cop.y, isScan ? 148 : 112);
      }

      // Draw short blue dotted movement direction arrow for Police (matches references!)
      for (const cop of policeOfficers) {
        this.drawPoliceDirectionArrow(ctx, cop, map, nowSec);
      }
    }

    // 4. Investigation Clues (glowing blue footprints & golden looted silhouettes)
    for (const fp of sim.footprints) {
      if (!isVisibleToPolice(fp.x, fp.y, 8)) continue;
      const alpha = Math.max(0, Math.min(1, (fp.expiresAt - sim.elapsed) / 2.5));
      ctx.save();
      ctx.translate(fp.x, fp.y);
      ctx.rotate(fp.angle);
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const clue of sim.collectionClues) {
      if (!isVisibleToPolice(clue.x, clue.y, 16)) continue;
      const alpha = Math.max(0, Math.min(1, (clue.expiresAt - sim.elapsed) / 3));
      const pulse = 1 + Math.sin(nowSec * 7) * 0.08;
      ctx.save();
      ctx.translate(clue.x, clue.y);
      ctx.scale(pulse, pulse);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      drawRoundedRect(ctx, -16, -11, 32, 22, 5);
      ctx.stroke();
      ctx.setLineDash([]);
      // Small golden exclamation sparkle
      ctx.fillStyle = '#fbbf24';
      ctx.font = '700 13px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -16);
      ctx.restore();
    }

    // 5. Decoy Acoustic Pings (visible sonar rings to both Thief and nearby Police!)
    for (const dec of sim.decoys) {
      const age = sim.elapsed - dec.createdAt;
      const ringR = 14 + ((age * 70) % 72);
      const alpha = Math.max(0, 1 - ringR / 86);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(dec.x, dec.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(dec.x, dec.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 6. Glowing Cash Bundles, Gold Bars & Rare Diamonds
    for (let i = 0; i < sim.cashItems.length; i++) {
      const item = sim.cashItems[i];
      if (item.collected) continue;
      if (!isVisibleToPolice(item.x, item.y, 16)) continue;
      this.drawCashItem(ctx, item, nowSec);
    }

    // 7. Characters (Thieves & Police — strictly hiding unlit Thieves in Police view!)
    for (let i = 0; i < sim.players.length; i++) {
      const p = sim.players[i];
      if (p.role === 'thief' && viewerRole === 'police' && !p.captured) {
        if (!isVisibleToPolice(p.x, p.y, p.radius)) {
          continue; // STRICT FOG OF WAR: hidden thief is never drawn!
        }
      }
      this.drawCharacter(ctx, p, sim.elapsed, p.id === viewerId);
    }

    // 8. Pooled Particles & Floating Text
    this.updateAndDrawParticles(ctx, dt);
    this.updateAndDrawLabels(ctx, dt);

    ctx.restore();

    // 9. Police Dynamic Fog-of-War & Raycasted Flashlight Mask (screen-space offscreen composite!)
    if (viewerRole === 'police' && !isTitleShowcase && sim.phase !== 'ended') {
      this.renderPoliceFogOverlay(
        ctx,
        viewW,
        viewH,
        zoom,
        shakeX,
        shakeY,
        map,
        sim,
        policeOfficers,
        rayCount,
      );
    }

    // 10. Thief Off-Screen Police Edge Indicator (replaces minimap cleanly!)
    if (viewerRole === 'thief' && !isTitleShowcase && sim.phase === 'playing') {
      for (const cop of policeOfficers) {
        const sx = (cop.x - this.camX) * zoom;
        const sy = (cop.y - this.camY) * zoom;
        const pad = 42;
        if (sx < pad || sx > viewW - pad || sy < pad || sy > viewH - pad) {
          this.drawOffscreenPolicePointer(ctx, viewW, viewH, sx, sy);
        }
      }
    }
  }

  private renderPoliceFogOverlay(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    zoom: number,
    shakeX: number,
    shakeY: number,
    map: MapDefinition,
    sim: SimState,
    policeOfficers: PlayerEntity[],
    rayCount: number,
  ) {
    // Render fog mask at 0.5x resolution (4x faster pixel fill, silky 60fps & soft edges!)
    const fogScale = 0.5;
    const targetW = Math.max(1, Math.floor(viewW * fogScale));
    const targetH = Math.max(1, Math.floor(viewH * fogScale));
    if (this.fogCanvas.width !== targetW || this.fogCanvas.height !== targetH) {
      this.fogCanvas.width = targetW;
      this.fogCanvas.height = targetH;
    }

    const fctx = this.fogCtx;
    fctx.save();
    fctx.globalCompositeOperation = 'source-over';
    fctx.clearRect(0, 0, targetW, targetH);

    // Deep midnight fog veil outside flashlight (matches Reference Image 1!)
    fctx.fillStyle = 'rgba(6, 10, 22, 0.90)';
    fctx.fillRect(0, 0, targetW, targetH);

    fctx.scale(zoom * fogScale, zoom * fogScale);
    fctx.translate(-this.camX + shakeX, -this.camY + shakeY);

    // Cut out raycasted visibility polygons with smooth feathering
    fctx.globalCompositeOperation = 'destination-out';

    const cachedPolys: { cop: PlayerEntity; poly: Vec2[]; range: number; isScan: boolean }[] = [];

    for (const cop of policeOfficers) {
      const isScan = cop.abilities.scanActiveUntil > sim.elapsed;
      const range = (isScan ? FLASHLIGHT_SCAN_TILES : FLASHLIGHT_BASE_TILES) * map.tileSize;
      const conePoly = computeFlashlightPolygon(
        map,
        cop.x,
        cop.y,
        cop.facing,
        FLASHLIGHT_FOV_RAD,
        range,
        rayCount,
      );
      cachedPolys.push({ cop, poly: conePoly, range, isScan });

      // Flashlight cone cutout with soft distance falloff
      const coneGrad = fctx.createRadialGradient(cop.x, cop.y, 16, cop.x, cop.y, range);
      coneGrad.addColorStop(0, 'rgba(0,0,0,1)');
      coneGrad.addColorStop(0.74, 'rgba(0,0,0,0.96)');
      coneGrad.addColorStop(1, 'rgba(0,0,0,0.08)');
      fctx.fillStyle = coneGrad;
      fctx.beginPath();
      fctx.moveTo(conePoly[0].x, conePoly[0].y);
      for (let i = 1; i < conePoly.length; i++) {
        fctx.lineTo(conePoly[i].x, conePoly[i].y);
      }
      fctx.closePath();
      fctx.fill();

      // Tight wall-clipped ambient circle right around the officer so sprite stays readable
      const ambR = 96;
      const ambPoly = computeAmbientCirclePolygon(map, cop.x, cop.y, ambR, 28);
      const ambGrad = fctx.createRadialGradient(cop.x, cop.y, 10, cop.x, cop.y, ambR);
      ambGrad.addColorStop(0, 'rgba(0,0,0,0.98)');
      ambGrad.addColorStop(0.6, 'rgba(0,0,0,0.72)');
      ambGrad.addColorStop(1, 'rgba(0,0,0,0)');
      fctx.fillStyle = ambGrad;
      fctx.beginPath();
      fctx.moveTo(ambPoly[0].x, ambPoly[0].y);
      for (let i = 1; i < ambPoly.length; i++) {
        fctx.lineTo(ambPoly[i].x, ambPoly[i].y);
      }
      fctx.closePath();
      fctx.fill();
    }
    fctx.restore();

    // Composite fog smoothly onto full viewport
    ctx.drawImage(this.fogCanvas, 0, 0, targetW, targetH, 0, 0, viewW, viewH);

    // Draw warm yellow-white flashlight glow beam & crisp white dashed ring on top
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-this.camX + shakeX, -this.camY + shakeY);
    for (const item of cachedPolys) {
      this.drawFlashlightBeam(ctx, item.cop, item.poly, item.range, item.isScan, true);
      this.drawAwarenessRing(ctx, item.cop.x, item.cop.y, item.isScan ? 156 : 122);
    }
    ctx.restore();
  }

  private drawFlashlightBeam(
    ctx: CanvasRenderingContext2D,
    cop: PlayerEntity,
    poly: Vec2[],
    range: number,
    isScan: boolean,
    isPolicePerspective: boolean,
  ) {
    if (poly.length < 3) return;
    const style = cop.customization.flashlightStyle;
    const beamRgb =
      style === 'arctic-beam'
        ? '200, 240, 255'
        : style === 'amber-gold'
          ? '255, 200, 95'
          : '255, 244, 158';

    const alphaTop = isPolicePerspective ? (isScan ? 0.44 : 0.34) : 0.3;
    const grad = ctx.createRadialGradient(cop.x, cop.y, 8, cop.x, cop.y, range);
    grad.addColorStop(0, `rgba(${beamRgb}, ${alphaTop})`);
    grad.addColorStop(0.55, `rgba(${beamRgb}, ${(alphaTop * 0.55).toFixed(2)})`);
    grad.addColorStop(1, `rgba(${beamRgb}, 0)`);

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) {
      ctx.lineTo(poly[i].x, poly[i].y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawAwarenessRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawPoliceDirectionArrow(
    ctx: CanvasRenderingContext2D,
    cop: PlayerEntity,
    map: MapDefinition,
    nowSec: number,
  ) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const pts: Vec2[] = [{ x: cop.x, y: cop.y }];
    if (cop.isAI && cop.aiPathPreview && cop.aiPathPreview.length > 0) {
      // Optional short upcoming patrol route for AI Police (as requested!)
      for (let i = 0; i < Math.min(4, cop.aiPathPreview.length); i++) {
        pts.push(cop.aiPathPreview[i]);
      }
    } else {
      // Human Police: ONLY current movement direction (no impossible prediction!)
      const len = map.tileSize * 1.85;
      pts.push({
        x: cop.x + Math.cos(cop.facing) * len,
        y: cop.y + Math.sin(cop.facing) * len,
      });
    }

    if (pts.length >= 2) {
      // Crisp white outer border + bright sky-blue animated dash
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -nowSec * 36;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([]);

      // Arrowhead at tip
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
      ctx.translate(last.x, last.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawCashItem(ctx: CanvasRenderingContext2D, item: CashItem, nowSec: number) {
    const bob = Math.sin(nowSec * 4.2 + item.x * 0.05) * 2.5;
    const pulse = 0.92 + Math.sin(nowSec * 5 + item.y * 0.04) * 0.12;
    const cx = item.x;
    const cy = item.y + bob;

    ctx.save();
    ctx.translate(cx, cy);

    // Radiant loot aura (pre-baked glow sprite — 20x faster than per-frame gradients!)
    const glowImg =
      item.kind === 'diamond'
        ? this.glowSprites.cyan
        : item.kind === 'gold-bar'
          ? this.glowSprites.gold
          : this.glowSprites.green;
    const auraR = (item.kind === 'diamond' ? 29 : item.kind === 'gold-bar' ? 27 : 24) * pulse;
    ctx.drawImage(glowImg, -auraR, -auraR, auraR * 2, auraR * 2);

    // Contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 12 - bob * 0.5, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.2;

    if (item.kind === 'diamond') {
      // Rare Diamond ($2,500)
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(13, -3);
      ctx.lineTo(0, 13);
      ctx.lineTo(-13, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(7, -3);
      ctx.lineTo(0, 2);
      ctx.lineTo(-7, -3);
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === 'gold-bar') {
      // Gold Bar ($1,000)
      ctx.rotate(-0.18);
      ctx.fillStyle = '#d97706';
      drawRoundedRect(ctx, -15, -7, 30, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      drawRoundedRect(ctx, -12, -10, 24, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.7;
      ctx.fillRect(-8, -7, 10, 3);
      ctx.globalAlpha = 1;
    } else {
      // Glowing Green Cash Stack ($100 / $250 / $500)
      const scale = item.kind === 'large' ? 1.15 : item.kind === 'medium' ? 1.02 : 0.9;
      ctx.scale(scale, scale);
      ctx.rotate(-0.28);
      // Lower bill stack thickness
      ctx.fillStyle = '#15803d';
      drawRoundedRect(ctx, -15, -5, 30, 16, 4);
      ctx.fill();
      ctx.stroke();
      // Top bill face
      ctx.fillStyle = '#4ade80';
      drawRoundedRect(ctx, -15, -10, 30, 15, 4);
      ctx.fill();
      ctx.stroke();
      // Cream paper currency strap
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-4.5, -10, 9, 15);
      ctx.strokeRect(-4.5, -10, 9, 15);
      // Green emblem center
      ctx.fillStyle = '#166534';
      ctx.beginPath();
      ctx.arc(0, -2.5, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawCharacter(
    ctx: CanvasRenderingContext2D,
    p: PlayerEntity,
    elapsed: number,
    isSelf: boolean,
  ) {
    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle self-highlight ground ring
    if (isSelf && !p.captured) {
      ctx.strokeStyle = p.role === 'police' ? 'rgba(96, 165, 250, 0.7)' : 'rgba(74, 222, 128, 0.75)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sneaking stealth ring
    if (p.role === 'thief' && p.abilities.sneaking && !p.captured) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Sprint trail aura
    if (p.abilities.sprintActiveUntil > elapsed && !p.captured) {
      ctx.fillStyle = p.role === 'police' ? 'rgba(56, 189, 248, 0.25)' : 'rgba(250, 204, 21, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Contact shadow
    ctx.fillStyle = 'rgba(10, 14, 28, 0.42)';
    ctx.beginPath();
    ctx.ellipse(2, 5, p.radius * 1.05, p.radius * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rotate character to face movement direction smoothly with bold cartoon silhouette scale
    ctx.rotate(p.facing);
    ctx.scale(p.squashX * 1.22, p.squashY * 1.22);

    if (p.captured) {
      ctx.globalAlpha = 0.6;
    }

    const stride = p.animState === 'idle' || p.captured ? 0 : Math.sin(p.walkCycle) * 7.5;
    const outline = '#111827';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;

    // 1. Animated Black Shoes (distance-synced gait!)
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.ellipse(stride, -7, 6.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-stride, 7, 6.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (p.role === 'police') {
      const skin = p.customization.policeSkin;
      const uniformMain =
        skin === 'midnight-swat'
          ? '#1e293b'
          : skin === 'crimson-chief'
            ? '#991b1b'
            : '#2563eb';
      const uniformAccent =
        skin === 'midnight-swat'
          ? '#38bdf8'
          : skin === 'gold-captain'
            ? '#fbbf24'
            : '#1d4ed8';

      // Left arm swinging
      ctx.fillStyle = uniformMain;
      ctx.beginPath();
      ctx.ellipse(-stride * 0.4 + 2, -13, 6.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Right arm extended holding handheld flashlight
      ctx.fillStyle = uniformMain;
      ctx.beginPath();
      ctx.ellipse(6, 12, 7.5, 4.5, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Handheld metallic flashlight
      ctx.fillStyle = '#475569';
      drawRoundedRect(ctx, 10, 9.5, 11, 5.5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(19, 10, 3, 4.5);

      // Shoulders / Torso
      ctx.fillStyle = uniformMain;
      drawRoundedRect(ctx, -10, -13, 19, 26, 8);
      ctx.fill();
      ctx.stroke();

      // Shoulder epaulets
      ctx.fillStyle = uniformAccent;
      ctx.fillRect(-4, -12, 7, 4);
      ctx.fillRect(-4, 8, 7, 4);

      // Head + Blue Police Cap + Golden Badge
      ctx.fillStyle = '#fcd5b5';
      ctx.beginPath();
      ctx.arc(3, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cap visor (front)
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(9, 0, 5.5, 7, 0, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.stroke();

      // Cap crown
      ctx.fillStyle = skin === 'midnight-swat' ? '#0f172a' : skin === 'crimson-chief' ? '#7f1d1d' : '#1d4ed8';
      ctx.beginPath();
      ctx.arc(1, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Golden precinct cap badge
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(6.5, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const skin = p.customization.thiefSkin;
      const bag = p.customization.bagStyle;
      const bagColor =
        bag === 'gold-duffel' ? '#d97706' : bag === 'emerald-pack' ? '#059669' : '#a16207';

      // Slung money bag on back (visibly puffs up with loot!)
      const bagScale = 1 + Math.min(0.45, p.bundlesCollected * 0.06);
      ctx.fillStyle = bagColor;
      ctx.beginPath();
      ctx.ellipse(-11, 5, 7.5 * bagScale, 6.2 * bagScale, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '700 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('$', -11, 8);

      // Arms swinging
      const armColor =
        skin === 'shadow-ninja'
          ? '#0f172a'
          : skin === 'royal-phantom'
            ? '#581c87'
            : skin === 'neon-bandit'
              ? '#065f46'
              : '#f8fafc';
      ctx.fillStyle = armColor;
      ctx.beginPath();
      ctx.ellipse(-stride * 0.45 + 3, -12, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(stride * 0.45 + 3, 12, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Torso (black-and-white classic stripes or cosmetic outfit)
      ctx.save();
      drawRoundedRect(ctx, -9, -12, 18, 24, 8);
      ctx.clip();
      ctx.fillStyle =
        skin === 'shadow-ninja'
          ? '#1e293b'
          : skin === 'royal-phantom'
            ? '#581c87'
            : skin === 'neon-bandit'
              ? '#065f46'
              : '#f8fafc';
      ctx.fillRect(-10, -13, 20, 26);
      if (skin === 'classic-stripe') {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(-10, -10, 20, 4.5);
        ctx.fillRect(-10, -1, 20, 4.5);
        ctx.fillRect(-10, 7.5, 20, 4.5);
      } else {
        ctx.fillStyle =
          skin === 'shadow-ninja' ? '#ef4444' : skin === 'royal-phantom' ? '#e2e8f0' : '#34d399';
        ctx.fillRect(-2, -13, 4, 26);
      }
      ctx.restore();
      drawRoundedRect(ctx, -9, -12, 18, 24, 8);
      ctx.stroke();

      // Head + Eye Mask + Black Beanie
      ctx.fillStyle = '#fcd5b5';
      ctx.beginPath();
      ctx.arc(3.5, 0, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Black eye mask across front of face
      ctx.fillStyle = '#09090b';
      drawRoundedRect(ctx, 6.5, -6.5, 4.5, 13, 2);
      ctx.fill();

      // Knit Beanie covering back/top of head
      ctx.fillStyle = skin === 'royal-phantom' ? '#3b0764' : '#18181b';
      ctx.beginPath();
      ctx.arc(0.5, 0, 9.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Beanie ribbed cuff seam
      ctx.strokeStyle = skin === 'shadow-ninja' ? '#ef4444' : '#3f3f46';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(2.5, 0, 7.5, -1.1, 1.1);
      ctx.stroke();
    }

    ctx.restore();

    // Nameplate above non-self players (or captured badge)
    if (!isSelf || p.captured) {
      ctx.save();
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(11, 16, 32, 0.92)';
      const tag = p.captured ? `${p.name} (CAUGHT)` : p.name;
      ctx.strokeText(tag, p.x, p.y - 24);
      ctx.fillStyle = p.captured ? '#f87171' : p.role === 'police' ? '#93c5fd' : '#86efac';
      ctx.fillText(tag, p.x, p.y - 24);
      ctx.restore();
    }
  }

  private drawOffscreenPolicePointer(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    sx: number,
    sy: number,
  ) {
    const cx = viewW / 2;
    const cy = viewH / 2;
    const ang = Math.atan2(sy - cy, sx - cx);
    const padX = viewW / 2 - 46;
    const padY = viewH / 2 - 64;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const tX = Math.abs(cos) > 0.001 ? padX / Math.abs(cos) : 9999;
    const tY = Math.abs(sin) > 0.001 ? padY / Math.abs(sin) : 9999;
    const t = Math.min(tX, tY);
    const px = cx + cos * t;
    const py = cy + sin * t;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.fillStyle = '#2563eb';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dt: number) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (2.2 - alpha), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private updateAndDrawLabels(ctx: CanvasRenderingContext2D, dt: number) {
    ctx.save();
    ctx.font = '700 16px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < MAX_FLOATING; i++) {
      const lbl = this.floatingLabels[i];
      if (!lbl.active) continue;
      lbl.life -= dt;
      if (lbl.life <= 0) {
        lbl.active = false;
        continue;
      }
      lbl.y += lbl.vy * dt;
      const alpha = Math.min(1, (lbl.life / lbl.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0b1020';
      ctx.strokeText(lbl.text, lbl.x, lbl.y);
      ctx.fillStyle = lbl.color;
      ctx.fillText(lbl.text, lbl.x, lbl.y);
    }
    ctx.restore();
  }
}

export function isWallTileAt(map: MapDefinition, c: number, r: number): boolean {
  return isTileOpaque(map, c, r);
}
