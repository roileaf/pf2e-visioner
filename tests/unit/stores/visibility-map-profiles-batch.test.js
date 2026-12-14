import { setPerceptionProfilesBetween } from '../../../scripts/stores/visibility-map.js';
import { clearPendingPerceptionProfileWrites } from '../../../scripts/stores/visibility-profile-flag-persistence.js';

describe('setPerceptionProfilesBetween', () => {
  beforeEach(() => {
    global.game.user.isGM = true;
  });

  afterEach(() => {
    clearPendingPerceptionProfileWrites();
  });

  test('writes every target profile for one observer in a single flag write', async () => {
    const observer = global.createMockToken({ id: 'observer' });
    const targets = ['t1', 't2', 't3'].map((id) => global.createMockToken({ id }));
    const hidden = { detectionState: 'hidden', hasConcealment: false, coverState: 'none' };

    await setPerceptionProfilesBetween(
      observer,
      targets.map((target) => ({ target, profile: hidden })),
      { skipEphemeralUpdate: true },
    );

    const writes = observer.document.setFlag.mock.calls.filter(([, key]) => key === 'visibilityV2');
    expect(writes).toHaveLength(1);
    expect(Object.keys(writes[0][2]).sort()).toEqual(['t1', 't2', 't3']);
    expect(writes[0][2].t2).toMatchObject({ detectionState: 'hidden' });
  });

  test('skips the write when no profile changes', async () => {
    const observer = global.createMockToken({ id: 'observer' });
    const target = global.createMockToken({ id: 'target' });

    await setPerceptionProfilesBetween(
      observer,
      [{ target, profile: { detectionState: 'observed', hasConcealment: false, coverState: 'none' } }],
      { skipEphemeralUpdate: true },
    );

    expect(observer.document.setFlag).not.toHaveBeenCalledWith(
      'pf2e-visioner',
      'visibilityV2',
      expect.anything(),
    );
  });
});
