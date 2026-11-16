// Rings and groups from the template tabs: hover shows a ghost of the result, click
// places it. Rings fuse onto bonds; groups attach to atoms; both can go on empty canvas. Dragging
// from an atom aims a group, snapping to 30° from the atom's bonds; Shift for free. Rings
// aren't aimed: a drag with a ring picked pans, as on empty canvas.

import { findTemplate } from '../templates.js';
import { bondsOf, otherEnd } from '../model/model.js';
import { snapAngle } from '../geometry/snap.js';

/** @param {import('./context.js').ToolContext} ctx @param {import('./context.js').Hit} hit @param {import('./context.js').Point} pt */
function command(ctx, hit, pt) {
  const t = findTemplate(ctx.options.template);
  if (!t) return null;
  if (hit?.type === 'bond' && t.category === 'group') return null;
  const at = hit?.type === 'atom' ? { atom: hit.id } : hit?.type === 'bond' ? { bond: hit.id } : { x: pt.x, y: pt.y };
  return { op: 'placeTemplate', template: t.key, at };
}

/**
 * The command for a drag from `from` toward `pt`: the template aimed along the snapped direction.
 * @param {import('./context.js').ToolContext} ctx @param {string} from @param {import('./context.js').Point} pt @param {boolean} free
 */
function aimed(ctx, from, pt, free) {
  const model = ctx.model();
  const a = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(from));
  const existing = bondsOf(model, from).map((b) => {
    const n = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(otherEnd(b, from)));
    return Math.atan2(n.y - a.y, n.x - a.x);
  });
  const raw = Math.atan2(pt.y - a.y, pt.x - a.x);
  const angle = free ? raw : snapAngle(raw, existing);
  const degrees = Math.round(((angle * 180) / Math.PI) * 1e6) / 1e6;
  return { op: 'placeTemplate', template: ctx.options.template, at: { atom: from, angle: degrees } };
}

/** @type {import('./context.js').Tool & { from: string | null }} */
export const template = {
  name: 'template',
  from: null,

  click(ctx, hit, pt) {
    const cmd = command(ctx, hit, pt);
    ctx.setGhost(null);
    if (cmd) ctx.dispatch(cmd);
  },

  hover(ctx, hit, pt) {
    const cmd = pt && command(ctx, hit, pt);
    // Ghosts only over atoms and bonds; on empty canvas the result appears under the click.
    ctx.setGhost(cmd && hit ? { model: ctx.preview(cmd) ?? undefined } : null);
  },

  dragStart(ctx, hit) {
    if (hit?.type !== 'atom' || findTemplate(ctx.options.template)?.category !== 'group') return false;
    this.from = hit.id;
    return true;
  },

  dragMove(ctx, pt, ev) {
    if (this.from) ctx.setGhost({ model: ctx.preview(aimed(ctx, this.from, pt, ev.shiftKey)) ?? undefined });
  },

  dragEnd(ctx, pt, ev) {
    const from = this.from;
    this.from = null;
    ctx.setGhost(null);
    if (from) ctx.dispatch(aimed(ctx, from, pt, ev.shiftKey));
  },
};
