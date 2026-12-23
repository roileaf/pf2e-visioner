import '../../setup.js';

import { registerSettings } from '../../../scripts/settings.js';
import { registerImmersiveVisionHooks } from '../../../scripts/services/ImmersiveVision/immersive-vision-hooks.js';
import { clearSettingValueCache } from '../../../scripts/utils/setting-value-cache.js';

const NIGHT_EYES_KEYS = ['nightEyesGlimpse', 'nightEyesSilhouette'];

describe('immersive vision token refresh', () => {
  let handlers;
  let values;
  let originalGet;
  let originalRegister;
  let originalOn;

  const fire = (hook, ...args) => handlers.get(hook).forEach((handler) => handler(...args));
  const refreshTokens = (count) => {
    for (let i = 0; i < count; i++) fire('refreshToken', { id: 't' }, { refreshVisibility: true });
  };
  const nightEyesReads = () =>
    game.settings.get.mock.calls.filter(([, key]) => NIGHT_EYES_KEYS.includes(key)).length;
  const onChangeFor = (key) =>
    game.settings.register.mock.calls.find(([, name]) => name === key)[2].onChange;

  beforeEach(() => {
    jest.useFakeTimers();
    handlers = new Map();
    values = { nightEyesGlimpse: false, nightEyesSilhouette: false };
    originalGet = game.settings.get;
    originalRegister = game.settings.register;
    originalOn = Hooks.on;
    game.settings.get = jest.fn((_module, key) => values[key]);
    game.settings.register = jest.fn();
    Hooks.on = jest.fn((hook, handler) => {
      handlers.set(hook, [...(handlers.get(hook) ?? []), handler]);
    });
    clearSettingValueCache();
    registerImmersiveVisionHooks();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    game.settings.get = originalGet;
    game.settings.register = originalRegister;
    Hooks.on = originalOn;
    clearSettingValueCache();
  });

  test('reads each night eyes setting once across repeated refreshes', () => {
    refreshTokens(50);
    fire('sightRefresh');
    fire('lightingRefresh');

    expect(nightEyesReads()).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(NIGHT_EYES_KEYS)('follows live changes to %s', (key) => {
    registerSettings();
    refreshTokens(1);
    expect(jest.getTimerCount()).toBe(0);

    values[key] = true;
    onChangeFor(key)(true);
    refreshTokens(1);
    expect(jest.getTimerCount()).toBe(1);
    jest.runOnlyPendingTimers();

    values[key] = false;
    onChangeFor(key)(false);
    refreshTokens(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
