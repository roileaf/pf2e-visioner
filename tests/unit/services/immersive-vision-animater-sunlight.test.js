import {
  boundsHaveShaft,
  pointDarkness,
  shaftGeometry,
  shaftLightData,
  shaftSourceId,
  wantedShaftLights,
} from '../../../scripts/services/ImmersiveVision/animater-sunlight.js';

const southShaft = { points: [90, 100, 110, 100, 120, 300, 80, 300], alpha: 1, wallId: 'w1' };
const sun = { toward: 180, strength: 1, moon: false };
const dark = () => 1;
const lit = () => 0.2;

describe('Animater shaft geometry', () => {
  test('cone starts at the opening and points along the shaft', () => {
    const geometry = shaftGeometry(southShaft.points);
    expect(geometry.origin).toEqual({ x: 100, y: 100 });
    expect(geometry.length).toBeCloseTo(200);
    expect(geometry.direction).toBeCloseTo(180);
    expect(geometry.angle).toBeGreaterThan(10);
    expect(geometry.angle).toBeLessThan(30);
  });

  test('rejects malformed shafts', () => {
    expect(shaftGeometry([1, 2, 3])).toBeNull();
    expect(shaftGeometry([0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
  });
});

describe('Animater shaft lights', () => {
  test('sunlight shaft into a dark interior becomes bright and dim light', () => {
    const data = shaftLightData({ shaft: southShaft, sun, darknessAt: dark });
    expect(data).toMatchObject({ x: 100, y: 100, walls: true, vision: false });
    expect(data.dim).toBeCloseTo(200);
    expect(data.bright).toBeCloseTo(80);
    expect(data.rotation).toBeCloseTo(0);
  });

  test('no light where the floor is already lit or the window is shut', () => {
    expect(shaftLightData({ shaft: southShaft, sun, darknessAt: lit })).toBeNull();
    expect(shaftLightData({ shaft: { ...southShaft, alpha: 0 }, sun, darknessAt: dark })).toBeNull();
  });

  test('only a bright moon makes a dim moonbeam', () => {
    const fullMoon = { toward: 180, strength: 0.3, moon: true, lit: 1 };
    const moonbeam = shaftLightData({ shaft: southShaft, sun: fullMoon, darknessAt: dark });
    expect(moonbeam.bright).toBe(0);
    expect(moonbeam.dim).toBeCloseTo(200);
    expect(shaftLightData({ shaft: southShaft, sun: { ...fullMoon, lit: 0.3 }, darknessAt: dark })).toBeNull();
  });

  test('skips openings a Daylight Through Opening region already covers', () => {
    const sunlight = { shafts: [southShaft, { ...southShaft, wallId: null }] };
    const wanted = wantedShaftLights({ sunlight, sun, darknessAt: dark });
    expect([...wanted.keys()]).toEqual([shaftSourceId(southShaft, 0), 'pf2e-visioner.daylight.animater.i1']);
    const covered = wantedShaftLights({ sunlight, sun, darknessAt: dark, coveredBounds: [{ x: 50, y: 50, width: 100, height: 100 }] });
    expect(covered.size).toBe(0);
    expect(wantedShaftLights({ sunlight: null, sun, darknessAt: dark }).size).toBe(0);
  });
});

describe('Animater shaft darkness probe', () => {
  test('probes darkness at ground elevation so darkness regions count', () => {
    const effects = { getDarknessLevel: (point) => (point.elevation === undefined ? 0 : 1) };
    expect(pointDarkness(effects, { x: 1, y: 2 })).toBe(1);
    expect(pointDarkness(effects, { x: 1, y: 2, elevation: 10 })).toBe(1);
    expect(pointDarkness({}, { x: 1, y: 2 }, 0.3)).toBe(0.3);
  });
});

describe('Animater paints the window light', () => {
  test('shaft lights are rules-only with no colour of their own', () => {
    const data = shaftLightData({ shaft: southShaft, sun, darknessAt: dark });
    expect(data).toMatchObject({ color: null, alpha: 0, luminosity: 0, angle: 360, band: southShaft.points });
  });

  test('finds regions whose opening Animater paints a shaft for', () => {
    const sunlight = { shafts: [southShaft] };
    expect(boundsHaveShaft({ x: 50, y: 50, width: 100, height: 100 }, sunlight)).toBe(true);
    expect(boundsHaveShaft({ x: 500, y: 500, width: 100, height: 100 }, sunlight)).toBe(false);
    expect(boundsHaveShaft(null, sunlight)).toBe(false);
    expect(boundsHaveShaft({ x: 50, y: 50, width: 100, height: 100 }, null)).toBe(false);
  });
});
