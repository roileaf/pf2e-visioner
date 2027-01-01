import '../../setup.js';
import { VisionAnalyzer } from '../../../scripts/visibility/auto-visibility/VisionAnalyzer.js';

describe('line of sight to a raised creature past the end of a wall (#310)', () => {
  let originals;
  let analyzer;

  beforeEach(() => {
    originals = {
      Ray: global.foundry.canvas.geometry.Ray,
      intersection: global.foundry.utils.lineLineIntersection,
      walls: global.canvas.walls,
      modules: global.game.modules,
      size: global.canvas.grid.size,
      PIXI: global.PIXI,
      CONST: global.CONST,
    };
    global.canvas.grid.size = 100;
    global.foundry.canvas.geometry.Ray = class {
      constructor(A, B) {
        this.A = A;
        this.B = B;
      }
    };
    global.foundry.utils.lineLineIntersection = intersect;
    global.CONST = { WALL_SENSE_TYPES: { NONE: 0, LIMITED: 10, NORMAL: 20, PROXIMITY: 30, DISTANCE: 40 } };
    global.PIXI = { ...global.PIXI, Circle: class {} };
    analyzer = VisionAnalyzer.getInstance();
    analyzer.clearCache();
  });

  afterEach(() => {
    global.foundry.canvas.geometry.Ray = originals.Ray;
    global.foundry.utils.lineLineIntersection = originals.intersection;
    global.canvas.walls = originals.walls;
    global.game.modules = originals.modules;
    global.canvas.grid.size = originals.size;
    global.PIXI = originals.PIXI;
    global.CONST = originals.CONST;
    analyzer.clearCache();
  });

  function intersect(a, b, c, d) {
    const denominator = (d.y - c.y) * (b.x - a.x) - (d.x - c.x) * (b.y - a.y);
    if (!denominator) return null;
    const t0 = ((d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x)) / denominator;
    return { x: a.x + t0 * (b.x - a.x), y: a.y + t0 * (b.y - a.y), t0 };
  }

  function token(id, x, y, elevation) {
    return {
      ...createMockToken({ id }),
      id,
      name: id,
      center: { x: x + 50, y: y + 50 },
      externalRadius: 50,
      document: { id, x, y, width: 1, height: 1, elevation, flags: {} },
    };
  }

  function pair(elevation) {
    const observer = token('observer', 500, 500, 0);
    observer.vision = {
      active: true,
      los: {
        points: [0, 0, 1, 0, 1, 1],
        contains: () => true,
        intersectCircle: () => ({ points: [1, 1, 2, 2, 3, 3] }),
      },
    };
    return [observer, token('target', 1500, 1100, elevation)];
  }

  function wall(flags = {}) {
    global.canvas.walls = {
      placeables: [
        { document: { id: 'wall', c: [900, 100, 900, 2000], door: 0, ds: 0, sight: 20, sound: 20, move: 20, flags } },
      ],
    };
  }

  test.each([0, 15])('a wall without a height gives the same answer at %s ft', (elevation) => {
    wall();
    expect(analyzer.hasLineOfSight(...pair(elevation))).toBe(true);
  });

  test('a wall with a height on the line still blocks a raised creature', () => {
    global.game.modules = { get: (id) => (id === 'wall-height' ? { active: true } : null) };
    wall({ 'wall-height': { bottom: 0, top: 30 } });
    expect(analyzer.hasLineOfSight(...pair(15))).toBe(false);
  });
});
