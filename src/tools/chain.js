// Chain: drag from an atom to draw a zig-zag carbon chain; the number of carbons follows the drag.
// Click an atom to add one carbon.

import { snapAngle, chainPoints } from '../geometry/snap.js';
import { bondsOf, otherEnd, bondBetween } from '../model/model.js';

/** @type {import('./context.js').Tool & { from: string | null }} */
export const chain = {
  name: 'chain',
  from: null,

  click(ctx, hit) {
    if (hit?.type === 'atom') ctx.dispatch({ op: 'attachAtom', to: hit.id, element: 'C' });
  },

  dragStart(_ctx, hit) {
    if (hit?.type !== 'atom') return false;
    this.from = hit.id;
    return true;
  },

  dragMove(ctx, pt, ev) {
    if (this.from) ctx.setGhost({ model: ctx.preview(command(ctx, this.from, pt, ev.shiftKey)) ?? undefined });
  },

  dragEnd(ctx, pt, ev) {
    const from = this.from;
    this.from = null;
    ctx.setGhost(null);
    if (from) ctx.dispatch(command(ctx, from, pt, ev.shiftKey));
  },
};

/** @param {import('./context.js').ToolContext} ctx @param {string} from @param {import('./context.js').Point} pt @param {boolean} free */
function command(ctx, from, pt, free) {
  const model = ctx.model();
  const a = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(from));
  const existing = bondsOf(model, from).map((b) => {
    const n = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(otherEnd(b, from)));
    return Math.atan2(n.y - a.y, n.x - a.x);
  });
  const raw = Math.atan2(pt.y - a.y, pt.x - a.x);
  // The drag direction is the chain's axis; its bonds sit ±30° off it. The first bond bends away
  // from the atom's existing bond, so the zig-zag carries on.
  const angle = free ? raw : snapAngle(raw, existing);
  const gap = (/** @type {number} */ t) => Math.abs(Math.atan2(Math.sin(t - existing[0]), Math.cos(t - existing[0])));
  const side = existing.length && gap(angle - Math.PI / 6) > gap(angle + Math.PI / 6) ? -1 : 1;
  const points = chainPoints(a, angle, Math.hypot(pt.x - a.x, pt.y - a.y), ctx.bondLength(), side);
  let next = Number(ctx.nextAtomId().slice(1));
  let to = from;
  /** @type {object[]} */
  const commands = [];
  for (const p of points) {
    // A chain reaching an existing atom stops there and bonds to it, closing the ring.
    const landed = ctx.atomNear(p, 0.35 * ctx.bondLength());
    if (landed && landed !== from) {
      if (commands.length > 0 || !bondBetween(model, to, landed)) commands.push({ op: 'addBond', a: to, b: landed, order: 1 });
      break;
    }
    commands.push({ op: 'attachAtom', to, element: 'C', x: p.x, y: p.y });
    to = `a${next++}`;
  }
  return { op: 'batch', commands };
}
