import { MODULE_ID } from '../constants.js';
import { getCurrentSceneAvsWriter, isCurrentSceneAvsWriter } from './gm-election.js';
import { isSceneTokenVisionDisabled } from './scene-token-vision.js';

export const AVS_WRITER_HEARTBEAT_CHANNEL = 'AvsWriterHeartbeat';
const DEFAULT_TIMEOUT_MS = 15000;
const MOVE_FIELDS = ['x', 'y', 'elevation'];

export function isTokenMoveChange(changes) {
  if (!changes || typeof changes !== 'object') return false;
  return MOVE_FIELDS.some((field) => field in changes);
}

export function createAvsWriterWatchdog({
  isWatcher,
  isAvsExpected,
  getSceneId,
  getWriterName,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  warn,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  let timerId = null;
  let warned = false;

  function cancel() {
    if (timerId === null) return;
    clearTimer(timerId);
    timerId = null;
  }

  function onDeadline() {
    timerId = null;
    if (warned || !isWatcher()) return;
    warned = true;
    warn(getWriterName());
  }

  return {
    noteMove(sceneId) {
      if (timerId !== null || sceneId !== getSceneId()) return;
      if (!isWatcher() || !isAvsExpected()) return;
      timerId = setTimer(onDeadline, timeoutMs);
    },
    noteHeartbeat(payload) {
      if (payload?.sceneId !== getSceneId()) return;
      cancel();
      warned = false;
    },
    reset() {
      cancel();
      warned = false;
    },
  };
}

function readSetting(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key);
  } catch {
    return fallback;
  }
}

function isAvsExpectedOnCurrentScene() {
  if (!readSetting('autoVisibilityEnabled', false)) return false;
  if (isSceneTokenVisionDisabled()) return false;
  if (!readSetting('avsOnlyInCombat', false)) return true;
  return !!(game.combat?.started && game.combat?.combatants?.size > 0);
}

function isWatcherClient() {
  if (!game.user?.isGM || isCurrentSceneAvsWriter()) return false;
  const writer = getCurrentSceneAvsWriter();
  return !!writer && writer.id !== game.user.id;
}

function warnWriterUnresponsive(writerName) {
  const message = game.i18n.format('PF2E_VISIONER.NOTIFICATIONS.AVS_WRITER_UNRESPONSIVE', {
    name: writerName,
  });
  ui.notifications.warn(message, { permanent: true });
}

export const avsWriterWatchdog = createAvsWriterWatchdog({
  isWatcher: isWatcherClient,
  isAvsExpected: isAvsExpectedOnCurrentScene,
  getSceneId: () => globalThis.canvas?.scene?.id ?? null,
  getWriterName: () => getCurrentSceneAvsWriter()?.name ?? '?',
  warn: warnWriterUnresponsive,
});

export function handleAvsWriterHeartbeat(payload) {
  avsWriterWatchdog.noteHeartbeat(payload);
}

export function registerAvsWriterWatchdogHooks(sendHeartbeat) {
  Hooks.on('pf2eVisionerAvsBatchComplete', () => {
    if (!isCurrentSceneAvsWriter()) return;
    sendHeartbeat({ sceneId: globalThis.canvas?.scene?.id ?? null });
  });
  Hooks.on('updateToken', (tokenDoc, changes) => {
    if (isTokenMoveChange(changes)) avsWriterWatchdog.noteMove(tokenDoc?.parent?.id);
  });
  Hooks.on('canvasReady', () => avsWriterWatchdog.reset());
}
