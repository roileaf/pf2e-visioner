import {
  calendarMoonLit,
  calendarMoonSky,
  litFromPhaseName,
  litFromPosition,
  skyPresetForMoonLit,
} from '../../../scripts/services/ImmersiveVision/calendar-moon.js';
import { openingLightData } from '../../../scripts/services/ImmersiveVision/daylight-openings.js';
import { calendarSkyChanges } from '../../../scripts/services/ImmersiveVision/sky-presets.js';

const activeModules = (...ids) => ({ get: (id) => ({ active: ids.includes(id) }) });

describe('calendar moon', () => {
  test('converts cycle position and phase names to the lit fraction', () => {
    expect(litFromPosition(0)).toBeCloseTo(0);
    expect(litFromPosition(0.5)).toBeCloseTo(1);
    expect(litFromPosition(0.25)).toBeCloseTo(0.5);
    expect(litFromPosition('x')).toBeNull();
    expect(litFromPhaseName('Full Moon')).toBe(1);
    expect(litFromPhaseName('waxing-gibbous')).toBe(0.85);
    expect(litFromPhaseName('First Quarter')).toBe(0.5);
    expect(litFromPhaseName('New Moon')).toBe(0);
    expect(litFromPhaseName('')).toBeNull();
  });

  test('reads the brightest Calendaria moon', () => {
    const api = { getAllMoonPhases: () => [{ position: 0.1 }, { position: 0.5 }] };
    expect(calendarMoonLit({ modules: activeModules('calendaria'), globals: { CALENDARIA: { api } } })).toBeCloseTo(1);
  });

  test('falls back to the first Calendaria moon when the list is empty', () => {
    const api = { getAllMoonPhases: () => [], getMoonPhase: () => ({ position: 0.25 }) };
    expect(calendarMoonLit({ modules: activeModules('calendaria'), globals: { CALENDARIA: { api } } })).toBeCloseTo(0.5);
  });

  test('reads Simple Calendar Reborn when Calendaria is not active', () => {
    const api = { getAllMoons: () => [{ currentPhase: { name: 'Waning Crescent', icon: 'waning-crescent' } }] };
    const globals = { SimpleCalendar: { api }, CALENDARIA: { api: {} } };
    expect(calendarMoonLit({ modules: activeModules('foundryvtt-simple-calendar-reborn'), globals })).toBe(0.15);
  });

  test('knows no moon without a calendar', () => {
    expect(calendarMoonLit({ modules: activeModules(), globals: {} })).toBeNull();
    expect(calendarMoonSky(null)).toBeNull();
  });

  test('picks the sky preset from the moon', () => {
    expect(skyPresetForMoonLit(1)).toBe('full');
    expect(skyPresetForMoonLit(0.85)).toBe('full');
    expect(skyPresetForMoonLit(0.5)).toBe('half');
    expect(skyPresetForMoonLit(0.15)).toBe('crescent');
    expect(skyPresetForMoonLit(0)).toBe('starlight');
    expect(skyPresetForMoonLit(null)).toBeNull();
  });
});

describe('calendar moonbeams through openings', () => {
  const region = { bounds: { x: 100, y: 200, width: 100, height: 50 }, document: { elevation: { bottom: 0 } } };
  const behavior = {
    id: 'b1',
    disabled: false,
    system: { direction: 180, reach: 30, spread: 60, brightFraction: 0.5, maxOutdoorDarkness: 0.5, followSun: true },
  };

  test('a bright calendar moon shines in along the opening facing', () => {
    const data = openingLightData({ region, behavior, distancePixels: 20, sceneDarkness: 0.9, sun: calendarMoonSky(1) });
    expect(data).toMatchObject({ bright: 0, dim: 600, rotation: 0 });
    expect(openingLightData({ region, behavior, distancePixels: 20, sceneDarkness: 0.9, sun: calendarMoonSky(0.3) })).toBeNull();
  });
});

describe('sky preset following the calendar', () => {
  const options = { moduleId: 'mod', syncsWithClock: () => false, followsAnimater: () => false };
  const scene = (preset, darknessLevel) => ({ flags: { mod: { skyPreset: preset } }, environment: { darknessLevel } });

  test('updates only scenes that follow the calendar and need a change', () => {
    expect(calendarSkyChanges(scene('calendar', 0.85), 'full', options).environment.darknessLevel).toBe(0.55);
    expect(calendarSkyChanges(scene('calendar', 0.55), 'full', options)).toBeNull();
    expect(calendarSkyChanges(scene('half', 0.85), 'full', options)).toBeNull();
    expect(calendarSkyChanges(scene('calendar', 0.85), 'full', { ...options, syncsWithClock: () => true })).toBeNull();
    expect(calendarSkyChanges(scene('calendar', 0.85), 'full', { ...options, followsAnimater: () => true })).toBeNull();
  });
});
