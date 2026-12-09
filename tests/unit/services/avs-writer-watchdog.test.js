import {
  createAvsWriterWatchdog,
  isTokenMoveChange,
} from '../../../scripts/services/avs-writer-watchdog.js';

function makeTimers() {
  const pending = new Map();
  let nextId = 1;
  return {
    setTimer: jest.fn((fn, ms) => {
      const id = nextId++;
      pending.set(id, { fn, ms });
      return id;
    }),
    clearTimer: jest.fn((id) => pending.delete(id)),
    fire() {
      const entries = [...pending.entries()];
      pending.clear();
      for (const [, entry] of entries) entry.fn();
    },
    get size() {
      return pending.size;
    },
  };
}

function makeWatchdog(overrides = {}) {
  const timers = makeTimers();
  const warn = jest.fn();
  const watchdog = createAvsWriterWatchdog({
    isWatcher: () => true,
    isAvsExpected: () => true,
    getSceneId: () => 'scene-1',
    getWriterName: () => 'Gamemaster',
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    warn,
    timeoutMs: 15000,
    ...overrides,
  });
  return { watchdog, timers, warn };
}

describe('createAvsWriterWatchdog', () => {
  test('warns with the writer name when a move gets no heartbeat in time', () => {
    const { watchdog, timers, warn } = makeWatchdog();
    watchdog.noteMove('scene-1');
    expect(timers.setTimer).toHaveBeenCalledWith(expect.any(Function), 15000);
    timers.fire();
    expect(warn).toHaveBeenCalledWith('Gamemaster');
  });

  test('does not warn when the writer heartbeat arrives after the move', () => {
    const { watchdog, timers, warn } = makeWatchdog();
    watchdog.noteMove('scene-1');
    watchdog.noteHeartbeat({ sceneId: 'scene-1' });
    timers.fire();
    expect(warn).not.toHaveBeenCalled();
    expect(timers.size).toBe(0);
  });

  test('ignores heartbeats for other scenes', () => {
    const { watchdog, timers, warn } = makeWatchdog();
    watchdog.noteMove('scene-1');
    watchdog.noteHeartbeat({ sceneId: 'scene-2' });
    timers.fire();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('ignores moves on scenes other than the viewed one', () => {
    const { watchdog, timers } = makeWatchdog();
    watchdog.noteMove('scene-2');
    expect(timers.setTimer).not.toHaveBeenCalled();
  });

  test('ignores moves when this client is not a watcher', () => {
    const { watchdog, timers } = makeWatchdog({ isWatcher: () => false });
    watchdog.noteMove('scene-1');
    expect(timers.setTimer).not.toHaveBeenCalled();
  });

  test('ignores moves when AVS is not expected to run', () => {
    const { watchdog, timers } = makeWatchdog({ isAvsExpected: () => false });
    watchdog.noteMove('scene-1');
    expect(timers.setTimer).not.toHaveBeenCalled();
  });

  test('keeps a single pending deadline across repeated moves', () => {
    const { watchdog, timers } = makeWatchdog();
    watchdog.noteMove('scene-1');
    watchdog.noteMove('scene-1');
    expect(timers.setTimer).toHaveBeenCalledTimes(1);
  });

  test('warns once per stall and re-arms after a heartbeat', () => {
    const { watchdog, timers, warn } = makeWatchdog();
    watchdog.noteMove('scene-1');
    timers.fire();
    watchdog.noteMove('scene-1');
    timers.fire();
    expect(warn).toHaveBeenCalledTimes(1);
    watchdog.noteHeartbeat({ sceneId: 'scene-1' });
    watchdog.noteMove('scene-1');
    timers.fire();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test('does not warn if the client stopped watching before the deadline', () => {
    let watcher = true;
    const { watchdog, timers, warn } = makeWatchdog({ isWatcher: () => watcher });
    watchdog.noteMove('scene-1');
    watcher = false;
    timers.fire();
    expect(warn).not.toHaveBeenCalled();
  });

  test('reset clears a pending deadline', () => {
    const { watchdog, timers, warn } = makeWatchdog();
    watchdog.noteMove('scene-1');
    watchdog.reset();
    timers.fire();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('isTokenMoveChange', () => {
  test('detects position and elevation changes only', () => {
    expect(isTokenMoveChange({ x: 1 })).toBe(true);
    expect(isTokenMoveChange({ y: 1 })).toBe(true);
    expect(isTokenMoveChange({ elevation: 5 })).toBe(true);
    expect(isTokenMoveChange({ flags: {} })).toBe(false);
    expect(isTokenMoveChange(null)).toBe(false);
  });
});
