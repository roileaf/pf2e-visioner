import '../../setup.js';
import { deletionUpdate, isForcedDeletion } from '../../../scripts/utils/forced-deletion.js';

describe('deletionUpdate', () => {
  const original = foundry.data.operators.ForcedDeletion;
  afterEach(() => { foundry.data.operators.ForcedDeletion = original; });

  test('uses a ForcedDeletion instance on Foundry v14', () => {
    class ForcedDeletion {}
    foundry.data.operators.ForcedDeletion = ForcedDeletion;

    const nested = deletionUpdate('tokenA');
    const path = deletionUpdate('tokenA', 'flags.pf2e-visioner.detection');

    expect(Object.keys(nested)).toEqual(['tokenA']);
    expect(nested.tokenA).toBeInstanceOf(ForcedDeletion);
    expect(Object.keys(path)).toEqual(['flags.pf2e-visioner.detection.tokenA']);
    expect(isForcedDeletion(Object.values(path)[0])).toBe(true);
  });

  test('falls back to the -= key on Foundry v13', () => {
    foundry.data.operators.ForcedDeletion = undefined;

    expect(deletionUpdate('tokenA')).toEqual({ '-=tokenA': null });
    expect(deletionUpdate('tokenA', 'flags.pf2e-visioner.detection')).toEqual({
      'flags.pf2e-visioner.detection.-=tokenA': null,
    });
    expect(isForcedDeletion(null)).toBe(false);
    expect(isForcedDeletion(undefined)).toBe(false);
  });
});
