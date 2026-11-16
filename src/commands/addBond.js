// addBond { a, b, order = 1 }: a bond between two existing atoms.

import { addBondTo, bondBetween } from '../model/model.js';
import { atomArg, orderArg } from './args.js';
import { CommandError } from './errors.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const a = atomArg(model, cmd.a, 'a');
  const b = atomArg(model, cmd.b, 'b');
  const order = orderArg(cmd.order ?? 1);
  if (a.id === b.id) throw new CommandError('bad-args', 'a and b must be different atoms');
  if (bondBetween(model, a.id, b.id)) throw new CommandError('bad-args', `${a.id} and ${b.id} are already bonded`);
  addBondTo(model, a.id, b.id, order);
}
