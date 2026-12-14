import '../../setup.js';

import { VisionerTokenManager } from '../../../scripts/managers/token-manager/TokenManager.js';
import { createHiddenWallIndicator } from '../../../scripts/services/Walls/wall-indicator-rendering.js';
import { syncHiddenHazardIndicator } from '../../../scripts/services/hidden-hazard-indicators.js';
import { syncAttachedEffectVisibility } from '../../../scripts/services/sequencer-attached-effect-visibility.js';
import { TimedOverrideManager } from '../../../scripts/services/TimedOverrideManager.js';

function makeDisplayObject() {
  return {
    children: [],
    parent: null,
    scale: { set: jest.fn() },
    addChild: jest.fn(function addChild(child) {
      child.parent = this;
      this.children.push(child);
    }),
    removeChild: jest.fn(),
    destroy: jest.fn(),
    clear: jest.fn(),
    lineStyle: jest.fn(),
    beginFill: jest.fn(),
    drawPolygon: jest.fn(),
    drawCircle: jest.fn(),
    endFill: jest.fn(),
  };
}

describe('visioner hot paths', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('token manager coalesces a burst of refresh requests into one render', () => {
    jest.useFakeTimers();
    const manager = { rendered: true, render: jest.fn() };
    for (let i = 0; i < 5; i += 1) {
      VisionerTokenManager.prototype._scheduleAutoRefresh.call(manager, 100);
      VisionerTokenManager.prototype._scheduleAutoRefresh.call(manager, 50);
    }
    jest.advanceTimersByTime(200);
    expect(manager.render).toHaveBeenCalledTimes(1);
  });

  test('hidden wall glow is drawn once and only its alpha animates', () => {
    const pixi = {
      Graphics: jest.fn(() => makeDisplayObject()),
      Container: jest.fn(() => makeDisplayObject()),
    };
    const frames = [];
    const wall = { document: { id: 'wall', c: [0, 0, 100, 0], door: 0 } };
    const indicator = createHiddenWallIndicator({
      wall,
      half: 10,
      pixi,
      parent: makeDisplayObject(),
      sparkleCount: 2,
      includeInnerHighlight: true,
      scheduleFrame: (fn) => {
        frames.push(fn);
        return () => {};
      },
      random: () => 0.5,
    });
    const shimmer = indicator.children[0].children[0];
    const drawsAfterCreate = shimmer.drawPolygon.mock.calls.length;
    const alphas = new Set();
    for (let i = 0; i < 5; i += 1) {
      jest.spyOn(Date, 'now').mockReturnValue(1000 + i * 500);
      frames.at(-1)();
      alphas.add(shimmer.alpha);
    }
    expect(shimmer.clear).not.toHaveBeenCalled();
    expect(shimmer.drawPolygon.mock.calls.length).toBe(drawsAfterCreate);
    expect(alphas.size).toBeGreaterThan(1);
  });

  test('hidden hazard sync skips the observer scan for ordinary tokens', () => {
    let reads = 0;
    const canvasLayer = {
      get tokens() {
        reads += 1;
        return { placeables: [] };
      },
    };
    const token = { document: { id: 'goblin' }, actor: { type: 'npc' } };
    expect(syncHiddenHazardIndicator(token, { canvasLayer, user: { isGM: true } })).toBe(false);
    expect(reads).toBe(0);
  });

  test('sequencer sync still restores effects it hid once the token is visible', () => {
    const token = { visible: false, mesh: {} };
    const tokens = { get: () => token };
    const effect = {
      data: { source: 'Scene.s.Token.t1', attachTo: { active: true } },
      renderable: true,
    };
    syncAttachedEffectVisibility({ effects: [effect], tokens });
    expect(effect.renderable).toBe(false);
    token.visible = true;
    syncAttachedEffectVisibility({ effects: [effect], tokens });
    expect(effect.renderable).toBe(true);
    expect(() => syncAttachedEffectVisibility({ effects: [], tokens })).not.toThrow();
  });

  test('unpausing shifts all of a token\'s timers in one document update', async () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const target = createMockToken({
      id: 'target',
      actor: createMockActor({ type: 'npc' }),
      flags: {
        'pf2e-visioner': {
          'avs-override-from-a': { timedOverride: { type: 'realtime', expiresAt: now + 10_000 } },
          'avs-override-from-b': { timedOverride: { type: 'realtime', expiresAt: now + 20_000 } },
        },
      },
    });
    global.canvas.tokens.placeables = [target];
    global.game.user.isGM = true;

    global.game.paused = true;
    await TimedOverrideManager.handlePauseGame(true);
    now += 5_000;
    global.game.paused = false;
    await TimedOverrideManager.handlePauseGame(false);

    expect(target.document.setFlag).not.toHaveBeenCalled();
    expect(target.document.update).toHaveBeenCalledTimes(1);
    expect(TimedOverrideManager.getTimerData('a', 'target').expiresAt).toBe(1_000_000 + 15_000);
    expect(TimedOverrideManager.getTimerData('b', 'target').expiresAt).toBe(1_000_000 + 25_000);
  });
});

describe('lesser cover revalidation', () => {
  test('overlapping requests share one geometry pass', async () => {
    jest.resetModules();
    jest.doMock('../../../scripts/cover/auto-cover/CoverDetector.js', () => ({
      detectBetweenTokens: jest.fn(() => 'none'),
      detectFromPoint: jest.fn(() => 'none'),
    }));
    const system = (await import('../../../scripts/cover/auto-cover/AutoCoverSystem.js')).default;
    const pass = jest.spyOn(system, '_revalidateLesserCoverNow').mockResolvedValue(undefined);

    await Promise.all([
      system.revalidateLesserCover(),
      system.revalidateLesserCover(),
      system.revalidateLesserCover(),
    ]);
    expect(pass).toHaveBeenCalledTimes(1);

    await system.revalidateLesserCover();
    expect(pass).toHaveBeenCalledTimes(2);
  });
});
