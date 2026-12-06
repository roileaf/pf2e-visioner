const ORIGINAL_STRENGTH_KEY = '_pvOriginalBlurStrength';
const OWN_FILTER_KEY = '_pvSoftEdgeFilter';

function visionMask(canvasRef) {
  return canvasRef?.masks?.vision ?? null;
}

function restoreNativeBlur(mask) {
  const native = mask.blurFilter;
  if (native && ORIGINAL_STRENGTH_KEY in mask) {
    native._configuredStrength = mask[ORIGINAL_STRENGTH_KEY];
  }
  delete mask[ORIGINAL_STRENGTH_KEY];
}

function removeOwnFilter(canvasRef, mask) {
  const own = mask[OWN_FILTER_KEY];
  if (!own) return;
  mask.filters = (mask.filters ?? []).filter((filter) => filter !== own);
  canvasRef.blurFilters?.delete?.(own);
  mask[OWN_FILTER_KEY] = null;
}

function boostNativeBlur(canvasRef, mask, softness) {
  const native = mask.blurFilter;
  if (!(ORIGINAL_STRENGTH_KEY in mask)) mask[ORIGINAL_STRENGTH_KEY] = native._configuredStrength;
  const base = mask[ORIGINAL_STRENGTH_KEY] ?? canvasRef.blur?.strength ?? 0;
  native._configuredStrength = base + softness;
}

function addOwnBlur(canvasRef, mask, softness, pixi) {
  const filter = mask[OWN_FILTER_KEY] ?? canvasRef.createBlurFilter(softness);
  filter._configuredStrength = softness;
  filter.blendMode = pixi.BLEND_MODES.NORMAL;
  if (!mask[OWN_FILTER_KEY]) {
    mask.filters = [...(mask.filters ?? []), filter];
    mask.filterArea = canvasRef.app.renderer.screen;
    mask[OWN_FILTER_KEY] = filter;
  }
}

export function applyVisionEdgeSoftness(canvasRef, softness, pixi = globalThis.PIXI) {
  const mask = visionMask(canvasRef);
  if (!mask) return false;
  if (!(softness > 0)) {
    restoreNativeBlur(mask);
    removeOwnFilter(canvasRef, mask);
  } else if (mask.blurFilter) {
    removeOwnFilter(canvasRef, mask);
    boostNativeBlur(canvasRef, mask, softness);
  } else {
    addOwnBlur(canvasRef, mask, softness, pixi);
  }
  canvasRef.updateBlur?.();
  canvasRef.perception?.update?.({ refreshVision: true });
  return true;
}
