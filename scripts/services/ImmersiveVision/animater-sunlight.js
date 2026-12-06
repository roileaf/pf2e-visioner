import { isBrightMoon, lightRotationFromDirection, rulesOnlyLight } from './daylight-openings.js';

const SHAFT_SOURCE_PREFIX = 'pf2e-visioner.daylight.animater';
const DARK_INTERIOR_MIN = 0.5;
const SHAFT_BRIGHT_FRACTION = 0.4;
const SHAFT_ATTENUATION = 0.85;
const FULL_CIRCLE = 360;
const MIN_SHAFT_ANGLE = 10;
const MAX_SHAFT_ANGLE = 170;
const SHAFT_ANGLE_MARGIN = 1.15;

function midpoint(ax, ay, bx, by) {
  return { x: (ax + bx) / 2, y: (ay + by) / 2 };
}

function compassDegrees(dx, dy) {
  return ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}

function angleBetween(a, b) {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}

export function shaftGeometry(points) {
  const values = (points ?? []).map(Number);
  if (values.length < 8 || values.some((value) => !Number.isFinite(value))) return null;
  const [ax, ay, bx, by, cx, cy, dx, dy] = values;
  const origin = midpoint(ax, ay, bx, by);
  const far = midpoint(cx, cy, dx, dy);
  const length = Math.hypot(far.x - origin.x, far.y - origin.y);
  if (!(length > 1)) return null;
  const direction = compassDegrees(far.x - origin.x, far.y - origin.y);
  const halfSpread = Math.max(
    angleBetween(direction, compassDegrees(cx - origin.x, cy - origin.y)),
    angleBetween(direction, compassDegrees(dx - origin.x, dy - origin.y)),
  );
  const angle = Math.min(MAX_SHAFT_ANGLE, Math.max(MIN_SHAFT_ANGLE, halfSpread * 2 * SHAFT_ANGLE_MARGIN));
  return { origin, far, length, direction, angle };
}

function shaftLook(sun, alpha) {
  if (!(Number(alpha) > 0)) return null;
  if (sun?.moon) return isBrightMoon(sun) ? { brightFraction: 0 } : null;
  return Number(sun?.strength) > 0 ? { brightFraction: SHAFT_BRIGHT_FRACTION } : null;
}

export function shaftLightData({ shaft, sun, darknessAt }) {
  const look = shaftLook(sun, shaft?.alpha);
  const geometry = look ? shaftGeometry(shaft?.points) : null;
  if (!geometry) return null;
  if (!(Number(darknessAt(geometry.far)) > DARK_INTERIOR_MIN)) return null;
  return rulesOnlyLight({
    x: geometry.origin.x,
    y: geometry.origin.y,
    elevation: 0,
    dim: geometry.length,
    bright: geometry.length * look.brightFraction,
    angle: FULL_CIRCLE,
    rotation: lightRotationFromDirection(geometry.direction),
    band: shaft.points.slice(0, 8).map(Number),
    attenuation: SHAFT_ATTENUATION,
    walls: true,
    vision: false,
    disabled: false,
  });
}

export function pointDarkness(effects, point, fallback = 0) {
  const level = effects?.getDarknessLevel?.({ elevation: 0, ...point });
  return Number.isFinite(level) ? level : fallback;
}

export function shaftSourceId(shaft, index) {
  return `${SHAFT_SOURCE_PREFIX}.${shaft?.wallId ?? `i${index}`}`;
}

function insideAny(point, rects) {
  return rects.some((rect) => point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height);
}

export function boundsHaveShaft(bounds, sunlight) {
  if (!bounds) return false;
  return (sunlight?.shafts ?? []).some((shaft) => {
    const geometry = shaftGeometry(shaft?.points);
    return !!geometry && insideAny(geometry.origin, [bounds]);
  });
}

export function wantedShaftLights({ sunlight, sun, darknessAt, coveredBounds = [] }) {
  const wanted = new Map();
  (sunlight?.shafts ?? []).forEach((shaft, index) => {
    const data = shaftLightData({ shaft, sun, darknessAt });
    if (!data || insideAny(data, coveredBounds)) return;
    wanted.set(shaftSourceId(shaft, index), data);
  });
  return wanted;
}
