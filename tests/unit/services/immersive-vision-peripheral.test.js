import { jest } from '@jest/globals';

import {
  attachFilter,
  computeVignetteUniforms,
  detachFilter,
  findAnimaterRoofLayer,
  PeripheralVisionController,
  resolveFilterHost,
  resolveFocusToken,
  viewStateIsNeutral,
} from '../../../scripts/services/ImmersiveVision/peripheral-vision.js';
import { VISION_PROFILES } from '../../../scripts/services/ImmersiveVision/vision-profiles.js';

function makePixi() {
  return {
    Filter: jest.fn(function Filter(vertex, fragment, uniforms) {
      this.fragment = fragment;
      this.uniforms = uniforms;
      this.enabled = true;
    }),
  };
}

function makeCanvas({ controlled = [], placeables = [] } = {}) {
  return {
    ready: true,
    environment: { filters: null },
    tokens: { controlled, placeables },
    stage: { worldTransform: { apply: ({ x, y }) => ({ x: x / 2, y: y / 2 }) } },
    app: { screen: { width: 1600, height: 900 }, ticker: { add: jest.fn(), remove: jest.fn() } },
  };
}

describe('peripheral vision focus token', () => {
  test('prefers the controlled token', () => {
    const token = { id: 'a' };
    expect(resolveFocusToken({ tokensLayer: { controlled: [token] }, user: { isGM: true } })).toBe(token);
  });

  test('GM without a controlled token has no focus', () => {
    expect(resolveFocusToken({ tokensLayer: { controlled: [], placeables: [] }, user: { isGM: true } })).toBeNull();
  });

  test('player falls back to their owned character token', () => {
    const own = { actor: { id: 'pc' }, isOwner: true };
    const other = { actor: { id: 'pc' }, isOwner: false };
    const layer = { controlled: [], placeables: [other, own] };
    expect(resolveFocusToken({ tokensLayer: layer, user: { isGM: false, character: { id: 'pc' } } })).toBe(own);
    expect(resolveFocusToken({ tokensLayer: layer, user: { isGM: false, character: null } })).toBeNull();
  });
});

describe('peripheral vision uniforms and host', () => {
  test('radii scale with the shorter screen side', () => {
    const uniforms = computeVignetteUniforms({
      screenPoint: { x: 10, y: 20 },
      screenWidth: 1600,
      screenHeight: 900,
      strength: 0.5,
    });
    expect(uniforms.center).toEqual([10, 20]);
    expect(uniforms.innerRadius).toBeCloseTo(450 * 0.55);
    expect(uniforms.outerRadius).toBeCloseTo(900);
    expect(uniforms.strength).toBe(0.5);
  });

  test('prefers the environment group and falls back to primary', () => {
    expect(resolveFilterHost({ environment: 'env', primary: 'prim' })).toBe('env');
    expect(resolveFilterHost({ primary: 'prim' })).toBe('prim');
    expect(resolveFilterHost(null)).toBeNull();
  });

  test('attach keeps existing filters and is idempotent; detach restores them', () => {
    const existing = { id: 'core' };
    const filter = { id: 'pv' };
    const host = { filters: [existing] };
    attachFilter(host, filter);
    attachFilter(host, filter);
    expect(host.filters).toEqual([existing, filter]);
    detachFilter(host, filter);
    expect(host.filters).toEqual([existing]);
    detachFilter(host, existing);
    expect(host.filters).toBeNull();
  });
});

const peripheralState = (strength) => () => ({ peripheralStrength: strength, profile: VISION_PROFILES.default, exposure: 1 });

describe('PeripheralVisionController', () => {
  test('enable attaches filter, registers ticker, and centers on the focus token', () => {
    const token = { center: { x: 400, y: 200 } };
    const canvasRef = makeCanvas({ controlled: [token] });
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: peripheralState(0.7),
    });
    controller.enable();
    expect(canvasRef.environment.filters).toEqual([controller.filter]);
    expect(canvasRef.app.ticker.add).toHaveBeenCalledWith(controller.tick);
    expect(controller.filter.enabled).toBe(true);
    expect(Array.from(controller.filter.uniforms.center)).toEqual([200, 100]);
    expect(controller.filter.uniforms.strength).toBe(0.7);
  });

  test('update disables the filter pass when there is no focus token', () => {
    const canvasRef = makeCanvas();
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: true }),
      viewState: peripheralState(0.6),
    });
    controller.enable();
    expect(controller.filter.enabled).toBe(false);
  });

  test('disable removes ticker and filter', () => {
    const token = { center: { x: 0, y: 0 } };
    const canvasRef = makeCanvas({ controlled: [token] });
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: peripheralState(0.6),
    });
    controller.enable();
    controller.disable();
    expect(canvasRef.app.ticker.remove).toHaveBeenCalledWith(controller.tick);
    expect(canvasRef.environment.filters).toBeNull();
  });

  test('enable does nothing before the canvas is ready', () => {
    const canvasRef = { ...makeCanvas(), ready: false };
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: peripheralState(0.6),
    });
    controller.enable();
    expect(controller.filter).toBeNull();
    expect(canvasRef.environment.filters).toBeNull();
  });

  test('applies profile color, focus and exposure uniforms', () => {
    const token = { center: { x: 400, y: 200 } };
    const canvasRef = makeCanvas({ controlled: [token] });
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: () => ({ peripheralStrength: 0, profile: VISION_PROFILES.owl, exposure: 0.5 }),
    });
    controller.enable();
    const { uniforms } = controller.filter;
    expect(controller.filter.enabled).toBe(true);
    expect(uniforms.saturation).toBe(VISION_PROFILES.owl.saturation);
    expect(uniforms.exposure).toBe(0.5);
    expect(uniforms.innerRadius).toBeCloseTo(450 * 0.55 * VISION_PROFILES.owl.focus);
  });

  test('uploads color matrices column-major', () => {
    const token = { center: { x: 0, y: 0 } };
    const canvasRef = makeCanvas({ controlled: [token] });
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: () => ({ peripheralStrength: 0, profile: VISION_PROFILES.canid, exposure: 1 }),
    });
    controller.enable();
    const matrix = VISION_PROFILES.canid.colorMatrix;
    expect(controller.filter.uniforms.colorMatrix[1]).toBeCloseTo(matrix[3]);
    expect(controller.filter.uniforms.colorMatrix[3]).toBeCloseTo(matrix[1]);
  });

  test('also filters Animater painted roofs, keeping their own filters, and lets go on disable', () => {
    const token = { center: { x: 0, y: 0 } };
    const roofTint = { id: 'roof-tint' };
    const roofs = { name: 'animater.paintedRoofs', filters: [roofTint] };
    const canvasRef = { ...makeCanvas({ controlled: [token] }), interface: { children: [{ name: 'other' }, roofs] } };
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: peripheralState(0.6),
    });
    controller.enable();
    expect(roofs.filters).toEqual([roofTint, controller.filter]);
    controller.update();
    expect(roofs.filters).toEqual([roofTint, controller.filter]);
    controller.disable();
    expect(roofs.filters).toEqual([roofTint]);
  });

  test('reattaches when Animater rebuilds its roof layer', () => {
    const token = { center: { x: 0, y: 0 } };
    const first = { name: 'animater.paintedRoofs', filters: null };
    const canvasRef = { ...makeCanvas({ controlled: [token] }), interface: { children: [first] } };
    const controller = new PeripheralVisionController({
      canvasRef: () => canvasRef,
      pixi: () => makePixi(),
      user: () => ({ isGM: false }),
      viewState: peripheralState(0.6),
    });
    controller.enable();
    first.destroyed = true;
    const second = { name: 'animater.paintedRoofs', filters: null };
    canvasRef.interface.children = [second];
    controller.update();
    expect(second.filters).toEqual([controller.filter]);
  });
});

describe('findAnimaterRoofLayer', () => {
  test('finds the roof layer under interface or effects and skips destroyed ones', () => {
    const roofs = { name: 'animater.paintedRoofs' };
    expect(findAnimaterRoofLayer({ effects: { children: [roofs] } })).toBe(roofs);
    expect(findAnimaterRoofLayer({ interface: { children: [{ ...roofs, destroyed: true }] } })).toBeNull();
    expect(findAnimaterRoofLayer(null)).toBeNull();
  });
});

describe('viewStateIsNeutral', () => {
  test('neutral only without peripheral, exposure change or colored profile', () => {
    const base = { peripheralStrength: 0, profile: VISION_PROFILES.default, exposure: 1 };
    expect(viewStateIsNeutral(base)).toBe(true);
    expect(viewStateIsNeutral({ ...base, profile: VISION_PROFILES.human })).toBe(true);
    expect(viewStateIsNeutral({ ...base, peripheralStrength: 0.3 })).toBe(false);
    expect(viewStateIsNeutral({ ...base, exposure: 0.6 })).toBe(false);
    expect(viewStateIsNeutral({ ...base, profile: VISION_PROFILES.dwarf })).toBe(false);
  });
});
