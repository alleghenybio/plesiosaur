// setCharge { atom, charge }: formal charge, an integer (molfile limit ±15).

import { atomArg, intArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  atomArg(model, cmd.atom).charge = intArg(cmd.charge, 'charge', -15, 15);
}
