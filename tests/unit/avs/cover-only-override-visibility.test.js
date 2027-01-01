import '../../setup.js';
import { OverrideBatchCache } from '../../../scripts/visibility/auto-visibility/core/OverrideBatchCache.js';
import { buildBatchResultApplicationPlan } from '../../../scripts/visibility/auto-visibility/core/BatchResultApplicationPolicy.js';
import { overrideMatchesVisibility } from '../../../scripts/visibility/perception-profile.js';

function makePair(flag) {
  const flags = { 'avs-override-from-observer': flag };
  const observer = { document: { id: 'observer' } };
  const target = {
    actor: {},
    document: { id: 'target', getFlag: (_moduleId, key) => flags[key] },
  };
  return { observer, target };
}

const takeCover = {
  state: 'avs',
  coverOnly: true,
  source: 'take_cover_action',
  expectedCover: 'standard',
  hasConcealment: false,
};

function applyHidden({ observer, target }) {
  return buildBatchResultApplicationPlan({
    updates: [{ observer, target, visibility: 'hidden' }],
    getVisibilityMap: () => ({ target: 'observed' }),
    overrideMatchesVisibility,
  });
}

describe('cover-only overrides leave visibility to AVS', () => {
  test('the batch cache reports no visibility override', () => {
    const { observer, target } = makePair(takeCover);
    const cache = new OverrideBatchCache(null);
    expect(cache.getOverrideState('observer', 'target', observer, target)).toBeNull();
  });

  test('a cover-only override from the override service is ignored too', () => {
    const { observer, target } = makePair(undefined);
    const cache = new OverrideBatchCache({ getActiveOverrideForTokens: () => takeCover });
    expect(cache.getOverrideState('observer', 'target', observer, target)).toBeNull();
  });

  test('the batch cache still reports an explicit visibility override', () => {
    const { observer, target } = makePair({ state: 'hidden', source: 'hide_action' });
    const cache = new OverrideBatchCache(null);
    expect(cache.getOverrideState('observer', 'target', observer, target)).toBe('hidden');
  });

  test('a calculated hidden result is applied despite cover tracking', () => {
    const plan = applyHidden(makePair(takeCover));
    expect(plan.appliedUpdates).toEqual([expect.objectContaining({ visibility: 'hidden' })]);
  });

  test('a calculated result never replaces a conflicting visibility override', () => {
    const plan = applyHidden(makePair({ state: 'observed', source: 'manual_action' }));
    expect(plan.appliedUpdates).toEqual([]);
  });
});
