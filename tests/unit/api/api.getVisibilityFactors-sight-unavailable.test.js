import '../../setup.js';

const mockAnalyzer = {
  getVisionCapabilities: jest.fn(),
  distanceFeet: jest.fn(() => 10),
  hasLineOfSight: jest.fn(),
  isSoundBlocked: jest.fn(),
};

jest.mock('../../../scripts/visibility/auto-visibility/VisibilityCalculator.js', () => ({
  optimizedVisibilityCalculator: {
    getComponents: jest.fn(() => ({
      lightingCalculator: {
        getLightLevelAt: jest.fn(() => ({ level: 'bright', darknessRank: 0 })),
      },
      lightingRasterService: null,
    })),
  },
}));
jest.mock('../../../scripts/visibility/auto-visibility/VisionAnalyzer.js', () => ({
  VisionAnalyzer: { getInstance: jest.fn(() => mockAnalyzer) },
}));
jest.mock('../../../scripts/helpers/geometry-utils.js', () => ({
  calculateRealDistanceInFeet: jest.fn(() => 10),
}));
jest.mock('../../../scripts/services/scene-hearing-range.js', () => ({
  applyActiveSceneHearingRangeLimit: jest.fn(() => null),
}));
jest.mock('../../../scripts/utils.js', () => ({
  getVisibilityBetween: jest.fn(),
  getVisibilityMap: jest.fn(() => ({})),
}));

const { Pf2eVisionerApi } = require('../../../scripts/api.js');
const { getVisibilityBetween } = require('../../../scripts/utils.js');
const REASONS = 'PF2E_VISIONER.VISIBILITY_FACTORS.REASONS';

function makeToken(id, x) {
  return {
    id,
    document: { x, y: 0, width: 1, height: 1, elevation: 0, getFlag: jest.fn(() => null) },
    actor: { itemTypes: { condition: [] }, system: { traits: { value: [] } } },
  };
}

async function factorsFor(state, { hasVision = true, lineOfSight = true, soundBlocked = false } = {}) {
  getVisibilityBetween.mockReturnValue(state);
  mockAnalyzer.hasLineOfSight.mockReturnValue(lineOfSight);
  mockAnalyzer.isSoundBlocked.mockReturnValue(soundBlocked);
  mockAnalyzer.getVisionCapabilities.mockReturnValue({
    hasVision,
    sensingSummary: { hearing: { acuity: 'imprecise', range: Infinity } },
  });
  global.canvas.tokens.placeables = [makeToken('observer', 0), makeToken('target', 100)];
  return Pf2eVisionerApi.getVisibilityFactors('observer', 'target');
}

describe('getVisibilityFactors when sight is unavailable', () => {
  test('blames the blocked line of sight, not the light', async () => {
    const factors = await factorsFor('undetected', { lineOfSight: false, soundBlocked: true });
    expect(factors.reasons).toEqual([`${REASONS}.NO_LINE_OF_SIGHT`]);
    expect(factors.slugs).toEqual(['no-line-of-sight']);
    expect(factors.lighting).toBeNull();
  });

  test('says a target behind a wall is heard', async () => {
    const factors = await factorsFor('hidden', { lineOfSight: false });
    expect(factors.slugs).toEqual(['no-line-of-sight', 'hearing']);
  });

  test('says the observer has no vision', async () => {
    const factors = await factorsFor('hidden', { hasVision: false });
    expect(factors.reasons).toContain(`${REASONS}.OBSERVER_NO_VISION`);
    expect(factors.slugs).toEqual(['no-vision', 'hearing']);
    expect(factors.lighting).toBeNull();
  });

  test('keeps the light when sight works', async () => {
    const factors = await factorsFor('observed');
    expect(factors.lighting).toBe('bright');
    expect(factors.slugs).toEqual(['bright-light']);
  });

  test('has text for the new reasons in every language', () => {
    for (const lang of ['en', 'fr', 'pl', 'cn']) {
      const { REASONS: texts } =
        require(`../../../lang/${lang}.json`).PF2E_VISIONER.VISIBILITY_FACTORS;
      expect(texts.NO_LINE_OF_SIGHT).toBeTruthy();
      expect(texts.OBSERVER_NO_VISION).toBeTruthy();
    }
  });
});
