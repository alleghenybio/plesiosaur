// cleanUp: RDKit lays the molecule out again, then the new layout is turned, shifted and scaled to sit
// where the old one was, at the same bond length, so Clean tidies without spinning the drawing.
// Rotation only, never a mirror: RDKit's wedges are chosen for its layout and a mirror would invert them.
// IDs, elements and bond orders stay. Undo restores the old drawing.

import { bondLength, medianBondOf } from '../geometry/placement.js';
import { fitTransform } from '../geometry/ghosts.js';
import { CommandError } from './errors.js';

/** @param {import('../model/model.js').Model} model @param {any} _cmd @param {{ bridge: any }} ctx */
export function apply(model, _cmd, ctx) {
  if (model.atoms.size === 0) return;
  const result = ctx.bridge.relayout(model);
  if (!result) throw new CommandError('bad-args', 'RDKit could not lay out this structure');
  const { data, atomIds } = result;
  const oldLength = bondLength(model);
  const newLength = medianBondOf(data);
  const scale = newLength > 1e-6 && model.bonds.size ? oldLength / newLength : 1;
  const fresh = data.atoms.map((/** @type {any} */ rec) => ({ x: rec.x * scale, y: rec.y * scale }));
  const place = fitTransform(
    fresh.map((p, i) => ({ from: p, to: /** @type {import('../model/model.js').Atom} */ (model.atoms.get(atomIds[i])) })),
    { mirror: false },
  );
  fresh.forEach((p, i) => {
    const atom = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(atomIds[i]));
    const q = place(p);
    atom.x = q.x;
    atom.y = q.y;
  });
  // Bond records come back in the order they were written: ID order.
  const bonds = [...model.bonds.values()].sort((p, q) => Number(p.id.slice(1)) - Number(q.id.slice(1)));
  data.bonds.forEach((/** @type {any} */ rec, /** @type {number} */ i) => {
    const bond = bonds[i];
    if (bond.order !== 1) return; // double-bond E/Z flags are kept as they were
    bond.a = atomIds[rec.a];
    bond.b = atomIds[rec.b];
    bond.stereo = rec.stereo;
  });
}

