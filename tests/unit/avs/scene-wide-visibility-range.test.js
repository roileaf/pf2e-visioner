import '../../setup.js';
import { SpatialAnalysisService } from '../../../scripts/visibility/auto-visibility/core/SpatialAnalysisService.js';
import { DependencyInjectionContainer } from '../../../scripts/visibility/auto-visibility/core/DependencyInjectionContainer.js';

describe('visibility range follows the scene size (#311)', () => {
  let originals;
  let service;

  beforeEach(() => {
    originals = {
      dimensions: global.canvas.dimensions,
      size: global.canvas.grid.size,
      distance: global.canvas.scene.grid.distance,
      tokens: global.canvas.tokens.placeables,
    };
    global.canvas.grid.size = 100;
    global.canvas.scene.grid.distance = 5;
    global.canvas.tokens.placeables = [];
    service = new SpatialAnalysisService({}, { isExcludedToken: () => false }, {});
  });

  afterEach(() => {
    global.canvas.dimensions = originals.dimensions;
    global.canvas.grid.size = originals.size;
    global.canvas.scene.grid.distance = originals.distance;
    global.canvas.tokens.placeables = originals.tokens;
  });

  test('covers the whole scene and follows a scene change at once', () => {
    global.canvas.dimensions = { width: 4000, height: 3000 };
    expect(service.getMaxVisibilityDistance()).toBe(250);
    global.canvas.dimensions = { width: 8000, height: 6000 };
    expect(service.getMaxVisibilityDistance()).toBe(500);
  });

  test('keeps the 100 ft minimum on a small scene', () => {
    global.canvas.dimensions = { width: 300, height: 400 };
    expect(service.getMaxVisibilityDistance()).toBe(100);
  });

  test('the batch processor is not pinned to the range of the first scene', async () => {
    const services = await new DependencyInjectionContainer().getCoreServices();
    expect(services.spatialAnalysisService).toBeDefined();
    expect(services.maxVisibilityDistance).toBeUndefined();
  });
});
