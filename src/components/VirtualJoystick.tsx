import React, { useEffect, useRef, useState } from 'react';
import { computeJoystickStep, type ControlScale } from '../game/controls';

export type { ControlScale };

interface VirtualJoystickProps {
  scale?: ControlScale;
  onVectorChange: (x: number, y: number) => void;
}

interface ScaleMetrics {
  ringSize: number;
  knobSize: number;
  homeLeft: number;
  homeBottom: number;
  zoneWidth: string;
  zoneHeight: string;
  maxZoneWidth: number;
  maxZoneHeight: number;
}

const SCALE_METRICS: Record<ControlScale, ScaleMetrics> = {
  // Phone portrait: lifted above home/gesture bar & inset from curved left edge
  'mobile-portrait': {
    ringSize: 116,
    knobSize: 48,
    homeLeft: 28,
    homeBottom: 56,
    zoneWidth: '46vw',
    zoneHeight: '42vh',
    maxZoneWidth: 230,
    maxZoneHeight: 340,
  },
  // Phone landscape: tucked inward past camera cutouts/rounded corners & comfortably elevated
  'mobile-landscape': {
    ringSize: 112,
    knobSize: 46,
    homeLeft: 44,
    homeBottom: 28,
    zoneWidth: '40vw',
    zoneHeight: '66vh',
    maxZoneWidth: 340,
    maxZoneHeight: 280,
  },
  // Tablet portrait: generous thumb pocket positioned in natural two-handed reach zone
  'tablet-portrait': {
    ringSize: 136,
    knobSize: 56,
    homeLeft: 48,
    homeBottom: 78,
    zoneWidth: '42vw',
    zoneHeight: '42vh',
    maxZoneWidth: 360,
    maxZoneHeight: 420,
  },
  // Tablet landscape: ergonomic inward & elevated thumb pocket for comfortable long sessions
  'tablet-landscape': {
    ringSize: 136,
    knobSize: 56,
    homeLeft: 56,
    homeBottom: 58,
    zoneWidth: '38vw',
    zoneHeight: '52vh',
    maxZoneWidth: 420,
    maxZoneHeight: 400,
  },
  desktop: {
    ringSize: 120,
    knobSize: 50,
    homeLeft: 24,
    homeBottom: 24,
    zoneWidth: '220px',
    zoneHeight: '210px',
    maxZoneWidth: 240,
    maxZoneHeight: 220,
  },
};

/**
 * Pro-grade floating-origin + soft-leash virtual joystick:
 * - Rests comfortably inset from screen corners/gesture bars across Phone Portrait,
 *   Phone Landscape, Tablet Portrait, and Tablet Landscape.
 * - Touching anywhere in the left thumb zone snaps the origin directly under the thumb.
 * - Gently follows the thumb if dragged far out so instant direction reversals feel crisp.
 * - Independent pointer-ID tracking ensures simultaneous multi-touch with right-hand abilities.
 */
export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  scale = 'mobile-portrait',
  onVectorChange,
}) => {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const onVectorChangeRef = useRef(onVectorChange);
  onVectorChangeRef.current = onVectorChange;

  const [floatingCenter, setFloatingCenter] = useState<{ x: number; y: number } | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [activeAngleDeg, setActiveAngleDeg] = useState<number | null>(null);
  const [active, setActive] = useState(false);

  const metrics = SCALE_METRICS[scale];
  const maxRadius = Math.round(metrics.ringSize * 0.37);

  // Never leave movement stuck if component unmounts or window loses focus mid-drag
  useEffect(() => {
    const clearOnBlur = () => {
      if (activePointerId.current !== null) {
        activePointerId.current = null;
        originRef.current = null;
        setActive(false);
        setFloatingCenter(null);
        setKnobOffset({ x: 0, y: 0 });
        setActiveAngleDeg(null);
        onVectorChangeRef.current(0, 0);
      }
    };
    window.addEventListener('blur', clearOnBlur);
    return () => {
      window.removeEventListener('blur', clearOnBlur);
      onVectorChangeRef.current(0, 0);
    };
  }, []);

  const getBounds = (rect: DOMRect) => {
    const pad = metrics.ringSize / 2 + 8;
    return {
      minX: rect.left + pad,
      maxX: Math.max(rect.left + pad, rect.right - pad),
      minY: rect.top + pad,
      maxY: Math.max(rect.top + pad, rect.bottom - pad),
    };
  };

  const applyClientPosition = (clientX: number, clientY: number) => {
    const origin = originRef.current;
    const zone = zoneRef.current;
    if (!origin || !zone) return;

    const rect = zone.getBoundingClientRect();
    const step = computeJoystickStep(
      origin.x,
      origin.y,
      clientX,
      clientY,
      maxRadius,
      getBounds(rect),
    );

    if (step.originX !== origin.x || step.originY !== origin.y) {
      originRef.current = { x: step.originX, y: step.originY };
      setFloatingCenter({ x: step.originX - rect.left, y: step.originY - rect.top });
    }

    setKnobOffset({ x: step.knobX, y: step.knobY });
    setActiveAngleDeg(step.magnitude > 0.05 ? (step.angleRad * 180) / Math.PI : null);
    onVectorChangeRef.current(step.moveX, step.moveY);
  };

  const resetStick = () => {
    activePointerId.current = null;
    originRef.current = null;
    setActive(false);
    setFloatingCenter(null);
    setKnobOffset({ x: 0, y: 0 });
    setActiveAngleDeg(null);
    onVectorChangeRef.current(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    const zone = zoneRef.current;
    if (!zone) return;

    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }

    const rect = zone.getBoundingClientRect();
    const bounds = getBounds(rect);
    const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, e.clientX));
    const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, e.clientY));

    originRef.current = { x: clampedX, y: clampedY };
    setFloatingCenter({ x: clampedX - rect.left, y: clampedY - rect.top });
    setActive(true);
    applyClientPosition(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    applyClientPosition(e.clientX, e.clientY);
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
        background: 'rgba(13, 20, 38, 0.78)',
        border: '3px solid #fbbf24',
        boxShadow: '0 8px 24px rgba(0,0,0,0.52), inset 0 0 18px rgba(251, 191, 36, 0.16)',
      }
    : {
        width: metrics.ringSize,
        height: metrics.ringSize,
        left: `calc(env(safe-area-inset-left, 0px) + ${metrics.homeLeft}px)`,
        bottom: `calc(env(safe-area-inset-bottom, 0px) + ${metrics.homeBottom}px)`,
        background: 'rgba(13, 20, 38, 0.48)',
        border: '2.5px solid rgba(255, 255, 255, 0.68)',
        boxShadow: '0 6px 18px rgba(0,0,0,0.42)',
      };

  return (
    <div
      ref={zoneRef}
      role="application"
      aria-label="Virtual movement joystick"
      data-testid="joystick-touch-zone"
      data-control-scale={scale}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={handlePointerUp}
      className="fixed left-0 bottom-0 z-20 pointer-events-auto touch-none select-none"
      style={{
        width: metrics.zoneWidth,
        height: metrics.zoneHeight,
        maxWidth: metrics.maxZoneWidth,
        maxHeight: metrics.maxZoneHeight,
      }}
    >
      <div
        data-testid="joystick-ring"
        className="absolute rounded-full flex items-center justify-center pointer-events-none transition-opacity duration-150"
        style={{
          ...ringStyle,
          opacity: active ? 0.98 : 0.76,
        }}
      >
        {/* Active directional wedge highlight */}
        {activeAngleDeg !== null && (
          <div
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              background:
                'conic-gradient(from -28deg, rgba(251,191,36,0.45) 0deg 56deg, transparent 56deg 360deg)',
              transform: `rotate(${activeAngleDeg + 90}deg)`,
            }}
          />
        )}

        {/* Inner analog guide ring */}
        <div
          className="absolute rounded-full pointer-events-none"
          style={{
            inset: 11,
            border: active
              ? '1.5px dashed rgba(251, 191, 36, 0.55)'
              : '1.5px dashed rgba(255, 255, 255, 0.22)',
          }}
        />

        {/* Directional chevron markers */}
        <svg
          viewBox="0 0 120 120"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          <polygon points="60,8 53,19 67,19" fill="rgba(255,255,255,0.85)" />
          <polygon points="60,112 53,101 67,101" fill="rgba(255,255,255,0.85)" />
          <polygon points="8,60 19,53 19,67" fill="rgba(255,255,255,0.85)" />
          <polygon points="112,60 101,53 101,67" fill="rgba(255,255,255,0.85)" />
        </svg>

        {/* Movable analog thumbstick knob */}
        <div
          className="rounded-full pointer-events-none"
          style={{
            width: metrics.knobSize,
            height: metrics.knobSize,
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            background: active
              ? 'radial-gradient(circle at 35% 30%, #fffbeb 0%, #fde68a 58%, #f59e0b 100%)'
              : 'radial-gradient(circle at 35% 30%, #ffffff 0%, #e2e8f0 70%, #94a3b8 100%)',
            border: '3px solid #0f172a',
            boxShadow: active
              ? '0 4px 14px rgba(245, 158, 11, 0.55)'
              : '0 4px 10px rgba(0,0,0,0.48)',
          }}
        />
      </div>
    </div>
  );
};
