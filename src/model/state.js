// Plain-JSON views of the model: `getState()` output and the diff parent snapshot.

import { atomList, bondList, createModel } from './model.js';

/**
 * @typedef {import('./model.js').Model} Model
 * @typedef {{ atoms: import('./model.js').Atom[], bonds: import('./model.js').Bond[] }} State
 */

/** Atoms and bonds with stable IDs and coordinates, in ID order. A copy: safe to hand to a host. */
export function toState(/** @type {Model} */ model) {
  return {
    atoms: atomList(model).map((a) => ({ ...a })),
    bonds: bondList(model).map((b) => ({ ...b })),
  };
}

/** A model built from a state, for RDKit to read (diffs against the parent). Counters are not restored. @param {State} state */
export function modelFromState(state) {
  const model = createModel();
  for (const a of state.atoms) model.atoms.set(a.id, { ...a });
  for (const b of state.bonds) model.bonds.set(b.id, { ...b });
  return model;
}
