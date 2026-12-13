import React, { useRef, useState } from 'react';

export type ControlScale = 'mobile-landscape' | 'mobile-portrait' | 'tablet' | 'desktop';

interface VirtualJoystickProps {
  scale?: ControlScale;
  onVectorChange: (x: number, y: number) => void;
}

const SCALE_METRICS: Record<
  ControlScale,
  {
    ringSize: number;
    knobSize: number;
    homeLeft: number;
    homeBottom: number;
    zoneWidth: string;
    zoneHeight: string;
  }
> = {
  'mobile-landscape': {
    ringSize: 108,
    knobSize: 44,
    homeLeft: 28,
    homeBottom: 20,
    zoneWidth: '40vw',
    zoneHeight: '58vh',
  },
  'mobile-portrait': {
    ringSize: 118,
    knobSize: 48,
    homeLeft: 22,
    homeBottom: 30,
    zoneWidth: '46vw',
    zoneHeight: '36vh',
  },
  tablet: {
    ringSize: 132,
    knobSize: 56,
    homeLeft: 44,
    homeBottom: 40,
    zoneWidth: '40vw',
    zoneHeight: '44vh',
  },
  desktop: {
    ringSize: 126,
    knobSize: 52,
    homeLeft: 22,
    homeBottom: 22,
    zoneWidth: '240px',
    zoneHeight: '220px',
  },
};

/**
 * Floating-origin virtual joystick:
 * - Rests comfortably inset from the bottom-left corner so thumbs don't cramp on edges or gesture bars.
 * - Touching ANYWHERE inside the lower-left thumb zone immediately snaps the joystick origin right
 *   under the player's thumb (just like top mobile action games), eliminating missed corner taps!
 */
export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  scale = 'mobile-portrait',
  onVectorChange,
}) => {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);

  const [floatingCenter, setFloatingCenter] = useState<{ x: number; y: number } | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const metrics = SCALE_METRICS[scale];
  const maxRadius = Math.round(metrics.ringSize * 0.36);

  const updateVectorFromClient = (clientX: number, clientY: number) => {
    const origin = originRef.current;
    if (!origin) return;
    const dx = clientX - origin.x;
    const dy = clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 2 ? Math.cos(angle) * clamped : 0;
    const oy = dist > 2 ? Math.sin(angle) * clamped : 0;
    setKnobOffset({ x: ox, y: oy });

    const mag = clamped / maxRadius;
    if (mag < 0.08) {
      onVectorChange(0, 0);
    } else {
      onVectorChange(Math.cos(angle) * mag, Math.sin(angle) * mag);
    }
  };

  const resetStick = () => {
    activePointerId.current = null;
    originRef.current = null;
    setActive(false);
    setFloatingCenter(null);
    setKnobOffset({ x: 0, y: 0 });
    onVectorChange(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    const zone = zoneRef.current;
    if (!zone) return;

    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    const rect = zone.getBoundingClientRect();
    const half = metrics.ringSize / 2;
    // Clamp floating origin inside the touch zone so the visual ring never clips off-screen
    const clampedX = Math.max(rect.left + half + 6, Math.min(rect.right - half - 6, e.clientX));
    const clampedY = Math.max(rect.top + half + 6, Math.min(rect.bottom - half - 6, e.clientY));

    originRef.current = { x: clampedX, y: clampedY };
    setFloatingCenter({ x: clampedX - rect.left, y: clampedY - rect.top });
    setActive(true);
    updateVectorFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateVectorFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    resetStick();
  };

  const ringStyle: React.CSSProperties = floatingCenter
    ? {
        width: metrics.ringSize,
        height: metrics.ringSize,
        left: floatingCenter.x - metrics.ringSize / 2,
        top: floatingCenter.y - metrics.ringSize / 2,
        background: 'rgba(15, 23, 42, 0.78)',
        border: '3px solid #fbbf24',
        boxShadow: '0 8px 22px rgba(0,0,0,0.52)',
      }
    : {
        width: metrics.ringSize,
        height: metrics.ringSize,
        left: `calc(env(safe-area-inset-left, 0px) + ${metrics.homeLeft}px)`,
        bottom: `calc(env(safe-area-inset-bottom, 0px) + ${metrics.homeBottom}px)`,
        background: 'rgba(15, 23, 42, 0.56)',
        border: '3px solid rgba(255, 255, 255, 0.8)',
        boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
      };

  return (
    <div
      ref={zoneRef}
      role="application"
      aria-label="Virtual movement joystick"
      data-testid="joystick-touch-zone"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="fixed left-0 bottom-0 z-20 pointer-events-auto touch-none select-none"
      style={{
        width: metrics.zoneWidth,
        height: metrics.zoneHeight,
        maxWidth: scale === 'desktop' ? 240 : 420,
        maxHeight: scale === 'desktop' ? 220 : 380,
      }}
    >
      <div
        data-testid="joystick-ring"
        className="absolute rounded-full flex items-center justify-center pointer-events-none"
        style={ringStyle}
      >
        {/* Subtle inner direction ring */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            inset: 10,
            border: active
              ? '1.5px dashed rgba(251, 191, 36, 0.5)'
              : '1.5px dashed rgba(255, 255, 255, 0.22)',
          }}
        />

        {/* Directional chevron markers */}
        <svg
          viewBox="0 0 120 120"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <polygon points="60,9 53,21 67,21" fill="rgba(255,255,255,0.88)" />
          <polygon points="60,111 53,99 67,99" fill="rgba(255,255,255,0.88)" />
          <polygon points="9,60 21,53 21,67" fill="rgba(255,255,255,0.88)" />
          <polygon points="111,60 99,53 99,67" fill="rgba(255,255,255,0.88)" />
        </svg>

        {/* Movable white thumbstick */}
        <div
          className="rounded-full pointer-events-none"
          style={{
            width: metrics.knobSize,
            height: metrics.knobSize,
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            background:
              'radial-gradient(circle at 35% 30%, #ffffff 0%, #e2e8f0 70%, #94a3b8 100%)',
            border: '3px solid #0f172a',
            boxShadow: '0 4px 10px rgba(0,0,0,0.48)',
          }}
        />
      </div>
    </div>
  );
};
