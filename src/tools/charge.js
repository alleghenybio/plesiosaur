// Charge: click an atom to raise (+) or lower (−) its formal charge by one.

/** @type {import('./context.js').Tool} */
export const charge = {
  name: 'charge',
  click(ctx, hit) {
    if (hit?.type !== 'atom') return;
    const atom = ctx.model().atoms.get(hit.id);
    if (atom) ctx.dispatch({ op: 'setCharge', atom: hit.id, charge: atom.charge + ctx.options.charge });
  },
};
