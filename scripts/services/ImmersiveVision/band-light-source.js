export function bandPolygon(points, PolygonClass) {
  const values = (points ?? []).map(Number);
  if (values.length < 8 || values.some((value) => !Number.isFinite(value))) return null;
  return new PolygonClass(values.slice(0, 8));
}

export function createBandLightSourceClass(BaseSource, PolygonClass) {
  return class BandLightSource extends BaseSource {
    band = null;

    initialize(data = {}, options) {
      const { band, ...rest } = data;
      this.band = bandPolygon(band, PolygonClass);
      return super.initialize(rest, options);
    }

    _getPolygonConfiguration() {
      const config = super._getPolygonConfiguration();
      if (!this.band) return config;
      return { ...config, boundaryShapes: [...(config.boundaryShapes ?? []), this.band] };
    }
  };
}
