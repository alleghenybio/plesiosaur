// invertCentre { atom }: turn a stereocentre into its mirror image by swapping wedge ↔ hash on every
// bond whose narrow end is the atom (IUPAC 2006 ST-0.3: only the narrow end counts). Refused when no
// wedge or hash starts there.

import { atomArg } from './args.js';
import { CommandError } from './errors.js';

const SWAP = /** @type {const} */ ({ wedge: 'hash', hash: 'wedge' });

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const atom = atomArg(model, cmd.atom);
  const wedges = [...model.bonds.values()].filter((b) => b.a === atom.id && (b.stereo === 'wedge' || b.stereo === 'hash'));
  if (!wedges.length) throw new CommandError('not-stereo', 'No wedge or hash starts at this atom; give one of its bonds a wedge first.');
  for (const b of wedges) b.stereo = SWAP[/** @type {'wedge' | 'hash'} */ (b.stereo)];
}
