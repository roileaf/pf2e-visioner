function getOperator() {
  return globalThis.foundry?.data?.operators?.ForcedDeletion ?? null;
}

export function isForcedDeletion(value) {
  const ForcedDeletion = getOperator();
  return !!ForcedDeletion && (
    value === ForcedDeletion ||
    (typeof ForcedDeletion === 'function' && value instanceof ForcedDeletion)
  );
}

/**
 * Update data that deletes `key`, optionally below a dotted `parent` path.
 * Foundry v14 takes a ForcedDeletion operator; v13 only knows the `-=key` form.
 */
export function deletionUpdate(key, parent = '') {
  const prefix = parent ? `${parent}.` : '';
  const ForcedDeletion = getOperator();
  if (!ForcedDeletion) return { [`${prefix}-=${key}`]: null };
  return {
    [`${prefix}${key}`]: typeof ForcedDeletion === 'function' ? new ForcedDeletion() : ForcedDeletion,
  };
}
