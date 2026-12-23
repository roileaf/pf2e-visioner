import '../../setup.js';
import { openVisionerTakeCoverPreview } from '../../../scripts/integrations/pf2e-hud-take-cover.js';
import stealthInitiativeCoverCoordinator from '../../../scripts/cover/auto-cover/StealthInitiativeCoverCoordinator.js';
import { peekRegistry } from '../../../scripts/services/Peek/PeekRegistry.js';
import { _socketService, registerSocket } from '../../../scripts/services/socket.js';

jest.mock('../../../scripts/integrations/pf2e-hud-take-cover.js', () => ({
  openVisionerTakeCoverPreview: jest.fn(async () => {}),
}));

const player = { id: 'player', name: 'Player', isGM: false };
const gm = { id: 'gm', name: 'GM', isGM: true, isSelf: true };

describe('requests name the player who really sent them', () => {
  const originals = {};
  let message;
  let send;
  let blockMode;

  beforeEach(() => {
    for (const key of ['user', 'users', 'messages', 'socket', 'settings']) originals[key] = global.game[key];
    originals.canvas = global.canvas;
    originals.socket_ = _socketService._socket;
    blockMode = 'both';
    message = { update: jest.fn(async () => {}), render: jest.fn() };
    const token = { id: 'token', actor: {}, center: { x: 0, y: 0 }, document: { id: 'token', disposition: 1 } };
    let listener;
    Object.assign(global.game, {
      user: gm,
      users: { get: (id) => ({ player, gm })[id], activeGM: gm },
      messages: { get: () => message },
      socket: { on: (_channel, fn) => { listener = fn; }, emit: jest.fn() },
      settings: { get: (_module, key) => (key === 'playerPeekBlockMode' ? blockMode : undefined) },
    });
    global.canvas = {
      ...global.canvas,
      scene: { id: 'scene' },
      tokens: { get: (id) => (id === 'token' ? token : null), placeables: [token] },
      walls: { placeables: [] },
    };
    registerSocket();
    // The player claims to be the GM; the server says who they are.
    send = async (handlerName, payload) => {
      await listener({ handlerName, args: [{ sceneId: 'scene', userId: 'gm', userName: 'GM', ...payload }], recipient: 0, id: 'r', type: 1 }, 'player');
    };
  });

  afterEach(() => {
    const { canvas, socket_, ...game } = originals;
    Object.assign(global.game, game);
    global.canvas = canvas;
    _socketService._socket = socket_;
    peekRegistry.clearAll();
    jest.restoreAllMocks();
  });

  const peek = { tokenId: 'token', origin: { x: 0, y: 0 }, direction: 0, fov: 90, ignoredWallIds: [] };

  test("a player can't pass the peek block by claiming to be the GM", async () => {
    await send('PeekUpdate', peek);
    expect(peekRegistry.has('token')).toBe(false);
  });

  test('an allowed peek is recorded under the real player', async () => {
    blockMode = 'none';
    await send('PeekUpdate', peek);
    expect(peekRegistry.get('token')).toMatchObject({ userId: 'player', userName: 'Player' });
  });

  test('the answer to a door peek request goes to the real player', async () => {
    await send('DoorPeekApprovalRequest', { requestId: 'door', tokenId: 'token', wallId: 'wall' });
    expect(global.game.socket.emit).toHaveBeenCalledWith(
      'module.pf2e-visioner',
      expect.objectContaining({ handlerName: 'DoorPeekApprovalResponse', recipient: ['player'] }),
    );
  });

  test('Point Out records the real player', async () => {
    await send('PointOutRequest', { pointerTokenId: 'token', targetTokenId: 'token', messageId: 'm' });
    expect(message.update).toHaveBeenCalledWith({
      'flags.pf2e-visioner.pointOut': expect.objectContaining({ fromUserId: 'player' }),
    });
  });

  test('Take Cover names the real player', async () => {
    await send('TakeCoverRequest', { actorTokenId: 'token' });
    expect(openVisionerTakeCoverPreview).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ requestedByUserId: 'player' }),
    );
  });

  test('a stealth initiative cover request carries the real player', async () => {
    const handle = jest.spyOn(stealthInitiativeCoverCoordinator, 'handleIncomingGMRequest').mockResolvedValue();
    await send('StealthInitiativeCoverRequest', { requestId: 'cover' });
    expect(handle).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'cover', userId: 'player' }));
  });
});

test('a request that cannot reach a GM is logged, not left as an uncaught error', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const original = _socketService._socket;
  _socketService._socket = { executeAsGM: async () => { throw new Error('no GM is connected'); } };
  _socketService.executeAsGM('PeekUpdate', {});
  await new Promise((resolve) => setTimeout(resolve));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('PeekUpdate'), expect.any(Error));
  _socketService._socket = original;
  warn.mockRestore();
});
