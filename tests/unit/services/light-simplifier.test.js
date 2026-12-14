import {
  clusterLights,
  isSimplifiableLight,
  lightSignature,
  mergeCluster,
  planLightSimplification,
} from '../../../scripts/services/Lights/light-simplifier.js';

let nextId = 1;
function light(x, y, { config = {}, ...extra } = {}) {
  const id = `l${nextId++}`;
  const source = {
    _id: id,
    x,
    y,
    elevation: 0,
    rotation: 0,
    walls: true,
    vision: false,
    hidden: false,
    locked: false,
    flags: {},
    config: {
      negative: false,
      angle: 360,
      bright: 5,
      dim: 10,
      color: '#3388ff',
      alpha: 0.5,
      animation: { type: 'glow', speed: 5, intensity: 5, reverse: false },
      darkness: { min: 0, max: 1 },
      ...config,
    },
    ...extra,
  };
  return { id, ...source, toObject: () => JSON.parse(JSON.stringify(source)) };
}

const ids = (docs) => docs.map((doc) => doc.id).sort();

describe('light simplifier', () => {
  beforeEach(() => {
    nextId = 1;
  });

  test('signature ignores id, position, radii and lock but keeps colour, animation and bright/dim ratio', () => {
    const a = light(0, 0);
    const b = light(500, 500, { config: { bright: 10, dim: 20 }, locked: true });
    expect(lightSignature(a)).toBe(lightSignature(b));
    expect(lightSignature(a)).not.toBe(lightSignature(light(0, 0, { config: { color: '#ff0000' } })));
    expect(lightSignature(a)).not.toBe(
      lightSignature(light(0, 0, { config: { animation: { type: 'torch', speed: 5, intensity: 5, reverse: false } } })),
    );
    expect(lightSignature(a)).not.toBe(lightSignature(light(0, 0, { config: { bright: 0, dim: 10 } })));
    expect(lightSignature(a)).not.toBe(lightSignature(light(0, 0, { elevation: 10 })));
    expect(lightSignature(a)).not.toBe(lightSignature(light(0, 0, { walls: false })));
  });

  test('darkness, directional, vision, hidden, unlit and flagged lights are never merged', () => {
    expect(isSimplifiableLight(light(0, 0))).toBe(true);
    expect(isSimplifiableLight(light(0, 0, { config: { negative: true } }))).toBe(false);
    expect(isSimplifiableLight(light(0, 0, { config: { angle: 90 } }))).toBe(false);
    expect(isSimplifiableLight(light(0, 0, { vision: true }))).toBe(false);
    expect(isSimplifiableLight(light(0, 0, { hidden: true }))).toBe(false);
    expect(isSimplifiableLight(light(0, 0, { config: { bright: 0, dim: 0 } }))).toBe(false);
    expect(isSimplifiableLight(light(0, 0, { flags: { 'pf2e-visioner': { darknessRank: 4 } } }))).toBe(false);
    expect(isSimplifiableLight(light(0, 0, { flags: { 'pf2e-visioner': { heightenedDarkness: true } } }))).toBe(
      false,
    );
    expect(isSimplifiableLight(light(0, 0, { flags: { 'some-module': { tag: 'x' } } }))).toBe(true);
    expect(isSimplifiableLight(light(0, 0, { flags: { 'some-module': {} } }))).toBe(true);
  });

  test('visioner default darkness flags count as no flags', () => {
    const visionerDefaults = { 'pf2e-visioner': { darknessRank: '', heightenedDarkness: false } };
    const defaulted = light(0, 0, { flags: visionerDefaults });
    expect(isSimplifiableLight(defaulted)).toBe(true);
    expect(lightSignature(defaulted)).toBe(lightSignature(light(0, 0)));
  });

  const animaterFlags = (moths) => ({
    animater: { chimney: 'false', flame: 'false', moths, smoke: 'false', smokeColor: 'blue' },
  });

  test('lights with identical module flags merge and keep those flags', () => {
    const docs = [light(0, 0, { flags: animaterFlags('true') }), light(20, 0, { flags: animaterFlags('true') })];
    const plan = planLightSimplification(docs, { tolerance: 10, pxPerUnit: 10 });
    expect(plan.deleteIds.sort()).toEqual(['l1', 'l2']);
    expect(plan.creates[0].flags).toEqual(animaterFlags('true'));
  });

  test('lights with different module flags do not merge', () => {
    const docs = [light(0, 0, { flags: animaterFlags('true') }), light(20, 0, { flags: animaterFlags('false') })];
    const plan = planLightSimplification(docs, { tolerance: 10, pxPerUnit: 10 });
    expect(plan.deleteIds).toEqual([]);
  });

  test('visioner defaults do not stop a light merging with an unflagged one', () => {
    const visionerDefaults = { 'pf2e-visioner': { darknessRank: '', heightenedDarkness: false } };
    const docs = [light(0, 0, { flags: visionerDefaults }), light(20, 0)];
    const plan = planLightSimplification(docs, { tolerance: 10, pxPerUnit: 10 });
    expect(plan.deleteIds.sort()).toEqual(['l1', 'l2']);
  });

  test('clusters lights that are within tolerance and share a signature', () => {
    const near = [light(0, 0), light(30, 0), light(0, 40)];
    const far = light(1000, 1000);
    const red = light(10, 10, { config: { color: '#ff0000' } });
    const clusters = clusterLights([...near, far, red], { tolerancePx: 50 });
    const sizes = clusters.map((c) => c.length).sort();
    expect(sizes).toEqual([1, 1, 3]);
    expect(ids(clusters.find((c) => c.length === 3))).toEqual(ids(near));
  });

  test('zero tolerance keeps every light on its own', () => {
    const clusters = clusterLights([light(0, 0), light(10, 0)], { tolerancePx: 0 });
    expect(clusters).toHaveLength(2);
  });

  test('wall-constrained lights do not cluster across a blocking wall', () => {
    const left = light(0, 0);
    const right = light(40, 0);
    const wallAt = 20;
    const canReach = (a, b) => Math.min(a.x, b.x) >= wallAt || Math.max(a.x, b.x) <= wallAt;
    expect(clusterLights([left, right], { tolerancePx: 100, canReach })).toHaveLength(2);
  });

  test('lights that ignore walls cluster even when the reach test blocks them', () => {
    const canReach = () => false;
    const clusters = clusterLights([light(0, 0, { walls: false }), light(40, 0, { walls: false })], {
      tolerancePx: 100,
      canReach,
    });
    expect(clusters).toHaveLength(1);
  });

  test('members the centroid cannot reach are dropped from the cluster', () => {
    const a = light(0, 0);
    const b = light(40, 0);
    const c = light(0, 40);
    const canReach = (from, to) => !(to.x === 40 && from.x !== 40 && from.x !== 0);
    const clusters = clusterLights([a, b, c], { tolerancePx: 100, canReach });
    expect(clusters.map(ids).sort()).toEqual([['l1', 'l3'], ['l2']]);
  });

  test('merged light sits at the centroid with a dim radius covering every member and the same bright/dim ratio', () => {
    const merged = mergeCluster([light(0, 0), light(100, 0)], 20);
    expect(merged.x).toBe(50);
    expect(merged.y).toBe(0);
    expect(merged.config.dim).toBe(12.5);
    expect(merged.config.bright).toBe(6.25);
    expect(merged.config.color).toBe('#3388ff');
    expect(merged._id).toBeUndefined();
  });

  test('plan replaces each multi-light cluster with one light and leaves singles alone', () => {
    const docs = [light(0, 0), light(20, 0), light(40, 0), light(2000, 0), light(10, 0, { config: { negative: true } })];
    const plan = planLightSimplification(docs, { tolerance: 10, pxPerUnit: 10 });
    expect(plan.before).toBe(5);
    expect(plan.after).toBe(3);
    expect(plan.deleteIds.sort()).toEqual(['l1', 'l2', 'l3']);
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0].x).toBe(20);
  });

  test('plan with nothing to merge is empty', () => {
    const plan = planLightSimplification([light(0, 0), light(5000, 0)], { tolerance: 10, pxPerUnit: 10 });
    expect(plan.deleteIds).toEqual([]);
    expect(plan.after).toBe(2);
  });
});
