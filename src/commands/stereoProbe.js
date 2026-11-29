// Is an atom a stereocentre? Plesiosaur doesn't decide that itself: it asks RDKit
// whether a wedge there changes the molecule RDKit reads. Used by the stereo commands.

import { cloneModel } from '../model/model.js';

/**
 * True if a wedge on `bondId`, narrow end at `atomId`, makes RDKit read a different molecule than
 * the same drawing with no wedges starting at that atom. Two RDKit builds.
 * @param {import('../model/model.js').Model} model
 * @param {string} atomId
 * @param {string} bondId a single bond touching `atomId`
 * @param {{ check: (model: any) => { ok: boolean, smiles?: string } }} bridge
 */
export function isStereocentre(model, atomId, bondId, bridge) {
  const work = cloneModel(model);
  for (const b of work.bonds.values()) {
    if (b.order === 1 && b.a === atomId && b.stereo !== 'none') b.stereo = 'none';
  }
  const bond = /** @type {import('../model/model.js').Bond} */ (work.bonds.get(bondId));
  bond.stereo = 'none';
  const plain = bridge.check(work);
  if (bond.a !== atomId) [bond.a, bond.b] = [bond.b, bond.a];
  bond.stereo = 'wedge';
  const wedged = bridge.check(work);
  return plain.ok && wedged.ok && plain.smiles !== wedged.smiles;
}

/** SMILES RDKit reads for the model, or null if it rejects it. @param {any} model @param {any} bridge */
export function smilesOf(model, bridge) {
  const r = bridge.check(model);
  return r.ok ? r.smiles : null;
}
