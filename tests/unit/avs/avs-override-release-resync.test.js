import '../../setup.js';

import { MODULE_ID } from '../../../scripts/constants.js';

const mockRecalculateForTokens = jest.fn(async () => undefined);
const mockCalculate = jest.fn(async () => 'observed');
const mockSetVisibilityBetween = jest.fn(async () => true);
const mockIsWriter = jest.fn(() => true);

jest.mock('../../../scripts/visibility/auto-visibility/EventDrivenVisibilitySystem.js', () => ({
  __esModule: true,
  eventDrivenVisibilitySystem: {
    recalculateForTokens: (...args) => mockRecalculateForTokens(...args),
  },
}));
jest.mock('../../../scripts/visibility/auto-visibility/index.js', () => ({
  __esModule: true,
  optimizedVisibilityCalculator: {
    calculateVisibilityWithoutOverrides: (...args) => mockCalculate(...args),
  },
}));
jest.mock('../../../scripts/stores/visibility-map.js', () => ({
  ...jest.requireActual('../../../scripts/stores/visibility-map.js'),
  setVisibilityBetween: (...args) => mockSetVisibilityBetween(...args),
}));
jest.mock('../../../scripts/services/gm-election.js', () => ({
  ...jest.requireActual('../../../scripts/services/gm-election.js'),
  isCurrentSceneAvsWriter: () => mockIsWriter(),
}));

import { AvsOverrideManager } from '../../../scripts/chat/services/infra/AvsOverrideManager.js';

function makeToken(id, flags = {}) {
  const document = {
    id,
    flags: { [MODULE_ID]: flags },
    getFlag: (moduleId, key) => document.flags[moduleId]?.[key],
    unsetFlag: jest.fn(async (moduleId, key) => {
      delete document.flags[moduleId][key];
    }),
  };
  return { id, name: id, document, actor: { type: 'npc' } };
}

function stealthOverride(observerId, targetId) {
  return {
    state: 'unnoticed',
    detectionState: 'undetected',
    awarenessState: 'unnoticed',
    source: 'encounter_stealth_initiative',
    observerId,
    targetId,
  };
}

describe('released AVS overrides do not leave stale visibility behind', () => {
  let observer;
  let stealther;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsWriter.mockReturnValue(true);
    game.user.isGM = true;
    observer = makeToken('pc');
    stealther = makeToken('kobold', {
      'avs-override-from-pc': stealthOverride('pc', 'kobold'),
    });
    const tokens = [observer, stealther];
    canvas.tokens.placeables = tokens;
    canvas.tokens.get = jest.fn((id) => tokens.find((token) => token.id === id) ?? null);
  });

  test('removing every override of a token that is only a target recalculates it', async () => {
    await AvsOverrideManager.removeAllOverridesInvolving('kobold');

    expect(mockRecalculateForTokens).toHaveBeenCalledWith(['kobold']);
  });

  test('a token without overrides is not recalculated', async () => {
    stealther.document.flags[MODULE_ID] = {};

    await AvsOverrideManager.removeAllOverridesInvolving('kobold');

    expect(mockRecalculateForTokens).not.toHaveBeenCalled();
  });

  test('removing every override on a non-writer GM stores the fresh pair state', async () => {
    mockIsWriter.mockReturnValue(false);

    await AvsOverrideManager.removeAllOverridesInvolving('kobold');

    expect(mockSetVisibilityBetween).toHaveBeenCalledWith(
      observer,
      stealther,
      'observed',
      expect.objectContaining({ source: 'avs_control_release' }),
    );
  });

  test('deferred removal on a non-writer GM stores the fresh pair state', async () => {
    mockIsWriter.mockReturnValue(false);

    await AvsOverrideManager.removeOverride('pc', 'kobold', { deferAvsRefresh: true });

    expect(mockSetVisibilityBetween).toHaveBeenCalledWith(
      observer,
      stealther,
      'observed',
      expect.objectContaining({ source: 'avs_control_release' }),
    );
  });

  test('deferred removal on the writer GM leaves the pair to the bulk recalculation', async () => {
    await AvsOverrideManager.removeOverride('pc', 'kobold', { deferAvsRefresh: true });

    expect(mockSetVisibilityBetween).not.toHaveBeenCalled();
  });
});
