// Diff of the current model against the parent snapshot, by stable ID.
// Coordinates and bond stereo flags are not compared: moving, rotating or flipping a drawing isn't a
// chemical change, and a flip swaps wedges without changing the molecule.

import { toState } from './state.js';

const ATOM_FIELDS = /** @type {const} */ (['element', 'charge', 'isotope', 'radicals']);
const BOND_FIELDS = /** @type {const} */ (['order']);

/**
 * @typedef {{ added: { atoms: string[], bonds: string[] }, removed: { atoms: string[], bonds: string[] },
 *   changed: Array<Record<string, unknown>> }} Diff
 */

/**
 * @param {import('./state.js').State} parent
 * @param {import('./model.js').Model} model
 * @returns {Diff}
 */
export function diff(parent, model) {
  const now = toState(model);
  const out = { added: { atoms: [], bonds: [] }, removed: { atoms: [], bonds: [] }, changed: [] };
  compare(parent.atoms, now.atoms, 'atom', ATOM_FIELDS, out.added.atoms, out.removed.atoms, out.changed);
  compare(parent.bonds, now.bonds, 'bond', BOND_FIELDS, out.added.bonds, out.removed.bonds, out.changed);
  return out;
}

/**
 * @param {Array<Record<string, any>>} before
 * @param {Array<Record<string, any>>} after
 * @param {string} kind
 * @param {readonly string[]} fields
 * @param {string[]} added
 * @param {string[]} removed
 * @param {Array<Record<string, unknown>>} changed
 */
function compare(before, after, kind, fields, added, removed, changed) {
  const old = new Map(before.map((x) => [x.id, x]));
  const ids = new Set(after.map((x) => x.id));
  for (const x of before) if (!ids.has(x.id)) removed.push(x.id);
  for (const x of after) {
    const prev = old.get(x.id);
    if (!prev) {
      added.push(x.id);
      continue;
    }
    /** @type {Record<string, unknown>} */
    const entry = { [kind]: x.id };
    for (const f of fields) if (prev[f] !== x[f]) entry[f] = [prev[f], x[f]];
    if (Object.keys(entry).length > 1) changed.push(entry);
  }
}
