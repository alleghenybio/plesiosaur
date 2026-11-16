// flipAtoms { atoms[], axis }: mirror atoms through their centroid. 'horizontal' swaps left and right,
// 'vertical' swaps top and bottom. An empty list means the whole molecule. A mirror alone would draw
// the enantiomer, so wedge and hash swap on every stereo bond whose stereocentre moved.

import { atomList } from '../model/model.js';
import { centroid } from '../geometry/placement.js';
import { atomListArg } from './args.js';
import { CommandError } from './errors.js';

const SWAP = /** @type {const} */ ({ wedge: 'hash', hash: 'wedge' });

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  if (cmd.axis !== 'horizontal' && cmd.axis !== 'vertical') {
    throw new CommandError('bad-args', "axis must be 'horizontal' or 'vertical'");
  }
  const listed = atomListArg(model, cmd.atoms);
  const atoms = listed.length ? listed : atomList(model);
  const mid = centroid(atoms);
  for (const a of atoms) {
    if (cmd.axis === 'horizontal') a.x = 2 * mid.x - a.x;
    else a.y = 2 * mid.y - a.y;
  }
  const moved = new Set(atoms.map((a) => a.id));
  for (const b of model.bonds.values()) {
    if ((b.stereo === 'wedge' || b.stereo === 'hash') && moved.has(b.a)) b.stereo = SWAP[b.stereo];
  }
}
