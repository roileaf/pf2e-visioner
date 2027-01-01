import '../../setup.js';
import { TokenEventHandler } from '../../../scripts/visibility/auto-visibility/core/TokenEventHandler.js';
import { PositionManager } from '../../../scripts/visibility/auto-visibility/core/PositionManager.js';

const FIRST = { x: 700, y: 500 };
const SECOND = { x: 900, y: 500 };

describe('superseded token moves', () => {
  let handler;
  let positionManager;
  let invalidation;
  let tokenDoc;

  beforeEach(() => {
    jest.useFakeTimers();
    const systemState = { shouldProcessEvents: () => true, debug: jest.fn() };
    positionManager = new PositionManager(systemState);
    invalidation = { invalidate: jest.fn(() => true) };
    handler = new TokenEventHandler(
      systemState,
      {},
      {},
      { isExcludedToken: () => false },
      {},
      positionManager,
      {},
      { notifyTokenMovementStart: jest.fn() },
      invalidation,
    );
    tokenDoc = {
      id: 'mover',
      name: 'Mover',
      x: 500,
      y: 500,
      width: 1,
      height: 1,
      elevation: 0,
      hidden: false,
      light: { bright: 0, dim: 0 },
      getFlag: () => null,
      object: { _animation: null, _dragHandle: null, actor: { id: 'actor', items: [] } },
    };
    global.canvas.tokens.get = jest.fn(() => ({ ...tokenDoc.object, document: tokenDoc }));
  });

  afterEach(() => jest.useRealTimers());

  function startAnimation() {
    let finish;
    const animation = { state: 'running', promise: new Promise((resolve) => { finish = resolve; }) };
    return { animation, finish: () => { animation.state = 'completed'; finish(); } };
  }

  function commitMove(destination, animation) {
    tokenDoc.object._animation = animation;
    Object.assign(tokenDoc, destination);
    handler.handleTokenUpdate(tokenDoc, destination, {}, 'gm');
    return handler.handleMoveToken(tokenDoc, { destination }, {}, 'gm');
  }

  test('an older move settling last keeps the newer destination', async () => {
    const first = startAnimation();
    const second = startAnimation();
    tokenDoc.object._animation = first.animation;
    const firstMove = handler.handleMoveToken(tokenDoc, { destination: FIRST }, {}, 'gm');
    const secondMove = commitMove(SECOND, second.animation);

    second.finish();
    await jest.advanceTimersByTimeAsync(100);
    first.finish();
    await jest.advanceTimersByTimeAsync(100);
    await Promise.all([firstMove, secondMove]);

    expect(positionManager.getUpdatedTokenDoc('mover')).toMatchObject(SECOND);
    const completed = invalidation.invalidate.mock.calls
      .map(([change]) => change)
      .filter((change) => change.reason === 'token-movement-completed');
    expect(completed.map((change) => change.changeData)).toEqual([SECOND]);
  });

  test('an expired drag fallback keeps the destination of a newer move', async () => {
    handler.handleTokenUpdate(tokenDoc, FIRST, { method: 'dragging' }, 'gm');
    const second = startAnimation();
    const secondMove = commitMove(SECOND, second.animation);
    second.finish();
    await jest.advanceTimersByTimeAsync(3000);
    await secondMove;

    expect(positionManager.getUpdatedTokenDoc('mover')).toMatchObject(SECOND);
  });
});
