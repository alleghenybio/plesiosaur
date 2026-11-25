// Rings and groups from the template tabs: hover shows a ghost of the result, click
// places it. Rings fuse onto bonds or go on empty canvas. Groups attach to atoms; on a blank canvas
// they start on a new carbon, and a click elsewhere sends the command anyway so the refusal says why. Dragging
// from an atom aims a group, snapping to 30° from the atom's bonds; Shift for free. Rings
// aren't aimed: a drag with a ring picked pans, as on empty canvas.

import { findTemplate } from '../templates.js';
import { bondsOf, otherEnd, bondBetween } from '../model/model.js';
import { snapAngle } from '../geometry/snap.js';
import { CONNECT_REACH } from './draw.js';

/** @param {import('./context.js').ToolContext} ctx @param {import('./context.js').Hit} hit @param {import('./context.js').Point} pt */
function command(ctx, hit, pt) {
  const t = findTemplate(ctx.options.template);
  if (!t) return null;
  const at = hit?.type === 'atom' ? { atom: hit.id } : hit?.type === 'bond' ? { bond: hit.id } : { x: pt.x, y: pt.y };
  return { op: 'placeTemplate', template: t.key, at };
}

/**
 * The command and ghost for a drag from `from` toward `pt`: the template aimed along the snapped
 * direction. The command is null when the group has no clear place there.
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
  const cmd = { op: 'placeTemplate', template: ctx.options.template, at: { atom: from, angle: degrees } };
  const placed = ctx.preview(cmd);
  if (!placed) return { cmd, ghost: null };
  // A one-atom group bonds to a nearby atom of its own element, closing a ring as a drawn bond
  // does: the atom under the pointer if it is within reach, or the one its snapped end lands on.
  // A new atom on top of an existing one is never what the drawing means, so anything else that
  // would stack is not placed.
  const length = ctx.bondLength();
  const added = [...placed.atoms.values()].filter((n) => !model.atoms.has(n.id));
  const under = (/** @type {{ x: number, y: number }} */ p) => ctx.atomNear(p, 0.35 * length);
  const only = added.length === 1 ? added[0] : null;
  const drawn = only && [...placed.bonds.values()].find((b) => otherEnd(b, from) === only.id);
  const joins = (/** @type {string | null} */ id) => {
    const t = id ? model.atoms.get(id) : undefined;
    const same = t && only && t.element === only.element && t.isotope === only.isotope && t.charge === only.charge;
    return same && drawn && t.id !== from && !bondBetween(model, from, t.id) ? t : null;
  };
  const pointed = joins(under(pt));
  const reached = pointed && Math.hypot(pointed.x - a.x, pointed.y - a.y) <= CONNECT_REACH * length ? pointed : null;
  if (!reached && !added.some((n) => under(n))) return { cmd, ghost: { model: placed } };
  const target = reached ?? (only ? joins(under(only)) : null);
  if (!target || !drawn) return { cmd: null, ghost: null };
  const join = { op: 'addBond', a: from, b: target.id, order: drawn.order };
  const joined = ctx.preview(join);
  return { cmd: join, ghost: joined ? { model: joined, halo: { x: target.x, y: target.y } } : null };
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
    // Ghosts only over atoms and bonds, and only for a result that can be placed; on empty
    // canvas a ring appears under the click.
    const model = cmd && hit ? ctx.preview(cmd) : null;
    ctx.setGhost(model ? { model } : null);
  },

  dragStart(ctx, hit) {
    if (hit?.type !== 'atom' || findTemplate(ctx.options.template)?.category !== 'group') return false;
    this.from = hit.id;
    return true;
  },

  dragMove(ctx, pt, ev) {
    if (this.from) ctx.setGhost(aimed(ctx, this.from, pt, ev.shiftKey).ghost);
  },

  dragEnd(ctx, pt, ev) {
    const from = this.from;
    this.from = null;
    ctx.setGhost(null);
    const cmd = from ? aimed(ctx, from, pt, ev.shiftKey).cmd : null;
    if (cmd) ctx.dispatch(cmd);
  },
};
