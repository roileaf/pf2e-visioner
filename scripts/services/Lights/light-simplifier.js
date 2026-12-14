const FULL_CIRCLE = 360;

function lightSource(doc) {
  return typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function hasContent(value) {
  if (value == null) return false;
  if (typeof value !== 'object') return true;
  return Object.values(value).some(hasContent);
}

const VISIONER_SCOPE = 'pf2e-visioner';

function isVisionerDarkness(flags) {
  const own = flags?.[VISIONER_SCOPE];
  const heightened = own?.heightenedDarkness === true || own?.heightenedDarkness === 'true';
  return heightened || Number(own?.darknessRank) > 0;
}

function pruneEmpty(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const entries = Object.entries(value).filter(([, entry]) => hasContent(entry));
  return Object.fromEntries(entries.map(([key, entry]) => [key, pruneEmpty(entry)]));
}

function comparableFlags(flags) {
  const { [VISIONER_SCOPE]: own, ...rest } = flags ?? {};
  const { darknessRank, heightenedDarkness, ...otherOwn } = own ?? {};
  return pruneEmpty({ ...rest, [VISIONER_SCOPE]: otherOwn });
}

function brightRatio(config) {
  const dim = Number(config?.dim) || 0;
  if (dim <= 0) return 0;
  return Math.round(((Number(config?.bright) || 0) / dim) * 100) / 100;
}

export function lightSignature(doc) {
  const { _id, x, y, rotation, locked, flags, name, config = {}, ...rest } = lightSource(doc);
  const { bright, dim, ...style } = config;
  return stableStringify({ ...rest, config: style, ratio: brightRatio(config), flags: comparableFlags(flags) });
}

export function isSimplifiableLight(doc) {
  if (!doc) return false;
  const config = doc.config ?? {};
  if (config.negative) return false;
  if (Number(config.angle ?? FULL_CIRCLE) < FULL_CIRCLE) return false;
  if (!(Number(config.dim) > 0) && !(Number(config.bright) > 0)) return false;
  if (doc.vision || doc.hidden) return false;
  return !isVisionerDarkness(lightSource(doc).flags);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function centroid(docs) {
  const sum = docs.reduce((acc, doc) => ({ x: acc.x + doc.x, y: acc.y + doc.y }), { x: 0, y: 0 });
  return { x: Math.round(sum.x / docs.length), y: Math.round(sum.y / docs.length) };
}

function reachable(from, doc, canReach) {
  if (!doc.walls || !canReach) return true;
  return canReach(from, { x: doc.x, y: doc.y });
}

function collectCandidates(seed, pool, tolerancePx, canReach) {
  return pool.filter(
    (doc) => doc === seed || (distance(seed, doc) <= tolerancePx && reachable(seed, doc, canReach)),
  );
}

function settleCluster(members, canReach) {
  let current = members;
  while (current.length > 1) {
    const center = centroid(current);
    const kept = current.filter((doc) => reachable(center, doc, canReach));
    if (kept.length === current.length) return current;
    current = kept.length ? kept : current.slice(0, 1);
  }
  return current;
}

function sortedByPosition(docs) {
  return docs.slice().sort((a, b) => a.x - b.x || a.y - b.y);
}

function clusterGroup(docs, tolerancePx, canReach) {
  let pool = sortedByPosition(docs);
  const clusters = [];
  while (pool.length) {
    const seed = pool[0];
    const candidates = collectCandidates(seed, pool, tolerancePx, canReach);
    const members = settleCluster(candidates, canReach);
    const memberSet = new Set(members.includes(seed) ? members : [seed]);
    clusters.push([...memberSet]);
    pool = pool.filter((doc) => !memberSet.has(doc));
  }
  return clusters;
}

function groupBySignature(docs) {
  const groups = new Map();
  for (const doc of docs) {
    const signature = lightSignature(doc);
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(doc);
  }
  return [...groups.values()];
}

export function clusterLights(lightDocs, { tolerancePx = 0, canReach = null } = {}) {
  const docs = (lightDocs ?? []).filter(isSimplifiableLight);
  return groupBySignature(docs).flatMap((group) => clusterGroup(group, tolerancePx, canReach));
}

function roundRadius(value) {
  return Math.round(value * 100) / 100;
}

function coveringDim(members, center, pxPerUnit) {
  const radii = members.map((doc) => distance(center, doc) / pxPerUnit + Number(doc.config?.dim || doc.config?.bright));
  return roundRadius(Math.max(...radii));
}

export function mergeCluster(members, pxPerUnit = 1) {
  const center = centroid(members);
  const { _id, ...template } = lightSource(members[0]);
  const dim = coveringDim(members, center, pxPerUnit);
  const ratio = Number(template.config?.dim) > 0 ? brightRatio(template.config) : 1;
  const config = { ...template.config, dim, bright: roundRadius(dim * ratio) };
  return { ...template, x: center.x, y: center.y, config };
}

function toleranceToPx(tolerance, pxPerUnit) {
  return Math.max(0, Number(tolerance) || 0) * pxPerUnit;
}

export function planLightSimplification(lightDocs, { tolerance = 10, pxPerUnit = 1, canReach = null } = {}) {
  const clusters = clusterLights(lightDocs, { tolerancePx: toleranceToPx(tolerance, pxPerUnit), canReach });
  const deleteIds = [];
  const creates = [];
  for (const members of clusters) {
    if (members.length < 2) continue;
    for (const doc of members) deleteIds.push(doc.id ?? doc._id);
    creates.push(mergeCluster(members, pxPerUnit));
  }
  const total = (lightDocs ?? []).length;
  return {
    tolerance,
    before: total,
    after: total - deleteIds.length + creates.length,
    deleteIds,
    creates,
    merged: creates.length,
  };
}
