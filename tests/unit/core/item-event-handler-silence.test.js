import '../../setup.js';

import { ItemEventHandler } from '../../../scripts/visibility/auto-visibility/core/ItemEventHandler.js';

describe('ItemEventHandler - Silence', () => {
  let originalHooks;
  let originalPlaceables;
  let handlers;
  let invalidation;

  beforeEach(() => {
    originalHooks = global.Hooks;
    originalPlaceables = global.canvas.tokens.placeables;
    handlers = {};
    global.Hooks = { on: jest.fn((hook, handler) => (handlers[hook] = handler)) };
    global.canvas.tokens.placeables = [{ actor: { id: 'actor1' }, document: { id: 'token1' } }];
    invalidation = { invalidate: jest.fn() };
    new ItemEventHandler(
      { shouldProcessEvents: () => true },
      {},
      { isExcludedToken: () => false },
      {},
      invalidation,
    ).initialize();
  });

  afterEach(() => {
    global.Hooks = originalHooks;
    global.canvas.tokens.placeables = originalPlaceables;
  });

  test.each([
    ['createItem', 'created', 'Spell Effect: Silence'],
    ['deleteItem', 'deleted', 'Spell Effect: Silence'],
    ['createItem', 'created', 'Localized name'],
  ])('%s recalculates visibility (%s, %s)', async (hook, action, name) => {
    await handlers[hook]({
      name,
      type: 'effect',
      slug: 'spell-effect-silence',
      parent: { documentName: 'Actor', id: 'actor1' },
    });

    expect(invalidation.invalidate).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'item-visibility-updated',
        metadata: expect.objectContaining({ action, tokenIds: ['token1'] }),
      }),
    );
  });
});
