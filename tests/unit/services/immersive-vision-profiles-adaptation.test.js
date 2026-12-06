import { DarkAdaptation } from '../../../scripts/services/ImmersiveVision/dark-adaptation.js';
import {
  profileKeyFromTraits,
  resolveProfile,
  resolveProfileKey,
  toColumnMajor,
  VISION_PROFILES,
} from '../../../scripts/services/ImmersiveVision/vision-profiles.js';

function makeToken({ flag = null, traits = [] } = {}) {
  return {
    document: { getFlag: (moduleId, key) => (key === 'visionProfile' ? flag : null) },
    actor: { system: { traits: { value: traits } } },
  };
}

describe('vision profiles', () => {
  test('token flag wins over world default', () => {
    expect(resolveProfileKey({ token: makeToken({ flag: 'owl' }), worldDefault: 'dwarf', moduleId: 'm' })).toBe('owl');
  });

  test('token auto falls back to world default', () => {
    expect(resolveProfileKey({ token: makeToken({ flag: 'auto' }), worldDefault: 'felid', moduleId: 'm' })).toBe('felid');
  });

  test('auto world default derives from PF2e traits', () => {
    expect(resolveProfileKey({ token: makeToken({ traits: ['humanoid', 'elf'] }), worldDefault: 'auto', moduleId: 'm' })).toBe('elf');
    expect(profileKeyFromTraits({ system: { traits: { value: ['Dwarf'] } } })).toBe('dwarf');
    expect(profileKeyFromTraits({ system: { traits: { value: ['undead'] } } })).toBe('default');
    expect(profileKeyFromTraits(null)).toBe('default');
  });

  test('unknown flag value falls back to traits', () => {
    expect(resolveProfile({ token: makeToken({ flag: 'bogus', traits: ['elf'] }), worldDefault: 'bogus', moduleId: 'm' })).toBe(
      VISION_PROFILES.elf,
    );
  });

  test('toColumnMajor transposes a 3x3 matrix', () => {
    expect(toColumnMajor([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([1, 4, 7, 2, 5, 8, 3, 6, 9]);
  });
});

describe('dark adaptation', () => {
  function makeAdaptation() {
    let now = 0;
    const adaptation = new DarkAdaptation({ now: () => now });
    return { adaptation, advance: (ms) => (now += ms) };
  }

  test('first observation does not change exposure', () => {
    const { adaptation } = makeAdaptation();
    adaptation.observe('darkness', { darkSeconds: 8 });
    expect(adaptation.exposure()).toBe(1);
  });

  test('bright to darkness starts dark and recovers over the configured time', () => {
    const { adaptation, advance } = makeAdaptation();
    adaptation.observe('bright', { darkSeconds: 8 });
    adaptation.observe('darkness', { darkSeconds: 8 });
    expect(adaptation.exposure()).toBeCloseTo(0.45);
    advance(4000);
    const midway = adaptation.exposure();
    expect(midway).toBeGreaterThan(0.45);
    expect(midway).toBeLessThan(1);
    advance(4001);
    expect(adaptation.exposure()).toBe(1);
  });

  test('darkness to bright overexposes briefly', () => {
    const { adaptation, advance } = makeAdaptation();
    adaptation.observe('darkness', { darkSeconds: 8 });
    adaptation.observe('bright', { darkSeconds: 8 });
    expect(adaptation.exposure()).toBeCloseTo(1.8);
    advance(2001);
    expect(adaptation.exposure()).toBe(1);
  });

  test('faster profiles adapt sooner and one step changes less', () => {
    const { adaptation, advance } = makeAdaptation();
    adaptation.observe('dim', { darkSeconds: 8, rate: 4 });
    adaptation.observe('darkness', { darkSeconds: 8, rate: 4 });
    expect(adaptation.exposure()).toBeCloseTo(0.7);
    advance(2001);
    expect(adaptation.exposure()).toBe(1);
  });

  test('ignores unknown light levels and resets', () => {
    const { adaptation } = makeAdaptation();
    adaptation.observe('bright', { darkSeconds: 8 });
    adaptation.observe(null, { darkSeconds: 8 });
    adaptation.observe('darkness', { darkSeconds: 8 });
    expect(adaptation.exposure()).toBeLessThan(1);
    adaptation.reset();
    expect(adaptation.exposure()).toBe(1);
  });
});
