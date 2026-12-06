export const SKY_PRESET_FLAG = 'skyPreset';
export const PF2E_DIM_DARKNESS_MAX = 0.749;

export const SKY_PRESETS = Object.freeze({
  none: null,
  starlight: { darkness: 0.85, color: '#6f7fa8' },
  crescent: { darkness: 0.74, color: '#8292bb' },
  half: { darkness: 0.66, color: '#9aabd2' },
  full: { darkness: 0.55, color: '#b5c5ec' },
});

export const CALENDAR_SKY_PRESET = 'calendar';
export const SKY_PRESET_KEYS = Object.freeze([...Object.keys(SKY_PRESETS), CALENDAR_SKY_PRESET]);

export function skyPresetEnvironmentChanges(presetKey) {
  const preset = SKY_PRESETS[presetKey];
  if (!preset) return null;
  return {
    environment: {
      darknessLevel: preset.darkness,
      globalLight: {
        enabled: true,
        color: preset.color,
        darkness: { max: PF2E_DIM_DARKNESS_MAX },
      },
    },
  };
}

export function skyPresetFromChanges(changes, moduleId) {
  const flags = changes?.flags?.[moduleId];
  if (!flags || !(SKY_PRESET_FLAG in flags)) return undefined;
  return flags[SKY_PRESET_FLAG];
}

export function mergeSkyPresetIntoUpdate(changes, moduleId, merge, resolve = (key) => key) {
  const presetKey = skyPresetFromChanges(changes, moduleId);
  if (presetKey === undefined) return false;
  const environmentChanges = skyPresetEnvironmentChanges(resolve(presetKey));
  if (!environmentChanges) return false;
  merge(changes, environmentChanges);
  return true;
}

export function sceneSyncsDarknessWithClock(scene) {
  const mode = scene?.flags?.pf2e?.syncDarkness;
  if (mode === 'enabled') return true;
  if (mode === 'disabled') return false;
  try {
    return !!game.pf2e?.settings?.worldClock?.syncDarkness;
  } catch {
    return false;
  }
}

const ANIMATER_MODULE_ID = 'animater';
const ANIMATER_UNDERGROUND_ACOUSTICS = new Set(['cave', 'hall']);

function animaterSceneIsUnderground(scene) {
  const flags = scene?.flags?.[ANIMATER_MODULE_ID];
  return flags?.underground === true || ANIMATER_UNDERGROUND_ACOUSTICS.has(flags?.acoustics);
}

function animaterDarknessBySunEnabled(modules, settings) {
  if (!modules?.get?.(ANIMATER_MODULE_ID)?.active) return false;
  try {
    return settings?.get?.(ANIMATER_MODULE_ID, 'darknessBySun') === true;
  } catch {
    return false;
  }
}

export function sceneDarknessFollowsAnimater(scene, { modules = game.modules, settings = game.settings } = {}) {
  if (!scene || scene.environment?.darknessLock === true) return false;
  if (animaterSceneIsUnderground(scene)) return false;
  return animaterDarknessBySunEnabled(modules, settings);
}

export function calendarSkyChanges(scene, presetKey, { moduleId, syncsWithClock, followsAnimater }) {
  if (scene?.flags?.[moduleId]?.[SKY_PRESET_FLAG] !== CALENDAR_SKY_PRESET) return null;
  if (syncsWithClock(scene) || followsAnimater(scene)) return null;
  const changes = skyPresetEnvironmentChanges(presetKey);
  if (!changes || scene.environment?.darknessLevel === changes.environment.darknessLevel) return null;
  return changes;
}
