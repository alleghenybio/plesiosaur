// Stereo: one tool, as in JSME. Click a single bond to cycle solid wedge → hashed wedge →
// wavy (unknown) → plain; the narrow end goes on the stereocentre, the end nearer the click when both
// ends are stereocentres. Click a stereocentre to invert it. Click a double bond to flip E ↔ Z, or,
// when its E/Z is unknown, to fix it as drawn. Refusals explain themselves (no stereocentre, ring …).

/** @type {Record<string, string>} */
export const NEXT = { none: 'wedge', wedge: 'hash', hash: 'either', either: 'none' };

/**
 * The command a click makes, or null.
 * @param {import('./context.js').ToolContext} ctx
 * @param {import('./context.js').Hit} hit
 * @param {import('./context.js').Point} pt
 */
export function stereoCommand(ctx, hit, pt) {
  if (hit?.type === 'atom') return { op: 'invertCentre', atom: hit.id };
  if (hit?.type !== 'bond') return null;
  const model = ctx.model();
  const bond = model.bonds.get(hit.id);
  if (!bond) return null;
  if (bond.order === 2) {
    return bond.stereo === 'either' ? { op: 'setBondStereo', bond: bond.id, stereo: 'none' } : { op: 'flipDoubleBond', bond: bond.id };
  }
  if (bond.order !== 1) return null;
  const cmd = { op: 'setBondStereo', bond: bond.id, stereo: NEXT[bond.stereo] };
  if (bond.stereo !== 'none') return cmd; // keeps its narrow end while cycling
  const a = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(bond.a));
  const b = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(bond.b));
  const near = Math.hypot(pt.x - a.x, pt.y - a.y) <= Math.hypot(pt.x - b.x, pt.y - b.y) ? a.id : b.id;
  return { ...cmd, near };
}

/** @type {import('./context.js').Tool} */
export const stereo = {
  name: 'stereo',
  click(ctx, hit, pt) {
    const cmd = stereoCommand(ctx, hit, pt);
    if (cmd) ctx.dispatch(cmd);
  },
};
