import '../../setup.js';

const mockIsSoundBlocked = jest.fn(() => false);

jest.mock('../../../scripts/visibility/auto-visibility/VisibilityCalculator.js', () => ({
  optimizedVisibilityCalculator: {
    calculateVisibility: jest.fn(async () => 'hidden'),
    getComponents: jest.fn(() => ({
      lightingCalculator: {
        getLightLevelAt: jest.fn(() => ({ level: 'bright', darknessRank: 0 })),
      },
      lightingRasterService: null,
    })),
  },
}));

jest.mock('../../../scripts/visibility/auto-visibility/VisionAnalyzer.js', () => ({
  VisionAnalyzer: {
    getInstance: jest.fn(() => ({
      getVisionCapabilities: jest.fn(() => ({
        hasDarkvision: false,
        hasLowLightVision: false,
        sensingSummary: { hearing: { range: Infinity } },
      })),
      distanceFeet: jest.fn(() => 10),
      isSoundBlocked: mockIsSoundBlocked,
    })),
  },
}));

jest.mock('../../../scripts/helpers/geometry-utils.js', () => ({
  calculateRealDistanceInFeet: jest.fn(() => 10),
}));

jest.mock('../../../scripts/services/scene-hearing-range.js', () => ({
  applyActiveSceneHearingRangeLimit: jest.fn((range) => range),
}));

jest.mock('../../../scripts/utils.js', () => ({
  getVisibilityBetween: jest.fn(() => 'hidden'),
  getVisibilityMap: jest.fn(() => ({})),
}));

const { Pf2eVisionerApi } = require('../../../scripts/api.js');

const REASONS = 'PF2E_VISIONER.VISIBILITY_FACTORS.REASONS';

function makeToken(id, conditions) {
  return {
    id,
    document: { x: 0, y: 0, width: 1, height: 1, elevation: 0, getFlag: jest.fn(() => null) },
    actor: {
      itemTypes: { condition: conditions.map((slug) => ({ slug })) },
      system: { traits: { value: [] } },
    },
  };
}

describe('getVisibilityFactors - hearing an invisible target', () => {
  beforeEach(() => {
    global.canvas.tokens.placeables = [makeToken('observer', []), makeToken('target', ['invisible'])];
  });

  test('explains Hidden by hearing while sound reaches the observer', async () => {
    mockIsSoundBlocked.mockReturnValue(false);

    const factors = await Pf2eVisionerApi.getVisibilityFactors('observer', 'target');

    expect(factors.reasons).toContain(`${REASONS}.HEARD_INVISIBLE_HIDDEN`);
    expect(factors.slugs).toContain('hearing');
  });

  test('does not claim the target is heard when Silence blocks sound', async () => {
    mockIsSoundBlocked.mockReturnValue(true);

    const factors = await Pf2eVisionerApi.getVisibilityFactors('observer', 'target');

    expect(factors.reasons).toEqual([`${REASONS}.TARGET_INVISIBLE`]);
    expect(factors.slugs).not.toContain('hearing');
  });
});
