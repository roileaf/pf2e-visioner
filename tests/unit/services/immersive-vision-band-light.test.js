import { bandPolygon, createBandLightSourceClass } from '../../../scripts/services/ImmersiveVision/band-light-source.js';

class FakePolygon {
  constructor(points) {
    this.points = points;
  }
}

class FakeSource {
  initialize(data) {
    this.data = data;
    return this;
  }

  _getPolygonConfiguration() {
    return { radius: 10, angle: 360 };
  }
}

const band = [90, 100, 110, 100, 120, 300, 80, 300];

describe('band light source', () => {
  test('clips the light polygon to the shaft band', () => {
    const BandSource = createBandLightSourceClass(FakeSource, FakePolygon);
    const source = new BandSource().initialize({ dim: 200, band });
    expect(source.data).toEqual({ dim: 200 });
    const config = source._getPolygonConfiguration();
    expect(config.radius).toBe(10);
    expect(config.boundaryShapes).toHaveLength(1);
    expect(config.boundaryShapes[0].points).toEqual(band);
  });

  test('leaves the polygon unclipped without a band', () => {
    const BandSource = createBandLightSourceClass(FakeSource, FakePolygon);
    const source = new BandSource().initialize({ dim: 200 });
    expect(source._getPolygonConfiguration().boundaryShapes).toBeUndefined();
  });

  test('rejects malformed bands', () => {
    expect(bandPolygon([1, 2, 3], FakePolygon)).toBeNull();
    expect(bandPolygon(null, FakePolygon)).toBeNull();
  });
});
