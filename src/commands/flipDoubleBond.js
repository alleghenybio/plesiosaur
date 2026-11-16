// flipDoubleBond { bond }: E ↔ Z. The smaller side of the double bond is mirrored across the bond's
// line, so the drawing shows the other isomer (IUPAC 2006 ST-4.1: E/Z is read from the drawing).
// A mirror would also invert stereocentres on that side, so their wedges swap (as in flipAtoms).
// Refused in a ring, where E/Z is unknown (set it first), or where there is no E/Z to flip.

import { bondsOf, cloneModel, otherEnd } from '../model/model.js';
import { smallestCycle } from '../model/cycles.js';
import { bondArg } from './args.js';
import { CommandError } from './errors.js';
import { smilesOf } from './stereoProbe.js';

const SWAP = /** @type {const} */ ({ wedge: 'hash', hash: 'wedge' });

/** @param {import('../model/model.js').Model} model @param {any} cmd @param {{ bridge: any }} ctx */
export function apply(model, cmd, ctx) {
  const bond = bondArg(model, cmd.bond);
  if (bond.order !== 2) throw new CommandError('bad-args', `${bond.id} is not a double bond`);
  if (bond.stereo === 'either') throw new CommandError('not-stereo', 'E/Z of this double bond is unknown.');
  if (smallestCycle(model, bond.id)) throw new CommandError('not-stereo', 'This double bond is in a ring.');
  const sideA = side(model, bond.a, bond.id);
  const sideB = side(model, bond.b, bond.id);
  const moving = sideB.size <= sideA.size ? sideB : sideA;
  const before = smilesOf(cloneModel(model), ctx.bridge);
  const p = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(bond.a));
  const q = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(bond.b));
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len2 = dx * dx + dy * dy || 1;
  for (const id of moving) {
    const a = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(id));
    const t = ((a.x - p.x) * dx + (a.y - p.y) * dy) / len2;
    const fx = p.x + t * dx;
    const fy = p.y + t * dy;
    a.x = 2 * fx - a.x;
    a.y = 2 * fy - a.y;
  }
  for (const b of model.bonds.values()) {
    if ((b.stereo === 'wedge' || b.stereo === 'hash') && moving.has(b.a)) b.stereo = SWAP[b.stereo];
  }
  if (before !== null && before === smilesOf(model, ctx.bridge)) throw new CommandError('not-stereo', 'This double bond has no E/Z.');
}

/** Atoms reachable from `start` without crossing `bondId`. @param {import('../model/model.js').Model} model */
function side(model, /** @type {string} */ start, /** @type {string} */ bondId) {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const atom = /** @type {string} */ (queue.shift());
    for (const b of bondsOf(model, atom)) {
      if (b.id === bondId) continue;
      const next = otherEnd(b, atom);
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}
