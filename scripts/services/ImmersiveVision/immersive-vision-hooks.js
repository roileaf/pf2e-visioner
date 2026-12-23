import { MODULE_ID } from '../../constants.js';
import { getVisibilityBetween } from '../../utils.js';
import { getCachedSettingValue } from '../../utils/setting-value-cache.js';
import { DarkAdaptation } from './dark-adaptation.js';
import {
  collectDaylightBehaviors,
  DAYLIGHT_BEHAVIOR_SUFFIX,
  syncDaylightOpenings,
  syncLightSources,
} from './daylight-openings.js';
import { boundsHaveShaft, pointDarkness, wantedShaftLights } from './animater-sunlight.js';
import { createBandLightSourceClass } from './band-light-source.js';
import { registerImmersiveVisionConfigHooks } from './immersive-vision-config.js';
import { actorHasDarkvision, clearNightEyes, syncNightEyes } from './night-eyes.js';
import { PeripheralVisionController, resolveFocusToken } from './peripheral-vision.js';
import { calendarMoonLit, calendarMoonSky, skyPresetForMoonLit } from './calendar-moon.js';
import {
  CALENDAR_SKY_PRESET,
  calendarSkyChanges,
  mergeSkyPresetIntoUpdate,
  sceneDarknessFollowsAnimater,
  sceneSyncsDarknessWithClock,
} from './sky-presets.js';
import { applyVisionEdgeSoftness } from './soft-vision-edges.js';
import { resolveProfile, VISION_PROFILES } from './vision-profiles.js';

const TOKEN_REFRESH_DELAY_MS = 150;
const ANIMATER_MODULE_ID = 'animater';
const ADAPTATION_SAMPLE_MS = 250;
const DAYLIGHT_BEHAVIOR_TYPE = `${MODULE_ID}.${DAYLIGHT_BEHAVIOR_SUFFIX}`;

const darkAdaptation = new DarkAdaptation();
const peripheralVision = new PeripheralVisionController({ viewState: currentViewState });
const daylightSources = new Map();
const shaftSources = new Map();
const pendingTokens = new Set();
let lightingCalculator = null;
let tokenRefreshTimer = null;
let fullTokenRefreshPending = false;
let lastAdaptationSample = 0;

function readSetting(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key);
  } catch {
    return fallback;
  }
}

async function loadLightingCalculator() {
  if (lightingCalculator) return lightingCalculator;
  const { LightingCalculator } = await import('../../visibility/auto-visibility/LightingCalculator.js');
  lightingCalculator = LightingCalculator.getInstance();
  return lightingCalculator;
}

function lightLevelAtPoint(point, token) {
  if (!point || !lightingCalculator) return null;
  const position = { x: point.x, y: point.y, elevation: token?.document?.elevation ?? 0 };
  return lightingCalculator.getLightLevelAt(position, token)?.level ?? null;
}

function tokenLightLevel(token) {
  return lightLevelAtPoint(token?.center, token);
}

function focusToken() {
  return resolveFocusToken({ tokensLayer: canvas?.tokens, user: game.user });
}

function profilesEnabled() {
  return readSetting('visionProfilesEnabled', false);
}

function tokenProfile(token) {
  return resolveProfile({
    token,
    worldDefault: readSetting('defaultVisionProfile', 'auto'),
    moduleId: MODULE_ID,
  });
}

function sampleAdaptation(token) {
  const now = performance.now();
  if (now - lastAdaptationSample < ADAPTATION_SAMPLE_MS) return;
  lastAdaptationSample = now;
  darkAdaptation.observe(tokenLightLevel(token), {
    darkSeconds: readSetting('darkAdaptationSeconds', 8),
    rate: tokenProfile(token).adaptationRate,
  });
}

function currentViewState(token) {
  const adapting = readSetting('darkAdaptationEnabled', false) && lightingCalculator;
  if (adapting) sampleAdaptation(token);
  return {
    peripheralStrength: readSetting('peripheralVisionEnabled', false)
      ? readSetting('peripheralVisionStrength', 0.6)
      : 0,
    profile: profilesEnabled() ? tokenProfile(token) : VISION_PROFILES.default,
    exposure: adapting ? darkAdaptation.exposure() : 1,
  };
}

function screenEffectsWanted() {
  return (
    readSetting('peripheralVisionEnabled', false) ||
    profilesEnabled() ||
    readSetting('darkAdaptationEnabled', false)
  );
}

function tokenEffectsWanted() {
  return (
    getCachedSettingValue('nightEyesGlimpse', false) ||
    getCachedSettingValue('nightEyesSilhouette', false)
  );
}

function nightEyesContext() {
  const observer = focusToken();
  const glimpseEnabled = readSetting('nightEyesGlimpse', false);
  const silhouetteEnabled = readSetting('nightEyesSilhouette', false);
  return {
    enabled: glimpseEnabled || silhouetteEnabled,
    observer,
    glimpseEnabled,
    silhouetteEnabled,
    observerSeesInDark: actorHasDarkvision(observer?.actor),
    visibilityBetween: getVisibilityBetween,
    lightLevelAt: tokenLightLevel,
    lightLevelAtPoint,
    pixi: globalThis.PIXI,
  };
}

function runTokenRefresh() {
  tokenRefreshTimer = null;
  const fullRefresh = fullTokenRefreshPending;
  fullTokenRefreshPending = false;
  const tokens = fullRefresh ? canvas?.tokens?.placeables : [...pendingTokens];
  pendingTokens.clear();
  if (!canvas?.ready) return;
  const live = (tokens ?? []).filter((token) => !token.destroyed);
  syncNightEyes(live, nightEyesContext());
}

function scheduleTokenRefresh(token = null) {
  if (!tokenEffectsWanted()) return;
  if (token) pendingTokens.add(token);
  else fullTokenRefreshPending = true;
  if (tokenRefreshTimer !== null) return;
  tokenRefreshTimer = setTimeout(runTokenRefresh, TOKEN_REFRESH_DELAY_MS);
}

function refreshScreenEffects() {
  if (screenEffectsWanted()) peripheralVision.enable();
  else peripheralVision.disable();
}

async function refreshTokenEffects() {
  const tokens = canvas.tokens?.placeables;
  if (!tokenEffectsWanted()) {
    clearNightEyes(tokens);
    return;
  }
  scheduleTokenRefresh();
}

function animaterApi(method, scene) {
  const animater = game.modules?.get?.(ANIMATER_MODULE_ID);
  if (!animater?.active || typeof animater.api?.[method] !== 'function') return null;
  try {
    return animater.api[method](scene) ?? null;
  } catch {
    return null;
  }
}

function createLightSource(sourceId) {
  return new foundry.canvas.sources.PointLightSource({ sourceId });
}

let BandLightSource = null;

function createBandLightSource(sourceId) {
  BandLightSource ??= createBandLightSourceClass(foundry.canvas.sources.PointLightSource, PIXI.Polygon);
  return new BandLightSource({ sourceId });
}

function darknessAtPoint(point) {
  return pointDarkness(canvas.effects, point, canvas.scene?.environment?.darknessLevel ?? 0);
}

function syncRegionOpenings(entries, sun, sunlight) {
  return syncDaylightOpenings({
    entries,
    active: daylightSources,
    createSource: createLightSource,
    distancePixels: canvas.dimensions?.distancePixels ?? 20,
    sceneDarkness: canvas.scene.environment?.darknessLevel ?? 0,
    sun,
    paintedElsewhere: (region) => boundsHaveShaft(region.bounds, sunlight),
  });
}

function syncAnimaterShafts(entries, sun, sunlight) {
  const wanted = wantedShaftLights({
    sunlight: readSetting('animaterWindowLight', true) ? sunlight : null,
    sun,
    darknessAt: darknessAtPoint,
    coveredBounds: entries.map(({ region }) => region.bounds).filter(Boolean),
  });
  return syncLightSources({ wanted, active: shaftSources, createSource: createBandLightSource });
}

function animaterActive() {
  return game.modules?.get?.(ANIMATER_MODULE_ID)?.active === true;
}

function skyLight(scene) {
  if (animaterActive()) return animaterApi('sun', scene);
  return calendarMoonSky(calendarMoonLit());
}

function refreshDaylightOpenings() {
  if (!canvas?.ready || !canvas.scene) return;
  const hadSources = daylightSources.size + shaftSources.size > 0;
  const entries = collectDaylightBehaviors(canvas.regions?.placeables, DAYLIGHT_BEHAVIOR_TYPE);
  const sun = skyLight(canvas.scene);
  const sunlight = animaterApi('sunlight', canvas.scene);
  const count = syncRegionOpenings(entries, sun, sunlight) + syncAnimaterShafts(entries, sun, sunlight);
  if (count || hadSources) canvas.perception.update({ refreshLighting: true, refreshVision: true });
}

export async function refreshImmersiveVision() {
  if (!canvas?.ready) return;
  await loadLightingCalculator();
  darkAdaptation.reset();
  refreshScreenEffects();
  applyVisionEdgeSoftness(canvas, readSetting('visionEdgeSoftness', 0));
  refreshDaylightOpenings();
  await refreshTokenEffects();
}

function onRefreshToken(token, flags) {
  if (flags?.refreshVisibility || flags?.refreshRotation || flags?.refreshSize) {
    scheduleTokenRefresh(token);
  }
}

function resolveSkyPreset(presetKey) {
  return presetKey === CALENDAR_SKY_PRESET ? skyPresetForMoonLit(calendarMoonLit()) : presetKey;
}

function onPreUpdateScene(scene, changes) {
  if (!game.user.isGM || sceneDarknessFollowsAnimater(scene)) return;
  mergeSkyPresetIntoUpdate(
    changes,
    MODULE_ID,
    (target, source) => foundry.utils.mergeObject(target, source, { inplace: true }),
    resolveSkyPreset,
  );
}

function refreshCalendarSkies() {
  if (!game.users?.activeGM?.isSelf) return;
  const presetKey = skyPresetForMoonLit(calendarMoonLit());
  if (!presetKey) return;
  const options = {
    moduleId: MODULE_ID,
    syncsWithClock: sceneSyncsDarknessWithClock,
    followsAnimater: (scene) => sceneDarknessFollowsAnimater(scene),
  };
  for (const scene of game.scenes ?? []) {
    const changes = calendarSkyChanges(scene, presetKey, options);
    if (changes) scene.update(changes);
  }
}

function onUpdateWorldTime() {
  refreshCalendarSkies();
  if (!animaterActive()) refreshDaylightOpenings();
}

function onRegionChange(document) {
  const behaviors = document?.behaviors ?? document?.parent?.behaviors;
  const isDaylight = document?.type === DAYLIGHT_BEHAVIOR_TYPE;
  const regionHasDaylight = behaviors?.some?.((behavior) => behavior.type === DAYLIGHT_BEHAVIOR_TYPE);
  if (isDaylight || regionHasDaylight || daylightSources.size || shaftSources.size) refreshDaylightOpenings();
}

function onCanvasTearDown() {
  peripheralVision.disable();
  daylightSources.clear();
  shaftSources.clear();
  darkAdaptation.reset();
}

function registerRegionHooks() {
  for (const hook of ['createRegionBehavior', 'updateRegionBehavior', 'deleteRegionBehavior']) {
    Hooks.on(hook, (behavior) => onRegionChange(behavior));
  }
  for (const hook of ['createRegion', 'updateRegion', 'deleteRegion']) {
    Hooks.on(hook, (region) => onRegionChange(region));
  }
  Hooks.on('updateScene', (scene, changes) => {
    if (scene.id === canvas?.scene?.id && 'environment' in (changes ?? {})) refreshDaylightOpenings();
  });
  for (const hook of ['sunChanged', 'moonChanged', 'sunlightChanged']) {
    Hooks.on(`${ANIMATER_MODULE_ID}.${hook}`, (scene) => {
      if (scene?.id === canvas?.scene?.id) refreshDaylightOpenings();
    });
  }
}

export function registerImmersiveVisionHooks() {
  registerImmersiveVisionConfigHooks();
  registerRegionHooks();
  Hooks.on('canvasReady', () => {
    refreshImmersiveVision();
  });
  Hooks.on('canvasTearDown', onCanvasTearDown);
  Hooks.on('preUpdateScene', onPreUpdateScene);
  Hooks.on('updateWorldTime', onUpdateWorldTime);
  Hooks.on('calendaria.ready', onUpdateWorldTime);
  Hooks.on('controlToken', () => {
    darkAdaptation.reset();
    scheduleTokenRefresh();
  });
  Hooks.on('sightRefresh', () => scheduleTokenRefresh());
  Hooks.on('lightingRefresh', () => scheduleTokenRefresh());
  Hooks.on('refreshToken', onRefreshToken);
  Hooks.on('destroyToken', (token) => pendingTokens.delete(token));
}
