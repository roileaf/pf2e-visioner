jest.mock('../../../scripts/services/Detection/current-view-hard-hide.js', () => ({
  ...jest.requireActual('../../../scripts/services/Detection/current-view-hard-hide.js'),
  observerViewStateForCurrentView: jest.fn(),
}));
jest.mock('../../../scripts/services/socket.js', () => ({
  ...jest.requireActual('../../../scripts/services/socket.js'),
  requestGMOpenTakeCover: jest.fn(() => true),
}));

import { Pf2eVisionerApi } from '../../../scripts/api.js';
import { TakeCoverActionHandler } from '../../../scripts/chat/services/actions/TakeCoverAction.js';
import { observerViewStateForCurrentView } from '../../../scripts/services/Detection/current-view-hard-hide.js';
import { requestGMOpenTakeCover } from '../../../scripts/services/socket.js';

describe('API for HUD modules', () => {
  let settings;
  let token;

  beforeEach(() => {
    settings = { autoVisibilityEnabled: true, hideHiddenTokenHealthEstimates: 'players' };
    game.settings.get = jest.fn((_moduleId, key) => settings[key] ?? false);
    game.user.isGM = false;
    game.users = { activeGM: { id: 'gm' } };
    token = global.createMockToken({
      id: 'hero',
      actor: { id: 'actor', itemTypes: { effect: [] } },
    });
    canvas.tokens.get = jest.fn((id) => (id === 'hero' ? token : null));
    requestGMOpenTakeCover.mockClear();
    requestGMOpenTakeCover.mockReturnValue(true);
    ui.notifications.warn.mockClear();
  });

  describe('takeCover', () => {
    it("sends a player's Take Cover to the GM", async () => {
      expect(await Pf2eVisionerApi.takeCover(token)).toBe('handled');
      expect(requestGMOpenTakeCover).toHaveBeenCalledWith('hero', null);
    });

    it('analyzes and applies Take Cover on the GM client', async () => {
      game.user.isGM = true;
      const proto = TakeCoverActionHandler.prototype;
      const spies = [
        jest.spyOn(proto, 'discoverSubjects').mockResolvedValue([{ id: 'foe' }]),
        jest.spyOn(proto, 'analyzeOutcome').mockResolvedValue({ changed: true }),
        jest.spyOn(proto, 'shouldApplyWithoutDialog').mockReturnValue(true),
        jest.spyOn(proto, 'applyOutcomesDirectly').mockResolvedValue(undefined),
      ];
      expect(await Pf2eVisionerApi.takeCover(token)).toBe('handled');
      expect(spies[3]).toHaveBeenCalledWith(expect.objectContaining({ actorToken: token }), [
        { changed: true },
      ]);
      spies.forEach((spy) => spy.mockRestore());
    });

    it('warns and starts nothing when the token already has Take Cover', async () => {
      token.document.flags = {
        'pf2e-visioner': {
          'avs-override-from-observer': {
            source: 'take_cover_action',
            coverOverrideSource: 'take_cover_action',
            coverOnly: true,
            expectedCover: 'standard',
          },
        },
      };
      expect(await Pf2eVisionerApi.takeCover(token)).toBe('active');
      expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
      expect(requestGMOpenTakeCover).not.toHaveBeenCalled();
    });

    it.each([
      ['automation is off', () => (settings.autoVisibilityEnabled = false)],
      ['no GM is connected', () => (game.users.activeGM = null)],
      ['the socket is missing', () => requestGMOpenTakeCover.mockReturnValue(false)],
      ['there is no token', () => (token = null)],
    ])('is unavailable when %s', async (_reason, arrange) => {
      arrange();
      expect(await Pf2eVisionerApi.takeCover(token)).toBe('unavailable');
    });
  });

  describe('hidesHealthEstimate', () => {
    it.each([
      ['off', false, 'hidden', false],
      ['players', false, 'hidden', true],
      ['players', false, 'undetected', true],
      ['players', false, 'concealed', false],
      ['players', false, null, false],
      ['players', true, 'hidden', false],
      ['all', true, 'hidden', true],
    ])('mode %s, GM=%s, state %s: %s', (mode, isGM, state, expected) => {
      settings.hideHiddenTokenHealthEstimates = mode;
      game.user.isGM = isGM;
      observerViewStateForCurrentView.mockReturnValue(state);
      // No HUD module is required: the caller asks.
      game.modules.get = jest.fn(() => undefined);
      expect(Pf2eVisionerApi.hidesHealthEstimate(token)).toBe(expected);
    });

    it('is false without a token', () => {
      expect(Pf2eVisionerApi.hidesHealthEstimate(null)).toBe(false);
    });
  });
});