export type ControlScale =
  | 'mobile-portrait'
  | 'mobile-landscape'
  | 'tablet-portrait'
  | 'tablet-landscape'
  | 'desktop';

export interface JoystickBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface JoystickStepResult {
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
  moveX: number;
  moveY: number;
  angleRad: number;
  magnitude: number;
}

/**
 * Classifies viewport dimensions + pointer type into ergonomic controller presets
 * tailored specifically for Phone Portrait, Phone Landscape, Tablet Portrait,
 * Tablet Landscape, and Desktop.
 */
export function detectControlScale(
  width: number,
  height: number,
  isCoarsePointer: boolean,
): ControlScale {
  if (height <= 520 && width > height) return 'mobile-landscape';
  if (width < 640) return 'mobile-portrait';
  if (height > width && (width <= 1024 || isCoarsePointer)) return 'tablet-portrait';
  if (width <= 1280 || (isCoarsePointer && width <= 1400)) return 'tablet-landscape';
  return 'desktop';
}

/**
 * Computes responsive floating-joystick output with:
 * - Soft dynamic origin leash (when thumb drags past 1.15x maxRadius, the base gently follows
 *   so fast direction reversals around corners have zero lag)
 * - Smooth deadzone remapping and slight response boost so full run speed feels effortless
 */
export function computeJoystickStep(
  originX: number,
  originY: number,
  clientX: number,
  clientY: number,
  maxRadius: number,
  bounds: JoystickBounds,
  deadzone = 0.07,
  leashMultiplier = 1.15,
): JoystickStepResult {
  let nextOriginX = originX;
  let nextOriginY = originY;

  let dx = clientX - nextOriginX;
  let dy = clientY - nextOriginY;
  let dist = Math.hypot(dx, dy);

  const leashRadius = maxRadius * leashMultiplier;
  if (dist > leashRadius && dist > 0.001) {
    const pull = dist - leashRadius;
    const ux = dx / dist;
    const uy = dy / dist;
    nextOriginX = Math.max(bounds.minX, Math.min(bounds.maxX, nextOriginX + ux * pull));
    nextOriginY = Math.max(bounds.minY, Math.min(bounds.maxY, nextOriginY + uy * pull));
    dx = clientX - nextOriginX;
    dy = clientY - nextOriginY;
    dist = Math.hypot(dx, dy);
  }

  const clampedDist = Math.min(dist, maxRadius);
  const angleRad = dist > 1 ? Math.atan2(dy, dx) : 0;
  const knobX = dist > 1 ? Math.cos(angleRad) * clampedDist : 0;
  const knobY = dist > 1 ? Math.sin(angleRad) * clampedDist : 0;

  const rawMag = maxRadius > 0 ? clampedDist / maxRadius : 0;
  if (rawMag < deadzone) {
    return {
      originX: nextOriginX,
      originY: nextOriginY,
      knobX,
      knobY,
      moveX: 0,
      moveY: 0,
      angleRad,
      magnitude: 0,
    };
  }

  const normalized = (rawMag - deadzone) / Math.max(0.001, 1 - deadzone);
  // Gentle 1.15x response boost so players hit top speed smoothly before slamming the outer rim
  const magnitude = Math.min(1, normalized * 1.15);

  return {
    originX: nextOriginX,
    originY: nextOriginY,
    knobX,
    knobY,
    moveX: Math.cos(angleRad) * magnitude,
    moveY: Math.sin(angleRad) * magnitude,
    angleRad,
    magnitude,
  };
}
