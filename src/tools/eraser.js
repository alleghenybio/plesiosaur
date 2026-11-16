// Eraser: click an atom (with its bonds) or a bond to delete it.

/** @type {import('./context.js').Tool} */
export const eraser = {
  name: 'eraser',
  click(ctx, hit) {
    if (hit?.type === 'atom') ctx.dispatch({ op: 'deleteAtoms', atoms: [hit.id] });
    else if (hit?.type === 'bond') ctx.dispatch({ op: 'deleteBonds', bonds: [hit.id] });
  },
};
