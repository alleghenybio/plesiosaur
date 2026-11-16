// moveAtoms { atoms[], dx, dy }: shift atoms in model units.

import { atomListArg, numberArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const dx = numberArg(cmd.dx, 'dx');
  const dy = numberArg(cmd.dy, 'dy');
  for (const atom of atomListArg(model, cmd.atoms)) {
    atom.x += dx;
    atom.y += dy;
  }
}
