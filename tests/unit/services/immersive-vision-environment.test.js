import { jest } from '@jest/globals';

import {
  collectDaylightBehaviors,
  lightRotationFromDirection,
  openingLightData,
  outdoorIsDaylit,
  resolveOpeningDirection,
  syncDaylightOpenings,
} from '../../../scripts/services/ImmersiveVision/daylight-openings.js';
import { buildSelectOptions } from '../../../scripts/services/ImmersiveVision/immersive-vision-config.js';
import {
  mergeSkyPresetIntoUpdate,
  PF2E_DIM_DARKNESS_MAX,
  sceneDarknessFollowsAnimater,
  skyPresetEnvironmentChanges,
} from '../../../scripts/services/ImmersiveVision/sky-presets.js';
import { applyVisionEdgeSoftness } from '../../../scripts/services/ImmersiveVision/soft-vision-edges.js';

const PIXI_STUB = { BLEND_MODES: { NORMAL: 0 } };

function makeBehavior(overrides = {}) {
  return {
    id: 'b1',
    type: 'pf2e-visioner.Pf2eVisionerDaylightOpening',
    disabled: false,
    system: { direction: 90, reach: 30, spread: 60, brightFraction: 0.5, color: '#ffffff', maxOutdoorDarkness: 0.5 },
    ...overrides,
  };
}

const region = {
  bounds: { x: 100, y: 200, width: 100, height: 50 },
  document: { elevation: { bottom: 5 } },
};

describe('sky presets', () => {
  test('moon presets are dim under PF2e rules and starlight is dark', () => {
    const full = skyPresetEnvironmentChanges('full').environment;
    expect(full.darknessLevel).toBeLessThanOrEqual(PF2E_DIM_DARKNESS_MAX);
    expect(full.globalLight.enabled).toBe(true);
    expect(skyPresetEnvironmentChanges('starlight').environment.darknessLevel).toBeGreaterThan(PF2E_DIM_DARKNESS_MAX);
    expect(skyPresetEnvironmentChanges('none')).toBeNull();
  });

  test('detects scenes whose darkness Animater drives from the sun', () => {
    const on = { modules: { get: () => ({ active: true }) }, settings: { get: (_m, key) => key === 'darknessBySun' } };
    const off = { ...on, settings: { get: () => false } };
    const inactive = { ...on, modules: { get: () => ({ active: false }) } };
    const scene = { environment: {}, flags: {} };
    expect(sceneDarknessFollowsAnimater(scene, on)).toBe(true);
    expect(sceneDarknessFollowsAnimater(scene, off)).toBe(false);
    expect(sceneDarknessFollowsAnimater(scene, inactive)).toBe(false);
    expect(sceneDarknessFollowsAnimater({ environment: { darknessLock: true } }, on)).toBe(false);
    expect(sceneDarknessFollowsAnimater({ flags: { animater: { underground: true } } }, on)).toBe(false);
    expect(sceneDarknessFollowsAnimater({ flags: { animater: { acoustics: 'cave' } } }, on)).toBe(false);
    expect(sceneDarknessFollowsAnimater(null, on)).toBe(false);
  });

  test('merges environment into the scene update only when preset changes', () => {
    const merge = jest.fn((target, source) => Object.assign(target, source));
    const changes = { flags: { mod: { skyPreset: 'half' } } };
    expect(mergeSkyPresetIntoUpdate(changes, 'mod', merge)).toBe(true);
    expect(changes.environment.darknessLevel).toBe(0.66);
    expect(mergeSkyPresetIntoUpdate({ flags: { mod: { other: 1 } } }, 'mod', merge)).toBe(false);
    expect(mergeSkyPresetIntoUpdate({ flags: { mod: { skyPreset: 'none' } } }, 'mod', merge)).toBe(false);
  });
});

describe('daylight openings', () => {
  test('direction converts to Foundry light rotation', () => {
    expect(lightRotationFromDirection(0)).toBe(180);
    expect(lightRotationFromDirection(270)).toBe(90);
    expect(lightRotationFromDirection(-90)).toBe(90);
  });

  test('follows the Animater sun only while it shines in through the opening', () => {
    const system = { direction: 180, followSun: true };
    expect(resolveOpeningDirection(system, { toward: 150, moon: false })).toBe(150);
    expect(resolveOpeningDirection(system, { toward: 270, moon: false })).toBe(270);
    expect(resolveOpeningDirection(system, { toward: 0, moon: false })).toBe(180);
    expect(resolveOpeningDirection(system, { toward: 150, moon: true })).toBe(180);
    expect(resolveOpeningDirection(system, null)).toBe(180);
    expect(resolveOpeningDirection({ ...system, followSun: false }, { toward: 150 })).toBe(180);
  });

  test('cone rotation uses the sun direction when it enters', () => {
    const behavior = makeBehavior({ system: { ...makeBehavior().system, followSun: true } });
    const data = openingLightData({ region, behavior, distancePixels: 20, sceneDarkness: 0, sun: { toward: 120 } });
    expect(data.rotation).toBe(300);
  });

  test('a bright moon shining in makes a dim moonbeam at night', () => {
    const behavior = makeBehavior({ system: { ...makeBehavior().system, direction: 180, followSun: true } });
    const fullMoon = { toward: 170, strength: 0.3, moon: true, lit: 1 };
    const data = openingLightData({ region, behavior, distancePixels: 20, sceneDarkness: 0.9, sun: fullMoon });
    expect(data).toMatchObject({ bright: 0, dim: 600, rotation: 350 });
    expect(openingLightData({ region, behavior, distancePixels: 20, sceneDarkness: 0.9, sun: { ...fullMoon, lit: 0.4 } })).toBeNull();
    expect(openingLightData({ region, behavior, distancePixels: 20, sceneDarkness: 0.9, sun: { ...fullMoon, toward: 0 } })).toBeNull();
  });

  test('only daylit scenes let light through', () => {
    expect(outdoorIsDaylit(0.2, 0.5)).toBe(true);
    expect(outdoorIsDaylit(0.8, 0.5)).toBe(false);
  });

  test('builds a cone light at the region center', () => {
    const data = openingLightData({ region, behavior: makeBehavior(), distancePixels: 20, sceneDarkness: 0 });
    expect(data).toMatchObject({ x: 150, y: 225, elevation: 5, dim: 600, bright: 300, angle: 60, rotation: 270, walls: true });
    expect(openingLightData({ region, behavior: makeBehavior({ disabled: true }), distancePixels: 20, sceneDarkness: 0 })).toBeNull();
    expect(openingLightData({ region, behavior: makeBehavior(), distancePixels: 20, sceneDarkness: 0.9 })).toBeNull();
  });

  test('skips regions already deleted from the scene but still on the canvas', () => {
    const behaviors = [makeBehavior()];
    const deleted = { ...region, document: { id: 'r1', behaviors, parent: { regions: new Map() } } };
    const destroyed = { ...region, destroyed: true, document: { id: 'r2', behaviors } };
    const live = { ...region, document: { id: 'r3', behaviors, parent: { regions: new Map([['r3', {}]]) } } };
    const entries = collectDaylightBehaviors([deleted, destroyed, live], 'pf2e-visioner.Pf2eVisionerDaylightOpening');
    expect(entries.map((entry) => entry.region)).toEqual([live]);
  });

  test('collects daylight behaviors and syncs sources', () => {
    const placeable = { ...region, document: { ...region.document, behaviors: [makeBehavior(), { type: 'other' }] } };
    const entries = collectDaylightBehaviors([placeable], 'pf2e-visioner.Pf2eVisionerDaylightOpening');
    expect(entries).toHaveLength(1);
    const makeSource = () => ({ initialize: jest.fn(), add: jest.fn(), remove: jest.fn(), destroy: jest.fn() });
    const active = new Map();
    const createSource = jest.fn(makeSource);
    expect(syncDaylightOpenings({ entries, active, createSource, distancePixels: 20, sceneDarkness: 0 })).toBe(1);
    const source = active.get('pf2e-visioner.daylight.b1');
    expect(source.add).toHaveBeenCalled();
    syncDaylightOpenings({ entries, active, createSource, distancePixels: 20, sceneDarkness: 0 });
    expect(createSource).toHaveBeenCalledTimes(1);
    expect(syncDaylightOpenings({ entries, active, createSource, distancePixels: 20, sceneDarkness: 1 })).toBe(0);
    expect(source.remove).toHaveBeenCalled();
    expect(active.size).toBe(0);
  });
});

describe('daylight openings painted by Animater', () => {
  test('regions Animater paints become rules-only light', () => {
    const placeable = { ...region, document: { ...region.document, behaviors: [makeBehavior()] } };
    const entries = collectDaylightBehaviors([placeable], 'pf2e-visioner.Pf2eVisionerDaylightOpening');
    const source = { initialize: jest.fn(), add: jest.fn() };
    const args = { entries, createSource: () => source, distancePixels: 20, sceneDarkness: 0 };
    syncDaylightOpenings({ ...args, active: new Map(), paintedElsewhere: () => true });
    expect(source.initialize).toHaveBeenLastCalledWith(expect.objectContaining({ color: null, alpha: 0, luminosity: 0, dim: 600 }));
    syncDaylightOpenings({ ...args, active: new Map() });
    expect(source.initialize).toHaveBeenLastCalledWith(expect.objectContaining({ color: '#ffffff', alpha: 0.45 }));
  });
});

describe('soft vision edges', () => {
  function makeCanvas(blurFilter) {
    return {
      masks: { vision: { blurFilter, filters: blurFilter ? [blurFilter] : null } },
      blurFilters: new Set(),
      createBlurFilter: jest.fn((strength) => ({ _configuredStrength: strength, blur: strength })),
      updateBlur: jest.fn(),
      perception: { update: jest.fn() },
      app: { renderer: { screen: 'screen' } },
    };
  }

  test('boosts and restores the native vision mask blur', () => {
    const native = { _configuredStrength: 8 };
    const canvasRef = makeCanvas(native);
    applyVisionEdgeSoftness(canvasRef, 10, PIXI_STUB);
    expect(native._configuredStrength).toBe(18);
    applyVisionEdgeSoftness(canvasRef, 4, PIXI_STUB);
    expect(native._configuredStrength).toBe(12);
    applyVisionEdgeSoftness(canvasRef, 0, PIXI_STUB);
    expect(native._configuredStrength).toBe(8);
    expect(canvasRef.perception.update).toHaveBeenCalledWith({ refreshVision: true });
  });

  test('adds softness on top of the canvas default when Foundry left the strength unset', () => {
    const native = {};
    const canvasRef = { ...makeCanvas(native), blur: { strength: 8 } };
    applyVisionEdgeSoftness(canvasRef, 10, PIXI_STUB);
    expect(native._configuredStrength).toBe(18);
    applyVisionEdgeSoftness(canvasRef, 0, PIXI_STUB);
    expect(native._configuredStrength).toBeUndefined();
  });

  test('adds its own blur when Foundry blur is disabled and removes it again', () => {
    const canvasRef = makeCanvas(null);
    applyVisionEdgeSoftness(canvasRef, 6, PIXI_STUB);
    const mask = canvasRef.masks.vision;
    expect(mask.filters).toHaveLength(1);
    expect(mask.filterArea).toBe('screen');
    applyVisionEdgeSoftness(canvasRef, 0, PIXI_STUB);
    expect(mask.filters).toHaveLength(0);
  });

  test('returns false without a vision mask', () => {
    expect(applyVisionEdgeSoftness({}, 5, PIXI_STUB)).toBe(false);
  });
});

describe('config select options', () => {
  test('marks the selected option and localizes labels', () => {
    const html = buildSelectOptions(['a', 'b'], 'b', 'P', (key) => `L:${key}`);
    expect(html).toBe('<option value="a">L:P.a</option><option value="b" selected>L:P.b</option>');
  });
});
