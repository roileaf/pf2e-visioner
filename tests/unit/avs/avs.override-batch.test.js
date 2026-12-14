/**
 * @jest-environment jsdom
 */

import '../../setup.js';

describe('AvsOverrideManager batched pair overrides', () => {
  function mkToken(id) {
    return {
      id,
      name: id,
      actor: {},
      document: {
        id,
        name: id,
        setFlag: jest.fn().mockResolvedValue(true),
        getFlag: jest.fn(),
        unsetFlag: jest.fn().mockResolvedValue(true),
        flags: { 'pf2e-visioner': {} },
      },
    };
  }

  async function loadManager() {
    const mocks = {
      setPerceptionProfileBetween: jest.fn().mockResolvedValue(true),
      setPerceptionProfilesBetween: jest.fn().mockResolvedValue(true),
      coverDetectors: 0,
    };
    let AvsOverrideManager;
    await jest.isolateModulesAsync(async () => {
      jest.doMock('../../../scripts/utils.js', () => ({
        __esModule: true,
        setPerceptionProfileBetween: mocks.setPerceptionProfileBetween,
        setPerceptionProfilesBetween: mocks.setPerceptionProfilesBetween,
        setVisibilityBetween: jest.fn().mockResolvedValue(true),
      }));
      jest.doMock('../../../scripts/cover/auto-cover/CoverDetector.js', () => ({
        __esModule: true,
        CoverDetector: class {
          constructor() {
            mocks.coverDetectors += 1;
          }
          detectBetweenTokens() {
            return 'standard';
          }
        },
      }));
      AvsOverrideManager = (
        await import('../../../scripts/chat/services/infra/AvsOverrideManager.js')
      ).default;
    });
    return { AvsOverrideManager, mocks };
  }

  beforeEach(() => {
    jest.resetModules();
    global.game.user.isGM = true;
    Hooks.call.mockClear();
    canvas.tokens.placeables = [];
  });

  test('one-way action over several targets writes the observer profiles once', async () => {
    const observer = mkToken('A');
    const targets = ['B', 'C', 'D'].map(mkToken);
    const { AvsOverrideManager, mocks } = await loadManager();

    await AvsOverrideManager.applyOverrides(
      observer,
      targets.map((target) => ({ target, state: 'hidden' })),
      { source: 'hide_action' },
    );

    expect(mocks.setPerceptionProfileBetween).not.toHaveBeenCalled();
    expect(mocks.setPerceptionProfilesBetween).toHaveBeenCalledTimes(1);
    const [writtenObserver, entries, options] = mocks.setPerceptionProfilesBetween.mock.calls[0];
    expect(writtenObserver).toBe(observer);
    expect(entries.map((entry) => entry.target.id)).toEqual(['B', 'C', 'D']);
    expect(options).toMatchObject({ isAutomatic: true, source: 'avs_override' });
    for (const target of targets) {
      expect(target.document.setFlag).toHaveBeenCalledTimes(1);
      expect(target.document.setFlag.mock.calls[0][2]).toMatchObject({
        state: 'hidden',
        expectedCover: 'standard',
        observerId: 'A',
      });
    }
    expect(mocks.coverDetectors).toBe(1);
    const announced = Hooks.call.mock.calls.filter(([name]) => name === 'pf2e-visioner.visibilityChanged');
    expect(announced).toHaveLength(3);
  });

  test('symmetric overrides group profile writes by observer', async () => {
    const observer = mkToken('A');
    const targets = ['B', 'C'].map(mkToken);
    const { AvsOverrideManager, mocks } = await loadManager();

    await AvsOverrideManager.applyOverrides(
      observer,
      targets.map((target) => ({ target, state: 'concealed' })),
      { source: 'bulk_sync' },
    );

    const observers = mocks.setPerceptionProfilesBetween.mock.calls.map(([token]) => token.id);
    expect(observers).toEqual(['A', 'B', 'C']);
    expect(observer.document.setFlag).toHaveBeenCalledTimes(2);
  });
});
