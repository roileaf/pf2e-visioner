export const DAYLIGHT_BEHAVIOR_SUFFIX = 'Pf2eVisionerDaylightOpening';
const SOURCE_PREFIX = 'pf2e-visioner.daylight';
const DAYLIGHT_ALPHA = 0.45;
const DAYLIGHT_ATTENUATION = 0.85;
const MOONBEAM_MIN_LIT = 0.75;
const MOONBEAM_ALPHA = 0.25;
export const MOONLIGHT_COLOR = '#b5c5ec';

export function lightRotationFromDirection(direction) {
  return (((Number(direction) || 0) + 180) % 360 + 360) % 360;
}

export function daylightSourceId(behavior) {
  return `${SOURCE_PREFIX}.${behavior.id}`;
}

export function outdoorIsDaylit(sceneDarkness, maxOutdoorDarkness) {
  return Number(sceneDarkness ?? 0) <= Number(maxOutdoorDarkness ?? 0.5);
}

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

const MAX_SUN_ENTRY_ANGLE = 90;

function angleBetween(a, b) {
  return Math.abs(((((Number(a) - Number(b)) % 360) + 540) % 360) - 180);
}

function sunEnters(sun, direction) {
  const toward = Number(sun?.toward);
  return Number.isFinite(toward) && angleBetween(toward, direction) <= MAX_SUN_ENTRY_ANGLE;
}

export function isBrightMoon(sun) {
  return sun?.moon === true && Number(sun.lit ?? 0) >= MOONBEAM_MIN_LIT && Number(sun.strength ?? 0) > 0;
}

export function resolveOpeningDirection(system, sun) {
  const direction = finiteOr(system?.direction, 0);
  if (system?.followSun === false || !sun || sun.moon) return direction;
  return sunEnters(sun, direction) ? Number(sun.toward) : direction;
}

function moonHasDirection(sun) {
  return sun?.toward !== null && sun?.toward !== undefined && Number.isFinite(Number(sun.toward));
}

function moonbeamDirection(system, sun) {
  if (system.followSun === false || !isBrightMoon(sun)) return null;
  const facing = finiteOr(system.direction, 0);
  if (!moonHasDirection(sun)) return facing;
  return sunEnters(sun, facing) ? Number(sun.toward) : null;
}

function openingBeam(system, sceneDarkness, sun) {
  if (outdoorIsDaylit(sceneDarkness, system.maxOutdoorDarkness)) {
    return { direction: resolveOpeningDirection(system, sun), brightFraction: finiteOr(system.brightFraction, 0.4), color: system.color, alpha: DAYLIGHT_ALPHA };
  }
  const direction = moonbeamDirection(system, sun);
  if (direction === null) return null;
  return { direction, brightFraction: 0, color: MOONLIGHT_COLOR, alpha: MOONBEAM_ALPHA };
}

export function openingLightData({ region, behavior, distancePixels, sceneDarkness, sun = null }) {
  const system = behavior.system ?? {};
  if (behavior.disabled) return null;
  const beam = openingBeam(system, sceneDarkness, sun);
  const bounds = region?.bounds;
  if (!beam || !bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null;
  const dim = finiteOr(system.reach, 30) * distancePixels;
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
    elevation: finiteOr(region.document?.elevation?.bottom, 0),
    dim,
    bright: dim * beam.brightFraction,
    angle: finiteOr(system.spread, 90),
    rotation: lightRotationFromDirection(beam.direction),
    color: beam.color ? String(beam.color) : null,
    alpha: beam.alpha,
    attenuation: DAYLIGHT_ATTENUATION,
    walls: true,
    vision: false,
    disabled: false,
  };
}

function regionStillExists(region) {
  if (region?.destroyed) return false;
  const document = region?.document;
  const collection = document?.parent?.regions;
  return !collection?.has || collection.has(document.id);
}

export function collectDaylightBehaviors(regions, behaviorType) {
  const result = [];
  for (const region of regions ?? []) {
    if (!regionStillExists(region)) continue;
    for (const behavior of region.document?.behaviors ?? []) {
      if (behavior.type === behaviorType) result.push({ region, behavior });
    }
  }
  return result;
}

export function rulesOnlyLight(data) {
  return { ...data, color: null, alpha: 0, luminosity: 0 };
}

export function syncDaylightOpenings({ entries, active, createSource, distancePixels, sceneDarkness, sun = null, paintedElsewhere = () => false }) {
  const wanted = new Map();
  for (const { region, behavior } of entries) {
    const data = openingLightData({ region, behavior, distancePixels, sceneDarkness, sun });
    if (data) wanted.set(daylightSourceId(behavior), paintedElsewhere(region) ? rulesOnlyLight(data) : data);
  }
  return syncLightSources({ wanted, active, createSource });
}

export function syncLightSources({ wanted, active, createSource }) {
  for (const [sourceId, source] of active) {
    if (wanted.has(sourceId)) continue;
    source.remove?.();
    source.destroy?.();
    active.delete(sourceId);
  }
  for (const [sourceId, data] of wanted) {
    const source = active.get(sourceId) ?? createSource(sourceId);
    source.initialize(data);
    source.add();
    active.set(sourceId, source);
  }
  return wanted.size;
}
