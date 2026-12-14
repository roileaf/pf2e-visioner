import { MODULE_ID } from '../../constants.js';
import { planLightSimplification } from './light-simplifier.js';

export const LIGHT_SIMPLIFY_BACKUP_FLAG = 'lightSimplifyBackup';

function sceneLightDocs(scene) {
  return Array.from(scene?.lights ?? []);
}

function scenePxPerUnit(scene) {
  const size = Number(scene?.grid?.size) || 100;
  const distance = Number(scene?.grid?.distance) || 5;
  return size / distance;
}

function lightCollisionBackend() {
  return globalThis.CONFIG?.Canvas?.polygonBackends?.light ?? null;
}

export function sceneLightReach(backend = lightCollisionBackend()) {
  if (!backend?.testCollision) return null;
  return (from, to) => !backend.testCollision(from, to, { type: 'light', mode: 'any' });
}

export function planSceneLightSimplification(scene, tolerance, canReach = sceneLightReach()) {
  return planLightSimplification(sceneLightDocs(scene), {
    tolerance,
    pxPerUnit: scenePxPerUnit(scene),
    canReach,
  });
}

export function getLightSimplifyBackup(scene) {
  return scene?.getFlag?.(MODULE_ID, LIGHT_SIMPLIFY_BACKUP_FLAG) ?? null;
}

function deletedSources(scene, deleteIds) {
  const ids = new Set(deleteIds);
  return sceneLightDocs(scene)
    .filter((doc) => ids.has(doc.id))
    .map((doc) => doc.toObject());
}

function mergedBackup(previous, deleted, createdIds, tolerance) {
  const priorCreated = new Set(previous?.createdIds ?? []);
  const removedIds = new Set(deleted.map((source) => source._id));
  return {
    tolerance,
    createdIds: [...priorCreated].filter((id) => !removedIds.has(id)).concat(createdIds),
    deleted: (previous?.deleted ?? []).concat(deleted.filter((source) => !priorCreated.has(source._id))),
    at: Date.now(),
  };
}

export async function applyLightSimplification(scene, tolerance, canReach = sceneLightReach()) {
  const plan = planSceneLightSimplification(scene, tolerance, canReach);
  if (!plan.deleteIds.length) return { plan, applied: false };
  const deleted = deletedSources(scene, plan.deleteIds);
  const created = await scene.createEmbeddedDocuments('AmbientLight', plan.creates);
  await scene.deleteEmbeddedDocuments('AmbientLight', plan.deleteIds);
  const backup = mergedBackup(getLightSimplifyBackup(scene), deleted, created.map((doc) => doc.id), tolerance);
  await scene.setFlag(MODULE_ID, LIGHT_SIMPLIFY_BACKUP_FLAG, backup);
  return { plan, applied: true };
}

export async function undoLightSimplification(scene) {
  const backup = getLightSimplifyBackup(scene);
  if (!backup) return false;
  const existing = new Set(sceneLightDocs(scene).map((doc) => doc.id));
  const createdIds = (backup.createdIds ?? []).filter((id) => existing.has(id));
  if (createdIds.length) await scene.deleteEmbeddedDocuments('AmbientLight', createdIds);
  const restore = (backup.deleted ?? []).filter((source) => !existing.has(source._id));
  if (restore.length) await scene.createEmbeddedDocuments('AmbientLight', restore, { keepId: true });
  await scene.unsetFlag(MODULE_ID, LIGHT_SIMPLIFY_BACKUP_FLAG);
  return true;
}
