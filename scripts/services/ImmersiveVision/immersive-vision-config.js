import { MODULE_ID } from '../../constants.js';
import {
  SKY_PRESET_FLAG,
  SKY_PRESET_KEYS,
  sceneDarknessFollowsAnimater,
  sceneSyncsDarknessWithClock,
} from './sky-presets.js';
import { VISION_PROFILE_KEYS } from './vision-profiles.js';

const TOKEN_FIELDSET_CLASS = 'pf2e-visioner-vision-profile';
const SCENE_FIELDSET_CLASS = 'pf2e-visioner-sky-preset';

function rootElement(root) {
  return root?.jquery ? root[0] : root;
}

function escapeAttribute(value) {
  return String(value).replace(/"/g, '&quot;');
}

export function buildSelectOptions(keys, selected, labelPrefix, localize) {
  return keys
    .map((key) => {
      const isSelected = key === selected ? ' selected' : '';
      return `<option value="${escapeAttribute(key)}"${isSelected}>${localize(`${labelPrefix}.${key}`)}</option>`;
    })
    .join('');
}

function buildFieldset({ className, legend, name, options, hint, disabled = false }) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = className;
  fieldset.innerHTML = `
    <legend>${legend}</legend>
    <div class="form-group">
      <select name="${name}"${disabled ? ' disabled' : ''}>${options}</select>
      <p class="hint">${hint}</p>
    </div>
  `;
  return fieldset;
}

function documentFlag(document, key, fallback) {
  return document?.flags?.[MODULE_ID]?.[key] ?? fallback;
}

export function injectVisionProfileField(app, root) {
  const element = rootElement(root);
  const panel = element?.querySelector?.('.tab[data-tab="vision"]');
  if (!panel || panel.querySelector(`.${TOKEN_FIELDSET_CLASS}`)) return;
  const document = app?.document ?? app?.token;
  const localize = (key) => game.i18n.localize(key);
  const selected = documentFlag(document, 'visionProfile', 'auto');
  panel.appendChild(
    buildFieldset({
      className: TOKEN_FIELDSET_CLASS,
      legend: localize('PF2E_VISIONER.IMMERSIVE.PROFILE.legend'),
      name: `flags.${MODULE_ID}.visionProfile`,
      options: buildSelectOptions(VISION_PROFILE_KEYS, selected, 'PF2E_VISIONER.IMMERSIVE.PROFILES', localize),
      hint: localize('PF2E_VISIONER.IMMERSIVE.PROFILE.hint'),
    }),
  );
}

function skyPresetHint(scene, animaterControlled, localize) {
  if (animaterControlled) return localize('PF2E_VISIONER.IMMERSIVE.SKY.animaterControlled');
  const clockWarning = sceneSyncsDarknessWithClock(scene)
    ? ` ${localize('PF2E_VISIONER.IMMERSIVE.SKY.clockWarning')}`
    : '';
  return `${localize('PF2E_VISIONER.IMMERSIVE.SKY.hint')}${clockWarning}`;
}

export function injectSkyPresetField(app, root) {
  const scene = app?.document;
  if (scene?.documentName !== 'Scene') return;
  const element = rootElement(root);
  const panel = element?.querySelector?.('.tab[data-tab="environment"]');
  if (!panel || panel.querySelector(`.${SCENE_FIELDSET_CLASS}`)) return;
  const localize = (key) => game.i18n.localize(key);
  const animaterControlled = sceneDarknessFollowsAnimater(scene);
  panel.appendChild(
    buildFieldset({
      className: SCENE_FIELDSET_CLASS,
      legend: localize('PF2E_VISIONER.IMMERSIVE.SKY.legend'),
      name: `flags.${MODULE_ID}.${SKY_PRESET_FLAG}`,
      options: buildSelectOptions(
        SKY_PRESET_KEYS,
        documentFlag(scene, SKY_PRESET_FLAG, 'none'),
        'PF2E_VISIONER.IMMERSIVE.SKY.PRESETS',
        localize,
      ),
      hint: skyPresetHint(scene, animaterControlled, localize),
      disabled: animaterControlled,
    }),
  );
}

export function registerImmersiveVisionConfigHooks() {
  const tokenHooks = [
    'renderTokenConfig',
    'renderPrototypeTokenConfig',
    'renderTokenConfigPF2e',
    'renderPrototypeTokenConfigPF2e',
  ];
  for (const hook of tokenHooks) Hooks.on(hook, injectVisionProfileField);
  Hooks.on('renderSceneConfig', injectSkyPresetField);
  Hooks.on('renderSceneConfigPF2e', injectSkyPresetField);
}
