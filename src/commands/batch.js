// batch { commands[] }: several commands as one undo step. Only the final result is checked by RDKit,
// so a batch may pass through in-between states RDKit would reject (the validity rule covers steps, not the inside of a batch).

import { CommandError } from './errors.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd @param {{ run: (model: any, cmd: any) => void }} ctx */
export function apply(model, cmd, ctx) {
  if (!Array.isArray(cmd.commands)) throw new CommandError('bad-args', 'commands must be an array');
  for (const sub of cmd.commands) ctx.run(model, sub);
}
