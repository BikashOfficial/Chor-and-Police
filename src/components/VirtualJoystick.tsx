import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onVectorChange: (x: number, y: number) => void;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onVectorChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxRadius = Math.max(28, rect.width * 0.34);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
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
    setActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onVectorChange(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(true);
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    resetStick();
  };

  return (
    <div
      role="application"
      aria-label="Virtual movement joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="pointer-events-auto p-3 -m-3 touch-none select-none flex items-center justify-center"
    >
      <div
        ref={baseRef}
        className="joystick-ring-responsive relative w-[106px] h-[106px] sm:w-[128px] sm:h-[128px] rounded-full flex items-center justify-center pointer-events-none"
        style={{
          background: active ? 'rgba(15, 23, 42, 0.76)' : 'rgba(15, 23, 42, 0.56)',
          border: active ? '3px solid #fbbf24' : '3px solid rgba(255, 255, 255, 0.78)',
          boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
        }}
      >
        {/* Directional chevron markers */}
        <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <polygon points="60,10 53,22 67,22" fill="rgba(255,255,255,0.85)" />
          <polygon points="60,110 53,98 67,98" fill="rgba(255,255,255,0.85)" />
          <polygon points="10,60 22,53 22,67" fill="rgba(255,255,255,0.85)" />
          <polygon points="110,60 98,53 98,67" fill="rgba(255,255,255,0.85)" />
        </svg>

        {/* Movable white thumbstick */}
        <div
          className="joystick-knob-responsive w-[44px] h-[44px] sm:w-[52px] sm:h-[52px] rounded-full pointer-events-none"
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            background: 'radial-gradient(circle at 35% 30%, #ffffff 0%, #e2e8f0 70%, #94a3b8 100%)',
            border: '3px solid #0f172a',
            boxShadow: '0 4px 10px rgba(0,0,0,0.45)',
          }}
        />
      </div>
    </div>
  );
};
