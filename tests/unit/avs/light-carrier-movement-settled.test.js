import '../../setup.js';
import { AvsInvalidationCoordinator } from '../../../scripts/visibility/auto-visibility/core/AvsInvalidationCoordinator.js';
import { PositionManager } from '../../../scripts/visibility/auto-visibility/core/PositionManager.js';
import { TokenEventHandler } from '../../../scripts/visibility/auto-visibility/core/TokenEventHandler.js';

describe('a light carrier that has stopped moving (#314)', () => {
  let visibilityState;
  let handler;
  let bystanders;

  beforeEach(() => {
    jest.useFakeTimers();
    global.canvas.grid.size = 100;
    global.canvas.scene.grid.distance = 5;
    bystanders = { start: { x: 550, y: 550 }, end: { x: 2550, y: 550 }, far: { x: 5550, y: 550 } };
    visibilityState = {
      markTokenChangedWithSpatialOptimization: jest.fn(),
      markAllTokensChangedImmediate: jest.fn(),
      recalculateForTokens: jest.fn(),
    };
    const systemState = { shouldProcessEvents: () => true, debug: jest.fn() };
    const coordinator = new AvsInvalidationCoordinator({
      systemStateProvider: systemState,
      visibilityStateManager: visibilityState,
      cacheManager: {},
      spatialAnalyzer: { getTokensInRange, getAffectedTokens: jest.fn(() => new Set()) },
    });
    handler = new TokenEventHandler(
      systemState, visibilityState, {}, { isExcludedToken: () => false }, {},
      new PositionManager(systemState), {}, {}, coordinator,
    );
  });

  afterEach(() => jest.useRealTimers());

  function getTokensInRange(position, feet) {
    return Object.entries(bystanders)
      .filter(([, at]) => Math.hypot(at.x - position.x, at.y - position.y) / 20 <= feet)
      .map(([id]) => ({ document: { id } }));
  }

  function carrier(light, x = 2500) {
    return {
      id: 'carrier', name: 'Carrier', x, y: 500, width: 1, height: 1, elevation: 0, light,
      getFlag: () => null, object: { actor: { id: 'actor', items: [] } },
    };
  }

  async function move(tokenDoc, origin) {
    await handler.handleMoveToken(
      tokenDoc, { origin, destination: { x: tokenDoc.x, y: 500 } }, {}, 'gm',
    );
    await jest.advanceTimersByTimeAsync(200);
  }

  test('creatures at both ends of the move are recalculated', async () => {
    await move(carrier({ bright: 20, dim: 40 }), { x: 500, y: 500 });
    const ids = visibilityState.recalculateForTokens.mock.calls.flatMap(([tokens]) => tokens);
    expect(ids).toEqual(expect.arrayContaining(['start', 'end']));
    expect(ids).not.toContain('far');
    expect(visibilityState.markAllTokensChangedImmediate).not.toHaveBeenCalled();
  });

  test('an unknown starting point recalculates the whole scene', async () => {
    await move(carrier({ bright: 20, dim: 40 }), undefined);
    expect(visibilityState.markAllTokensChangedImmediate).toHaveBeenCalledTimes(1);
  });

  test('a creature without a light adds no extra work', async () => {
    await move(carrier({ bright: 0, dim: 0 }), { x: 500, y: 500 });
    expect(visibilityState.recalculateForTokens).not.toHaveBeenCalled();
    expect(visibilityState.markAllTokensChangedImmediate).not.toHaveBeenCalled();
  });
});
