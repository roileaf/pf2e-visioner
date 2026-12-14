import '../../setup.js';

import { clearCentralizedRAF, scheduleRAF, setPanningState } from '../../../scripts/utils/scheduler.js';
import { applyNightEyesLook, NIGHT_EYES_LOOKS } from '../../../scripts/services/ImmersiveVision/night-eyes.js';
import { PeekManager } from '../../../scripts/services/Peek/PeekManager.js';
import { PeekRegistry } from '../../../scripts/services/Peek/PeekRegistry.js';

describe('visioner low-priority perf fixes', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('callbacks skipped during a pan run once the pan ends', () => {
    jest.useFakeTimers();
    clearCentralizedRAF();
    const deferred = jest.fn();
    const normal = jest.fn();
    setPanningState(true);
    scheduleRAF(deferred, true);
    scheduleRAF(normal, false);
    jest.advanceTimersByTime(100);
    expect(normal).toHaveBeenCalledTimes(1);
    expect(deferred).not.toHaveBeenCalled();

    setPanningState(false);
    jest.advanceTimersByTime(100);
    expect(deferred).toHaveBeenCalledTimes(1);
    clearCentralizedRAF();
  });

  test('night eyes destroys the filters it removes', () => {
    const made = [];
    class Filter {
      constructor() {
        this.destroy = jest.fn();
        this.matrix = [];
        made.push(this);
      }
      saturate() {}
      desaturate() {}
      brightness() {}
      contrast() {}
      greyscale() {}
      tint() {}
      night() {}
      sepia() {}
    }
    const pixi = { BlurFilter: Filter, ColorMatrixFilter: Filter };
    const token = { mesh: { filters: null } };
    applyNightEyesLook(token, NIGHT_EYES_LOOKS.GLIMPSE, pixi);
    const first = [...made];
    applyNightEyesLook(token, NIGHT_EYES_LOOKS.NONE, pixi);
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((filter) => filter.destroy.mock.calls.length === 1)).toBe(true);
  });

  test('peek heartbeat timer runs only while a peek is active', () => {
    const intervals = [];
    jest.spyOn(global, 'setInterval').mockImplementation(() => {
      intervals.push(intervals.length + 1);
      return intervals.length;
    });
    const cleared = jest.spyOn(global, 'clearInterval').mockImplementation(() => {});
    jest.spyOn(document, 'addEventListener').mockImplementation(() => {});
    const mgr = new PeekManager({
      registry: new PeekRegistry(),
      renderer: { apply: jest.fn(), clear: jest.fn() },
      socket: { sendUpdate: jest.fn(), sendEnd: jest.fn() },
      recompute: jest.fn(),
      now: () => 1000,
    });
    mgr.init();
    expect(intervals).toHaveLength(0);

    const token = createMockToken({ id: 'p', x: 0, y: 0, width: 1, height: 1 });
    mgr.startCornerPeek(token, { x: 500, y: 0 });
    expect(intervals).toHaveLength(1);

    mgr.endPeek('p', 'keyup');
    expect(cleared).toHaveBeenCalledWith(1);
  });

  test('slow door ignores plain wheel events without a hit test', async () => {
    let wheel = null;
    jest.spyOn(document, 'addEventListener').mockImplementation((type, fn) => {
      if (type === 'wheel') wheel = fn;
    });
    document.elementFromPoint = jest.fn(() => null);
    let registerSlowDoorInteraction;
    await jest.isolateModulesAsync(async () => {
      ({ registerSlowDoorInteraction } = await import('../../../scripts/services/Peek/slow-door.js'));
    });
    registerSlowDoorInteraction({ getControl: () => null, requestStep: jest.fn(), libWrapperAdapter: null });
    expect(wheel).toEqual(expect.any(Function));

    wheel({ shiftKey: false, clientX: 1, clientY: 1, target: document.body });
    expect(document.elementFromPoint).not.toHaveBeenCalled();
  });
});
