import '../../setup.js';
import AvsOverrideManager from '../../../scripts/chat/services/infra/AvsOverrideManager.js';
import { OverrideValidationManager } from '../../../scripts/visibility/auto-visibility/core/OverrideValidationManager.js';

const MODULE_ID = 'pf2e-visioner';

describe('dropping a Hide result in the open (#318)', () => {
  let remove;

  beforeEach(async () => {
    remove = jest.spyOn(AvsOverrideManager, 'removeOverride').mockResolvedValue(true);
    await game.settings.set(MODULE_ID, 'avsDropHideWithoutCover', true);
  });

  afterEach(async () => {
    remove.mockRestore();
    await game.settings.set(MODULE_ID, 'avsDropHideWithoutCover', false);
  });

  async function moveHider({ visibility = 'observed', cover = 'none', manualCover, override = {}, flags = {} } = {}) {
    const hider = createMockToken({
      id: 'hider',
      actor: createMockActor({ type: 'npc' }),
      flags: {
        [MODULE_ID]: {
          'avs-override-from-observer': { state: 'hidden', source: 'hide_action', ...override },
          ...flags,
        },
      },
    });
    const observer = createMockToken({
      id: 'observer',
      actor: createMockActor({ type: 'character' }),
      flags: { [MODULE_ID]: manualCover ? { cover: { hider: manualCover } } : {} },
    });
    canvas.tokens.placeables = [hider, observer];
    canvas.tokens.get = (id) => canvas.tokens.placeables.find((token) => token.id === id) ?? null;
    const manager = new OverrideValidationManager(
      { isExcludedToken: () => false },
      { getTokenPosition: () => ({ x: 0, y: 0, elevation: 0 }) },
      { calculateVisibility: async () => visibility },
    );
    manager.showOverrideValidationDialog = jest.fn();
    await manager.validateOverridesForToken('hider', {
      optimizedVisibilityCalculator: { calculateVisibilityWithoutOverrides: async () => visibility },
      coverDetector: { detectFromPoint: () => cover },
    });
  }

  test('drops the result when neither cover nor concealment is left', async () => {
    await moveHider();
    expect(remove).toHaveBeenCalledWith('observer', 'hider');
  });

  test('is off by default', async () => {
    const { DEFAULT_SETTINGS } = await import('../../../scripts/constants.js');
    expect(DEFAULT_SETTINGS.avsDropHideWithoutCover).toMatchObject({ scope: 'world', default: false });
    await game.settings.set(MODULE_ID, 'avsDropHideWithoutCover', false);
    await moveHider();
    expect(remove).not.toHaveBeenCalled();
  });

  test.each([
    ['concealment', { visibility: 'concealed' }],
    ['darkness', { visibility: 'hidden' }],
    ['standard cover', { cover: 'standard' }],
    ['manually set cover', { manualCover: 'greater' }],
    ['an ongoing Sneak', { flags: { 'sneak-active': true } }],
    ['a manual override', { override: { source: 'manual_action' } }],
  ])('keeps the result with %s', async (_label, setup) => {
    await moveHider(setup);
    expect(remove).not.toHaveBeenCalled();
  });
});
