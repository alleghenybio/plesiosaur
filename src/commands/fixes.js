// Fix search for refused commands. Each fix is the original command plus a small correction,
// as one batch that RDKit has already accepted. Nothing is applied: the user (or agent) picks one.

import { bondsOf, otherEnd, cloneModel } from '../model/model.js';
import { unsaturatedRingBonds } from '../model/cycles.js';
import { assignKekule } from './kekule.js';
import { computeChange, isEmpty } from './change.js';

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {{ label: string, command: { op: 'batch', commands: object[] } }} Fix
 */

const MAX_FIXES = 3;
const HETERO_ANIONS = new Set(['O', 'N', 'S']);
const SUPERSCRIPT = { '+': '⁺', '-': '⁻' };

/**
 * @param {object} cmd the refused command
 * @param {Model} base the model before the command
 * @param {Model} work the model after the command (refused by RDKit)
 * @param {import('../rdkit/bridge.js').InvalidError} error
 * @param {{ bridge: any, attempt: (cmd: object) => { ok: boolean, model?: Model, check?: any } }} ctx
 * @returns {Fix[]}
 */
export function findFixes(cmd, base, work, error, ctx) {
  const atomId = error.atom;
  if (!atomId || !work.atoms.has(atomId)) return [];
  const atom = /** @type {import('../model/model.js').Atom} */ (work.atoms.get(atomId));
  /** @type {Array<{ label: string, corrections: object[], charged: string[], preferred?: boolean }>} */
  const candidates = [];

  // 1. Charge ±1 on the named atom.
  for (const delta of [1, -1]) {
    const charge = atom.charge + delta;
    candidates.push({ label: `Make it ${chargeLabel(atom.element, charge)}`, corrections: [{ op: 'setCharge', atom: atomId, charge }], charged: [atomId] });
  }

  // 2. Opposite charges on the atom and a newly bonded neighbour (pyridine + O → N-oxide).
  //    A negative O, N or S is the usual chemistry (N-oxides, nitrones), so it is offered first;
  //    a negative carbon (an ylide) keeps its place behind the simpler fixes.
  for (const bond of bondsOf(work, atomId)) {
    const otherId = otherEnd(bond, atomId);
    if (base.bonds.has(bond.id) && base.atoms.has(otherId)) continue;
    const other = /** @type {import('../model/model.js').Atom} */ (work.atoms.get(otherId));
    for (const delta of [1, -1]) {
      const negative = delta > 0 ? other : atom;
      candidates.push({
        preferred: HETERO_ANIONS.has(negative.element),
        label: `Make it ${chargeLabel(atom.element, atom.charge + delta)} and ${chargeLabel(other.element, other.charge - delta)}`,
        corrections: [
          { op: 'setCharge', atom: atomId, charge: atom.charge + delta },
          { op: 'setCharge', atom: otherId, charge: other.charge - delta },
        ],
        charged: [atomId, otherId],
      });
    }
  }

  // 3. Lower one bond at the atom.
  for (const bond of bondsOf(work, atomId)) {
    if (bond.order === 1) continue;
    const order = bond.order - 1;
    candidates.push({ label: `Make a bond ${order === 1 ? 'single' : 'double'}`, corrections: [{ op: 'setBondOrder', bond: bond.id, order }], charged: [] });
  }

  // 4. Let RDKit rebalance the ring's double bonds.
  const ring = unsaturatedRingBonds(work, atomId);
  if (ring.size) {
    const trial = cloneModel(work);
    if (assignKekule(trial, ring, ctx.bridge, new Set(work.bonds.keys()))) {
      const corrections = [];
      for (const [id, b] of trial.bonds) {
        if (b.order !== work.bonds.get(id)?.order) corrections.push({ op: 'setBondOrder', bond: id, order: b.order });
      }
      if (corrections.length) candidates.push({ label: "Rearrange the ring's double bonds", corrections, charged: [] });
    }
  }

  /** @type {Array<Fix & { rank: number }>} */
  const accepted = [];
  const seen = new Set();
  for (const c of candidates) {
    /** @type {Fix['command']} */
    const command = { op: 'batch', commands: [cmd, ...c.corrections] };
    const result = ctx.attempt(command);
    if (!result.ok || !result.check?.ok) continue;
    if (result.model && isEmpty(computeChange(base, result.model))) continue; // it would only undo the edit
    if (seen.has(result.check.smiles)) continue;
    seen.add(result.check.smiles);
    // Odd fixes last: a charge that only works by also carrying H (e.g. [NH+] where N⁺ was meant).
    const hs = result.check.hs;
    const odd = c.charged.some((id) => (hs?.get(id) ?? 0) > 0 && result.model?.atoms.get(id)?.charge);
    accepted.push({ label: c.label, command, rank: (c.preferred ? 0 : c.corrections.length) + (odd ? 10 : 0) });
  }
  return accepted
    .sort((p, q) => p.rank - q.rank)
    .slice(0, MAX_FIXES)
    .map(({ label, command }) => ({ label, command }));
}

/** `N`, 1 → `N⁺`; `O`, −1 → `O⁻`; `N`, 2 → `N²⁺`. @param {string} element @param {number} charge */
function chargeLabel(element, charge) {
  if (charge === 0) return `neutral ${element}`;
  const size = Math.abs(charge) === 1 ? '' : String(Math.abs(charge)).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]);
  return element + size + SUPERSCRIPT[charge > 0 ? '+' : '-'];
}
