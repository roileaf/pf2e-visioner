import '../../setup.js';
import AvsOverrideManager from '../../../scripts/chat/services/infra/AvsOverrideManager.js';
import { TimedOverrideManager } from '../../../scripts/services/TimedOverrideManager.js';
import * as visibilityMap from '../../../scripts/stores/visibility-map.js';

describe('expiring an override', () => {
  afterEach(() => jest.restoreAllMocks());

  test('clears the old state before removal recalculates the pair (#317)', async () => {
    const observer = createMockToken({ id: 'observer' });
    const target = createMockToken({ id: 'target' });
    canvas.tokens.get = (id) => [observer, target].find((token) => token.id === id) ?? null;
    const calls = [];
    jest.spyOn(visibilityMap, 'getVisibilityMap').mockReturnValue({ target: 'hidden' });
    jest.spyOn(visibilityMap, 'setVisibilityMap').mockImplementation(async (_token, map) => {
      calls.push(['clear', map]);
    });
    jest.spyOn(AvsOverrideManager, 'removeOverride').mockImplementation(async () => {
      calls.push(['remove']);
      return true;
    });

    await TimedOverrideManager._expireOverride({
      token: target,
      observerId: 'observer',
      targetId: 'target',
    });

    expect(calls).toEqual([['clear', {}], ['remove']]);
  });
});
