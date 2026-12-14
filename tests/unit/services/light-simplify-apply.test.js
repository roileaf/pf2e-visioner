import { jest } from '@jest/globals';
import {
  applyLightSimplification,
  getLightSimplifyBackup,
  LIGHT_SIMPLIFY_BACKUP_FLAG,
  sceneLightReach,
  undoLightSimplification,
} from '../../../scripts/services/Lights/light-simplify-apply.js';

function mockScene(initialLights) {
  let nextId = 100;
  const flags = {};
  const lights = new Map();
  const add = (source) => {
    const id = source._id ?? `n${nextId++}`;
    const stored = { ...source, _id: id };
    const doc = { id, ...stored, toObject: () => JSON.parse(JSON.stringify(stored)) };
    lights.set(id, doc);
    return doc;
  };
  initialLights.forEach(add);
  return {
    grid: { size: 100, distance: 5 },
    get lights() {
      return lights.values();
    },
    createEmbeddedDocuments: jest.fn(async (_type, sources, options = {}) =>
      sources.map((source) => add(options.keepId ? source : { ...source, _id: undefined })),
    ),
    deleteEmbeddedDocuments: jest.fn(async (_type, ids) => ids.forEach((id) => lights.delete(id))),
    setFlag: jest.fn(async (_mod, key, value) => {
      flags[key] = value;
    }),
    unsetFlag: jest.fn(async (_mod, key) => {
      delete flags[key];
    }),
    getFlag: (_mod, key) => flags[key] ?? null,
    lightIds: () => [...lights.keys()].sort(),
  };
}

const config = { negative: false, angle: 360, bright: 5, dim: 10, color: '#3388ff', animation: { type: null } };
const base = { elevation: 0, walls: true, vision: false, hidden: false, flags: {}, config };
const mushrooms = [
  { _id: 'a', x: 0, y: 0, ...base },
  { _id: 'b', x: 100, y: 0, ...base },
  { _id: 'c', x: 0, y: 100, ...base },
];
const darkness = { _id: 'dark', x: 50, y: 50, ...base, config: { ...config, negative: true } };
const farAway = { _id: 'far', x: 5000, y: 5000, ...base };
const reachAll = () => true;

describe('light simplification apply/undo', () => {
  test('apply replaces the cluster, keeps darkness and stores a backup on the scene', async () => {
    const scene = mockScene([...mushrooms, darkness, farAway]);
    const { applied, plan } = await applyLightSimplification(scene, 10, reachAll);
    expect(applied).toBe(true);
    expect(plan.before).toBe(5);
    expect(plan.after).toBe(3);
    expect(scene.lightIds()).toEqual(['dark', 'far', 'n100']);
    expect(scene.createEmbeddedDocuments.mock.calls[0][0]).toBe('AmbientLight');
    const backup = getLightSimplifyBackup(scene);
    expect(backup.createdIds).toEqual(['n100']);
    expect(backup.deleted.map((l) => l._id).sort()).toEqual(['a', 'b', 'c']);
    expect(scene.setFlag.mock.calls[0][1]).toBe(LIGHT_SIMPLIFY_BACKUP_FLAG);
  });

  test('apply is a no-op when nothing can be merged', async () => {
    const scene = mockScene([darkness, farAway]);
    const { applied } = await applyLightSimplification(scene, 10, reachAll);
    expect(applied).toBe(false);
    expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
    expect(scene.setFlag).not.toHaveBeenCalled();
  });

  test('undo removes created lights, restores originals with their ids and clears the backup', async () => {
    const scene = mockScene([...mushrooms, darkness]);
    await applyLightSimplification(scene, 10, reachAll);
    expect(await undoLightSimplification(scene)).toBe(true);
    expect(scene.lightIds()).toEqual(['a', 'b', 'c', 'dark']);
    expect(scene.createEmbeddedDocuments).toHaveBeenLastCalledWith(
      'AmbientLight',
      expect.arrayContaining([expect.objectContaining({ _id: 'a', x: 0, y: 0 })]),
      { keepId: true },
    );
    expect(getLightSimplifyBackup(scene)).toBeNull();
  });

  test('undo after two simplifications restores the true originals', async () => {
    const extra = { _id: 'd', x: 300, y: 0, ...base };
    const scene = mockScene([...mushrooms, extra]);
    await applyLightSimplification(scene, 10, reachAll);
    await applyLightSimplification(scene, 40, reachAll);
    expect(scene.lightIds()).toHaveLength(1);
    await undoLightSimplification(scene);
    expect(scene.lightIds()).toEqual(['a', 'b', 'c', 'd']);
  });

  test('undo without a backup does nothing', async () => {
    const scene = mockScene([...mushrooms]);
    expect(await undoLightSimplification(scene)).toBe(false);
    expect(scene.deleteEmbeddedDocuments).not.toHaveBeenCalled();
  });

  test('scene reach uses the light collision backend', () => {
    const backend = { testCollision: jest.fn(() => true) };
    const reach = sceneLightReach(backend);
    expect(reach({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(false);
    expect(backend.testCollision).toHaveBeenCalledWith({ x: 0, y: 0 }, { x: 10, y: 0 }, { type: 'light', mode: 'any' });
    expect(sceneLightReach(null)).toBeNull();
  });
});
