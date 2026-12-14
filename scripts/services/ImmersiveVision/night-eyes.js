export const NIGHT_EYES_LOOKS = Object.freeze({
  NONE: 'none',
  GLIMPSE: 'glimpse',
  SILHOUETTE: 'silhouette',
});

const DARK_LEVELS = new Set(['darkness', 'dim']);
const BACKLIGHT_DISTANCE_FACTOR = 0.75;
const GLIMPSE_BLUR = 3;
const GLIMPSE_SATURATION = -0.8;
const GLIMPSE_BRIGHTNESS = 0.85;
const SILHOUETTE_BRIGHTNESS = 0.08;
const DARKVISION_SENSES = new Set(['darkvision', 'greater-darkvision', 'greaterdarkvision']);

function senseTypes(senses) {
  if (Array.isArray(senses)) {
    return senses.map((sense) => String(sense?.type ?? sense?.slug ?? '').toLowerCase());
  }
  if (senses && typeof senses === 'object') {
    return Object.keys(senses).map((key) => key.toLowerCase());
  }
  return [];
}

export function actorHasDarkvision(actor) {
  if (!actor) return false;
  const sources = [actor.perception?.senses, actor.system?.perception?.senses];
  return sources.some((senses) => senseTypes(senses).some((type) => DARKVISION_SENSES.has(type)));
}

export function backlightPoint(observer, target) {
  const from = observer?.center;
  const to = target?.center;
  if (!from || !to) return null;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const offset = Math.max(target.w ?? 0, target.h ?? 0) * BACKLIGHT_DISTANCE_FACTOR;
  return { x: to.x + (dx / length) * offset, y: to.y + (dy / length) * offset };
}

export function isBacklit({ observer, target, lightLevelAt, lightLevelAtPoint }) {
  if (!DARK_LEVELS.has(lightLevelAt(target))) return false;
  const point = backlightPoint(observer, target);
  if (!point) return false;
  return lightLevelAtPoint(point, target) === 'bright';
}

export function resolveNightEyesLook(target, context) {
  const { observer, glimpseEnabled, silhouetteEnabled, visibilityBetween, observerSeesInDark } = context;
  if (!observer || !target?.actor || target === observer) return NIGHT_EYES_LOOKS.NONE;
  if (!target.visible || target.detectionFilter) return NIGHT_EYES_LOOKS.NONE;
  const silhouette = silhouetteEnabled && !observerSeesInDark;
  if (silhouette && isBacklit({ ...context, target })) return NIGHT_EYES_LOOKS.SILHOUETTE;
  if (glimpseEnabled && visibilityBetween(observer, target) === 'concealed') {
    return NIGHT_EYES_LOOKS.GLIMPSE;
  }
  return NIGHT_EYES_LOOKS.NONE;
}

function createGlimpseFilters(pixi) {
  const blur = new pixi.BlurFilter(GLIMPSE_BLUR);
  const color = new pixi.ColorMatrixFilter();
  color.saturate(GLIMPSE_SATURATION, false);
  color.brightness(GLIMPSE_BRIGHTNESS, true);
  return [blur, color];
}

function createSilhouetteFilters(pixi) {
  const color = new pixi.ColorMatrixFilter();
  color.brightness(SILHOUETTE_BRIGHTNESS, false);
  return [color];
}

const FILTER_FACTORIES = Object.freeze({
  [NIGHT_EYES_LOOKS.GLIMPSE]: createGlimpseFilters,
  [NIGHT_EYES_LOOKS.SILHOUETTE]: createSilhouetteFilters,
});

function destroyFilters(filters) {
  for (const filter of filters ?? []) {
    try {
      filter?.destroy?.();
    } catch {}
  }
}

function removeLookFilters(token) {
  const mesh = token?.mesh;
  const applied = token?._pvNightEyesFilters;
  if (mesh?.filters && applied) {
    const remaining = mesh.filters.filter((filter) => !applied.includes(filter));
    mesh.filters = remaining.length ? remaining : null;
  }
  destroyFilters(applied);
  if (token) {
    token._pvNightEyesFilters = null;
    token._pvNightEyesLook = NIGHT_EYES_LOOKS.NONE;
  }
}

export function applyNightEyesLook(token, look, pixi = globalThis.PIXI) {
  const current = token?._pvNightEyesLook ?? NIGHT_EYES_LOOKS.NONE;
  if (current === look) return false;
  removeLookFilters(token);
  const factory = FILTER_FACTORIES[look];
  if (!factory || !token?.mesh) return true;
  const filters = factory(pixi);
  token.mesh.filters = [...(token.mesh.filters ?? []), ...filters];
  token._pvNightEyesFilters = filters;
  token._pvNightEyesLook = look;
  return true;
}

export function syncNightEyes(tokens, context) {
  for (const token of tokens ?? []) {
    const look = context.enabled ? resolveNightEyesLook(token, context) : NIGHT_EYES_LOOKS.NONE;
    applyNightEyesLook(token, look, context.pixi);
  }
}

export function clearNightEyes(tokens) {
  for (const token of tokens ?? []) removeLookFilters(token);
}
