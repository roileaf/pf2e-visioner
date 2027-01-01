import '../../setup.js';
import { TimedOverrideManager as Timers } from '../../../scripts/services/TimedOverrideManager.js';

describe('Create a Diversion ends with the turn (#317)', () => {
  let expire;

  beforeEach(() => {
    expire = jest.spyOn(Timers, '_expireOverride').mockResolvedValue();
  });

  afterEach(() => expire.mockRestore());

  function diverter(override = {}) {
    const token = createMockToken({
      id: 'diverter',
      actor: createMockActor({ type: 'npc' }),
      flags: {
        'pf2e-visioner': {
          'avs-override-from-observer': { state: 'hidden', source: 'diversion_action', ...override },
        },
      },
    });
    canvas.tokens.placeables = [token];
    return token;
  }

  function combat(previous, current) {
    const turns = [
      { tokenId: 'diverter', actorId: 'diverter-actor' },
      { tokenId: 'observer', actorId: 'observer-actor' },
    ];
    return {
      id: 'combat', turns, combatants: turns, previous, current, turn: current.turn,
      combatant: turns[current.turn],
    };
  }

  const turnEnd = () =>
    combat({ round: 1, turn: 0, tokenId: 'diverter' }, { round: 1, turn: 1, tokenId: 'observer' });

  test('ends when the turn of the diverting creature ends', async () => {
    diverter();
    await Timers.processRoundExpirations(turnEnd(), { turn: 1 });
    expect(expire).toHaveBeenCalledWith(
      expect.objectContaining({ observerId: 'observer', targetId: 'diverter' }),
    );
  });

  test('stays when another creature ends its turn', async () => {
    diverter();
    const other = combat(
      { round: 1, turn: 1, tokenId: 'observer' }, { round: 2, turn: 0, tokenId: 'diverter' },
    );
    await Timers.processRoundExpirations(other, { round: 2, turn: 0 });
    expect(expire).not.toHaveBeenCalled();
  });

  test('stays when the GM steps back a turn', async () => {
    diverter();
    const back = combat(
      { round: 2, turn: 0, tokenId: 'diverter' }, { round: 1, turn: 1, tokenId: 'observer' },
    );
    await Timers.processRoundExpirations(back, { round: 1, turn: 1 });
    expect(expire).not.toHaveBeenCalled();
  });

  test.each([
    ['a timer chosen by the GM', { timedOverride: { type: 'rounds', roundsRemaining: 3, expiresOnTurn: { actorId: 'x' } } }],
    ['a later Hide', { source: 'hide_action' }],
  ])('leaves %s alone', async (_label, override) => {
    diverter(override);
    await Timers.processRoundExpirations(turnEnd(), { turn: 1 });
    expect(expire).not.toHaveBeenCalled();
  });

  test('ends with the encounter', async () => {
    diverter();
    await Timers.handleCombatEnd(turnEnd());
    expect(expire).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'diverter' }));
  });
});
