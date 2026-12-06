import { jest } from '@jest/globals';

import {
  actorHasDarkvision,
  applyNightEyesLook,
  backlightPoint,
  clearNightEyes,
  NIGHT_EYES_LOOKS,
  resolveNightEyesLook,
  syncNightEyes,
} from '../../../scripts/services/ImmersiveVision/night-eyes.js';

function makePixi() {
  function ColorMatrixFilter() {
    this.saturate = jest.fn();
    this.brightness = jest.fn();
  }
  function BlurFilter(strength) {
    this.strength = strength;
  }
  return { ColorMatrixFilter, BlurFilter };
}

function makeToken(overrides = {}) {
  return {
    actor: {},
    visible: true,
    detectionFilter: null,
    center: { x: 100, y: 0 },
    w: 100,
    h: 100,
    mesh: { filters: null },
    ...overrides,
  };
}

const observer = { center: { x: 0, y: 0 } };

function makeContext(overrides = {}) {
  return {
    enabled: true,
    observer,
    glimpseEnabled: true,
    silhouetteEnabled: true,
    observerSeesInDark: false,
    visibilityBetween: () => 'observed',
    lightLevelAt: () => 'darkness',
    lightLevelAtPoint: () => 'bright',
    pixi: makePixi(),
    ...overrides,
  };
}

describe('night eyes look resolution', () => {
  test('backlight point lies beyond the target, away from the observer', () => {
    expect(backlightPoint(observer, makeToken())).toEqual({ x: 175, y: 0 });
    expect(backlightPoint(observer, makeToken({ center: { x: 0, y: 0 } }))).toBeNull();
  });

  test('dark target in front of bright light is a silhouette', () => {
    expect(resolveNightEyesLook(makeToken(), makeContext())).toBe(NIGHT_EYES_LOOKS.SILHOUETTE);
  });

  test('darkvision observers never see silhouettes', () => {
    expect(resolveNightEyesLook(makeToken(), makeContext({ observerSeesInDark: true }))).toBe(NIGHT_EYES_LOOKS.NONE);
  });

  test('no silhouette when the background is not bright or target is lit', () => {
    expect(resolveNightEyesLook(makeToken(), makeContext({ lightLevelAtPoint: () => 'dim' }))).toBe(NIGHT_EYES_LOOKS.NONE);
    expect(resolveNightEyesLook(makeToken(), makeContext({ lightLevelAt: () => 'bright' }))).toBe(NIGHT_EYES_LOOKS.NONE);
  });

  test('concealed target is a glimpse', () => {
    const context = makeContext({ silhouetteEnabled: false, visibilityBetween: () => 'concealed' });
    expect(resolveNightEyesLook(makeToken(), context)).toBe(NIGHT_EYES_LOOKS.GLIMPSE);
  });

  test('invisible, soundwave, observer and missing observer get no look', () => {
    expect(resolveNightEyesLook(makeToken({ visible: false }), makeContext())).toBe(NIGHT_EYES_LOOKS.NONE);
    expect(resolveNightEyesLook(makeToken({ detectionFilter: {} }), makeContext())).toBe(NIGHT_EYES_LOOKS.NONE);
    expect(resolveNightEyesLook(observer, makeContext())).toBe(NIGHT_EYES_LOOKS.NONE);
    expect(resolveNightEyesLook(makeToken(), makeContext({ observer: null }))).toBe(NIGHT_EYES_LOOKS.NONE);
  });
});

describe('night eyes filters', () => {
  test('applies look filters after existing filters and removes only its own', () => {
    const foreign = { id: 'foundry-invisibility' };
    const token = makeToken({ mesh: { filters: [foreign] } });
    const pixi = makePixi();
    expect(applyNightEyesLook(token, NIGHT_EYES_LOOKS.GLIMPSE, pixi)).toBe(true);
    expect(token.mesh.filters).toHaveLength(3);
    expect(token.mesh.filters[0]).toBe(foreign);
    expect(applyNightEyesLook(token, NIGHT_EYES_LOOKS.GLIMPSE, pixi)).toBe(false);
    applyNightEyesLook(token, NIGHT_EYES_LOOKS.SILHOUETTE, pixi);
    expect(token.mesh.filters).toHaveLength(2);
    applyNightEyesLook(token, NIGHT_EYES_LOOKS.NONE, pixi);
    expect(token.mesh.filters).toEqual([foreign]);
  });

  test('sync clears looks when disabled and clearNightEyes empties filters', () => {
    const token = makeToken();
    syncNightEyes([token], makeContext());
    expect(token._pvNightEyesLook).toBe(NIGHT_EYES_LOOKS.SILHOUETTE);
    syncNightEyes([token], makeContext({ enabled: false }));
    expect(token.mesh.filters).toBeNull();
    syncNightEyes([token], makeContext());
    clearNightEyes([token]);
    expect(token.mesh.filters).toBeNull();
    expect(token._pvNightEyesLook).toBe(NIGHT_EYES_LOOKS.NONE);
  });
});

describe('observer darkvision detection', () => {
  test('reads darkvision from array or keyed senses and ignores low-light vision', () => {
    expect(actorHasDarkvision({ system: { perception: { senses: [{ type: 'darkvision' }] } } })).toBe(true);
    expect(actorHasDarkvision({ perception: { senses: { 'greater-darkvision': {} } } })).toBe(true);
    expect(actorHasDarkvision({ system: { perception: { senses: [{ type: 'low-light-vision' }] } } })).toBe(false);
    expect(actorHasDarkvision(null)).toBe(false);
  });
});
