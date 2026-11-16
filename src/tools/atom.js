// Atom: with an element picked, click empty canvas for a new atom, click an atom to change it, or
// drag from an atom to bond a new one.

import { bondFrom } from './draw.js';
import { atomSpec } from '../model/elements.js';

/** @type {import('./context.js').Tool & { from: string | null }} */
export const atom = {
  name: 'atom',
  from: null,

  click(ctx, hit, pt) {
    const spec = atomSpec(ctx.options.element);
    if (hit?.type === 'atom') ctx.dispatch({ op: 'setElement', atom: hit.id, ...spec });
    else if (!hit) ctx.dispatch({ op: 'addAtom', ...spec, x: pt.x, y: pt.y });
  },

  dragStart(_ctx, hit) {
    if (hit?.type !== 'atom') return false;
    this.from = hit.id;
    return true;
  },

  dragMove(ctx, pt, ev) {
    if (!this.from) return;
    ctx.setGhost(bondFrom(ctx, this.from, pt, { element: ctx.options.element, order: 1, free: ev.shiftKey }).ghost);
  },

  dragEnd(ctx, pt, ev) {
    const from = this.from;
    this.from = null;
    ctx.setGhost(null);
    if (from) ctx.dispatch(bondFrom(ctx, from, pt, { element: ctx.options.element, order: 1, free: ev.shiftKey }).cmd);
  },
};
