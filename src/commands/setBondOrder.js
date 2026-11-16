// setBondOrder { bond, order }. Wedges only exist on single bonds and "either" means crossed (double)
// or wavy (single), so a stereo flag that no longer fits the new order is dropped.

import { bondArg, orderArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const bond = bondArg(model, cmd.bond);
  const order = orderArg(cmd.order);
  if (bond.order === order) return;
  bond.order = order;
  bond.stereo = 'none';
}
