// Graph helpers for rings: plain graph search on the model, no chemistry.

import { bondsOf, otherEnd } from './model.js';

/**
 * Bonds of the smallest cycle through `bondId`, or null if the bond isn't in a ring.
 * @param {import('./model.js').Model} model
 * @param {string} bondId
 * @returns {string[] | null}
 */
export function smallestCycle(model, bondId) {
  const bond = model.bonds.get(bondId);
  if (!bond) return null;
  // Breadth-first search from one end to the other without using the bond itself.
  /** @type {Map<string, string | null>} atom → bond used to reach it */
  const via = new Map([[bond.a, null]]);
  const queue = [bond.a];
  while (queue.length) {
    const atom = /** @type {string} */ (queue.shift());
    if (atom === bond.b) break;
    for (const b of bondsOf(model, atom)) {
      if (b.id === bondId) continue;
      const next = otherEnd(b, atom);
      if (via.has(next)) continue;
      via.set(next, b.id);
      queue.push(next);
    }
  }
  if (!via.has(bond.b)) return null;
  const cycle = [bondId];
  let atom = bond.b;
  while (atom !== bond.a) {
    const used = /** @type {string} */ (via.get(atom));
    cycle.push(used);
    atom = otherEnd(/** @type {import('./model.js').Bond} */ (model.bonds.get(used)), atom);
  }
  return cycle;
}

/**
 * Bonds of the unsaturated rings around `atomId`: every smallest ring that touches the atom's ring
 * system and contains a double bond. Used to ask RDKit to rebalance double bonds.
 * @param {import('./model.js').Model} model
 * @param {string} atomId
 * @returns {Set<string>}
 */
export function unsaturatedRingBonds(model, atomId) {
  const out = new Set();
  const seenAtoms = new Set([atomId]);
  const queue = [atomId];
  while (queue.length) {
    const atom = /** @type {string} */ (queue.shift());
    for (const b of bondsOf(model, atom)) {
      if (out.has(b.id)) continue;
      const cycle = smallestCycle(model, b.id);
      if (!cycle) continue;
      if (!cycle.some((id) => model.bonds.get(id)?.order === 2)) continue;
      for (const id of cycle) {
        if (out.has(id)) continue;
        out.add(id);
        const c = /** @type {import('./model.js').Bond} */ (model.bonds.get(id));
        for (const end of [c.a, c.b]) {
          if (!seenAtoms.has(end)) {
            seenAtoms.add(end);
            queue.push(end);
          }
        }
      }
    }
  }
  return out;
}
