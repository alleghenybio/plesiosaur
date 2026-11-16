// Bond (single, double or triple): click an atom to add a carbon, click a bond to set its order,
// click empty canvas for a new two-carbon fragment, or drag from an atom to draw.

import { bondFrom } from './draw.js';

/** @type {import('./context.js').Tool & { from: string | null }} */
export const bond = {
  name: 'bond',
  from: null,

  click(ctx, hit, pt) {
    const order = ctx.options.order;
    if (hit?.type === 'atom') {
      ctx.dispatch({ op: 'attachAtom', to: hit.id, element: 'C', order });
    } else if (hit?.type === 'bond') {
      ctx.dispatch({ op: 'setBondOrder', bond: hit.id, order });
    } else {
      const first = ctx.nextAtomId();
      const length = ctx.bondLength();
      ctx.dispatch({
        op: 'batch',
        commands: [
          { op: 'addAtom', element: 'C', x: pt.x - (length / 2) * Math.cos(Math.PI / 6), y: pt.y - (length / 2) * Math.sin(Math.PI / 6) },
          { op: 'attachAtom', to: first, element: 'C', order },
        ],
      });
    }
  },

  dragStart(_ctx, hit) {
    if (hit?.type !== 'atom') return false;
    this.from = hit.id;
    return true;
  },

  dragMove(ctx, pt, ev) {
    if (!this.from) return;
    ctx.setGhost(bondFrom(ctx, this.from, pt, { element: 'C', order: ctx.options.order, free: ev.shiftKey }).ghost);
  },

  dragEnd(ctx, pt, ev) {
    const from = this.from;
    this.from = null;
    ctx.setGhost(null);
    if (from) ctx.dispatch(bondFrom(ctx, from, pt, { element: 'C', order: ctx.options.order, free: ev.shiftKey }).cmd);
  },
};
