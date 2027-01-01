const scenario = (name, options = {}) => ({
  name, area: 'visibility-regressions', disposableWorld: true, senses: [], settings: [],
  camera: { x: 800, y: 550, scale: 1 }, ...options, steps: [{ workflow: name }],
});

export const issueRegressionCases = [
  scenario('regression-rapid-moves-keep-avs-running'),
  scenario('regression-take-cover-in-darkness'),
  scenario('regression-seek-in-darkness', { darkness: true }),
  scenario('regression-stealth-initiative-in-darkness', {
    darkness: true, settings: ['enableStealthInitiativeVisibility'],
  }),
  scenario('regression-raised-target-past-wall-end'),
  scenario('regression-pairs-past-100-feet', { secondObserver: true }),
  scenario('regression-walking-torch-lights-others', { darkness: true, secondObserver: true }),
  scenario('regression-diversion-ends-with-turn', { darkness: true }),
  scenario('regression-drop-hide-in-the-open', { settings: ['avsDropHideWithoutCover'] }),
];

async function moveTwice(c, { first, second, delay }) {
  await c.gm.evaluate(async ({ f, first, second, delay }) => {
    const observer = canvas.scene.tokens.get(f.observer);
    const moves = [observer.update(first)];
    await new Promise(resolve => setTimeout(resolve, delay));
    moves.push(observer.update(second));
    await Promise.all(moves);
  }, { f: c.fixture, first, second, delay });
}

async function waitForIdleAvs(c, label) {
  await c.gm.waitForTimeout(3000);
  const idle = await c.gm.waitForFunction(async () => {
    const { autoVisibilitySystem } = await import('/modules/pf2e-visioner/scripts/visibility/auto-visibility/index.js');
    const state = autoVisibilitySystem.getDiagnostics();
    return !state.processingBatch && !state.pendingTokens.length;
  }, null, { timeout: 10000 }).then(() => true, () => false);
  c.assert(idle, `${label}: no tokens stay pending`);
}

async function rapidMoves(c) {
  await c.check({ state: 'observed' }, true, 'daylight-baseline');
  for (const spec of [
    { label: 'same-direction', first: { x: 600 }, second: { x: 1000 }, delay: 150 },
    { label: 'turn-back', first: { x: 800 }, second: { x: 400 }, delay: 150 },
    { label: 'turn-back-late', first: { x: 800 }, second: { x: 400 }, delay: 300 },
  ]) {
    await c.mutate('observer-move', { x: spec.label === 'same-direction' ? 200 : 600, y: 800 });
    await moveTwice(c, spec);
    await waitForIdleAvs(c, spec.label);
    await c.mutate('lighting', true);
    await c.check({ state: 'hidden' }, false, `${spec.label}-darkness-hides-target`);
    await c.mutate('lighting', false);
    await c.check({ state: 'observed' }, true, `${spec.label}-daylight-reveals-target`);
  }
}

async function takeCoverInDarkness(c) {
  await c.gm.evaluate(async f => {
    const { setCoverBetween } = await import('/modules/pf2e-visioner/scripts/stores/cover-map.js');
    await setCoverBetween(canvas.tokens.get(f.observer), canvas.tokens.get(f.target), 'standard', { takeCover: true });
  }, c.fixture);
  await c.check({ state: 'observed', cover: 'standard' }, true, 'cover-in-daylight');
  const coverOnly = await c.gm.evaluate(f => canvas.scene.tokens.get(f.target)
    .getFlag('pf2e-visioner', `avs-override-from-${f.observer}`)?.coverOnly, c.fixture);
  c.equal(coverOnly, true, 'Take Cover created cover-only tracking');
  await c.mutate('lighting', true);
  await c.check({ state: 'hidden', cover: 'standard' }, false, 'cover-in-darkness');
  await c.mutate('lighting', false);
  await c.check({ state: 'observed', cover: 'standard' }, true, 'cover-after-darkness');
}

async function seekResult(c) {
  return c.gm.evaluate(async f => {
    const { SeekActionHandler } = await import('/modules/pf2e-visioner/scripts/chat/services/actions/SeekAction.js');
    const observer = canvas.tokens.get(f.observer);
    const roll = await new foundry.dice.Roll('200').evaluate();
    const outcome = await new SeekActionHandler().analyzeOutcome(
      { actionType: 'seek', actor: observer, actorToken: observer, roll }, canvas.tokens.get(f.target),
    );
    return { outcome: outcome.outcome, newVisibility: outcome.newVisibility };
  }, c.fixture);
}

async function seekInDarkness(c) {
  await c.check({ state: 'hidden' }, false, 'darkness-baseline');
  const blocked = await seekResult(c);
  c.assert(/success/.test(blocked.outcome), 'Seek without darkvision succeeds');
  c.equal(blocked.newVisibility, 'hidden', 'Seek without darkvision stays hidden');
  await c.mutate('state', 'hidden');
  await c.mutate('senses', [{ type: 'darkvision', acuity: 'precise', range: null }]);
  c.equal((await seekResult(c)).newVisibility, 'observed', 'Seek with darkvision reaches observed');
  await c.mutate('senses', [{ type: 'echolocation', acuity: 'precise', range: 10 }]);
  c.equal((await seekResult(c)).newVisibility, 'hidden', 'A precise sense out of range stays hidden');
}

async function stealthInDarkness(c) {
  await c.setting('enableStealthInitiativeVisibility', true);
  await c.check({ state: 'hidden' }, false, 'darkness-baseline');
  const perceptionDC = await c.gm.evaluate(f => {
    const dc = canvas.tokens.get(f.observer).actor.system.perception.dc;
    return typeof dc === 'number' ? dc : dc?.value;
  }, c.fixture);
  await c.mutate('combat', { start: false });
  await c.mutate('initiative');
  await c.mutate('initiative-values', { target: perceptionDC + 5, observer: 10 });
  await c.check({ state: 'unnoticed' }, false, 'darkness-initiative-unnoticed');
  await c.mutate('combat-delete');
  await c.check({ state: 'hidden' }, false, 'darkness-restored-after-combat');
}

async function createWall(c, coordinates) {
  await c.gm.evaluate(async ({ coordinates, runId }) => {
    if (canvas.scene.getFlag('pf2e-visioner', 'liveTestRun') !== runId) throw Error('Owned QA scene required');
    await canvas.scene.createEmbeddedDocuments('Wall', [{ c: coordinates, sight: 20, move: 0, sound: 20,
      flags: { 'pf2e-visioner': { liveTestRun: runId } } }]);
  }, { coordinates, runId: c.runId });
}

async function deselectAll(c) {
  await c.gm.evaluate(() => canvas.tokens.releaseAll());
}

async function raisedTarget(c) {
  await c.mutate('observer-token', { x: 500, y: 500 });
  await c.mutate('target-token', { x: 1500, y: 1100 });
  await createWall(c, [900, 100, 900, 770]);
  for (const elevation of [0, 15, 0]) {
    await deselectAll(c);
    await c.mutate('elevation', elevation);
    await waitForIdleAvs(c, `${elevation}-feet`);
    await c.check({ state: 'observed' }, undefined, `observed-at-${elevation}-feet`);
  }
  await c.mutate('observer-token', { x: 500, y: 300 });
  await c.mutate('target-token', { x: 1500, y: 300 });
  await c.mutate('elevation', 15);
  await c.check({ state: 'undetected' }, undefined, 'raised-target-fully-behind-wall');
}

async function placeFarPair(c, distance) {
  await c.gm.evaluate(async ({ f, distance, runId }) => {
    if (canvas.scene.id !== f.scene || canvas.scene.getFlag('pf2e-visioner', 'liveTestRun') !== runId) throw Error('Owned QA scene required');
    const left = 1000, right = left + distance * 20;
    await canvas.scene.updateEmbeddedDocuments('Token', [
      { _id: f.observer, x: left, y: 300 }, { _id: f.target, x: right, y: 300 },
      { _id: f.secondObserver, x: left - 300, y: 300 },
    ], { animate: false });
    const neighbour = canvas.scene.tokens.find(token => token.name === 'QA Neighbour');
    if (neighbour) await neighbour.update({ x: right + 300, y: 300 }, { animate: false });
    else {
      const data = canvas.scene.tokens.get(f.target).toObject();
      delete data._id;
      await canvas.scene.createEmbeddedDocuments('Token', [{ ...data, name: 'QA Neighbour', x: right + 300, y: 300 }]);
    }
  }, { f: c.fixture, distance, runId: c.runId });
}

async function farPairs(c) {
  await c.gm.evaluate(async ({ f, runId }) => {
    const scene = game.scenes.get(f.scene);
    if (scene.getFlag('pf2e-visioner', 'liveTestRun') !== runId) throw Error('Owned QA scene required');
    await scene.update({ width: 4000 });
  }, { f: c.fixture, runId: c.runId });
  for (const page of [c.gm, c.player]) {
    await page.waitForFunction(() => canvas.ready && canvas.dimensions.width >= 4000);
  }
  await createWall(c, [1500, 0, 1500, 900]);
  for (const distance of [95, 110, 135]) {
    await placeFarPair(c, distance);
    await c.check({ state: 'undetected' }, undefined, `${distance}-feet-behind-wall`);
    await c.mutate('target-token', { y: 1300 });
    await c.mutate('observer-token', { y: 1300 });
    await waitForIdleAvs(c, `${distance}-feet`);
    await c.check({ state: 'observed' }, undefined, `${distance}-feet-in-the-open`);
  }
}

async function walkTorch(c, position) {
  await c.gm.evaluate(async ({ f, position }) => {
    const document = canvas.scene.tokens.get(f.secondObserver);
    await document.update(position);
    await document.object?.movementAnimationPromise;
  }, { f: c.fixture, position });
}

async function walkingTorch(c) {
  await c.mutate('second-token', { x: 1700, y: 1300 });
  await c.mutate('second-token', { light: { bright: 20, dim: 40 } });
  await c.check({ state: 'hidden' }, undefined, 'torch-far-away');
  for (const round of [1, 2]) {
    await walkTorch(c, { x: 900, y: 700 });
    await c.check({ state: 'observed' }, undefined, `torch-arrived-${round}`);
    await walkTorch(c, { x: 1700, y: 1300 });
    await c.check({ state: 'hidden' }, undefined, `torch-left-${round}`);
  }
}

async function applyOverride(c, method) {
  await c.gm.evaluate(async ({ f, method }) => {
    const { default: manager } = await import('/modules/pf2e-visioner/scripts/chat/services/infra/AvsOverrideManager.js');
    await manager[method](canvas.tokens.get(f.observer), { target: canvas.tokens.get(f.target), state: 'hidden' });
  }, { f: c.fixture, method });
}

async function startCombatOnTargetTurn(c) {
  await c.mutate('combat', { start: false });
  await c.mutate('initiative-values', { target: 30, observer: 10 });
}

async function diversionEndsWithTurn(c) {
  await c.mutate('ambient-light', { bright: 0, dim: 30 });
  await c.check({ state: 'concealed' }, undefined, 'dim-light-baseline');
  await startCombatOnTargetTurn(c);
  await applyOverride(c, 'applyForDiversion');
  await c.check({ state: 'hidden' }, undefined, 'diversion-during-turn');
  await c.mutate('next-turn');
  await c.check({ state: 'concealed' }, undefined, 'diversion-ended-with-turn');
  await c.mutate('next-turn');
  await applyOverride(c, 'applyForDiversion');
  await c.check({ state: 'hidden' }, undefined, 'second-diversion');
  await c.mutate('combat-delete');
  await c.check({ state: 'concealed' }, undefined, 'diversion-ended-with-encounter');
}

async function dropHideInTheOpen(c) {
  await c.setting('avsDropHideWithoutCover', false);
  await applyOverride(c, 'applyForHide');
  await c.mutate('target-token', { x: 900 });
  await c.gm.waitForTimeout(2000);
  await c.check({ state: 'hidden' }, undefined, 'default-keeps-hide');
  await c.setting('avsDropHideWithoutCover', true);
  await c.mutate('target-token', { x: 1000 });
  await c.check({ state: 'observed' }, true, 'hide-dropped-in-the-open');
}

export const issueRegressionWorkflows = {
  'regression-rapid-moves-keep-avs-running': rapidMoves,
  'regression-take-cover-in-darkness': takeCoverInDarkness,
  'regression-seek-in-darkness': seekInDarkness,
  'regression-stealth-initiative-in-darkness': stealthInDarkness,
  'regression-raised-target-past-wall-end': raisedTarget,
  'regression-pairs-past-100-feet': farPairs,
  'regression-walking-torch-lights-others': walkingTorch,
  'regression-diversion-ends-with-turn': diversionEndsWithTurn,
  'regression-drop-hide-in-the-open': dropHideInTheOpen,
};
