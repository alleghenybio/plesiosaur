// deleteBonds { bonds[] }: removes bonds; their atoms stay.

import { bondListArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  for (const bond of bondListArg(model, cmd.bonds)) model.bonds.delete(bond.id);
}
