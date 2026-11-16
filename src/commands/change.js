// What a committed command changed, as before/after records per atom and bond.
// Undo writes the "before" records back, redo the "after" ones, so IDs come back exactly.
// The ID counters are never rewound: an ID is never reused in a session.

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {{ atoms: Map<string, [object | null, object | null]>, bonds: Map<string, [object | null, object | null]> }} Change
 */

/** @param {Model} before @param {Model} after @returns {Change} */
export function computeChange(before, after) {
  return { atoms: changedRecords(before.atoms, after.atoms), bonds: changedRecords(before.bonds, after.bonds) };
}

/** @param {Change} change */
export function isEmpty(change) {
  return change.atoms.size === 0 && change.bonds.size === 0;
}

/**
 * Write one side of a change into the model.
 * @param {Model} model
 * @param {Change} change
 * @param {0 | 1} side 0 = before (undo), 1 = after (redo)
 */
export function applySide(model, change, side) {
  for (const [id, pair] of change.atoms) write(model.atoms, id, pair[side]);
  for (const [id, pair] of change.bonds) write(model.bonds, id, pair[side]);
}

/** @param {Map<string, any>} map @param {string} id @param {object | null} record */
function write(map, id, record) {
  if (record) map.set(id, { ...record });
  else map.delete(id);
}

/**
 * @param {Map<string, Record<string, unknown>>} before
 * @param {Map<string, Record<string, unknown>>} after
 */
function changedRecords(before, after) {
  /** @type {Map<string, [object | null, object | null]>} */
  const out = new Map();
  for (const [id, old] of before) {
    const now = after.get(id);
    if (!now) out.set(id, [{ ...old }, null]);
    else if (!same(old, now)) out.set(id, [{ ...old }, { ...now }]);
  }
  for (const [id, now] of after) if (!before.has(id)) out.set(id, [null, { ...now }]);
  return out;
}

/** @param {Record<string, unknown>} p @param {Record<string, unknown>} q */
function same(p, q) {
  const keys = Object.keys(p);
  if (keys.length !== Object.keys(q).length) return false;
  return keys.every((k) => p[k] === q[k]);
}
