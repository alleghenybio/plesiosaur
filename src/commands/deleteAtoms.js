// deleteAtoms { atoms[] }: removes the atoms and every bond touching them.

import { removeAtom } from '../model/model.js';
import { atomListArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  for (const atom of atomListArg(model, cmd.atoms)) removeAtom(model, atom.id);
}
