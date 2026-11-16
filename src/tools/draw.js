// Drawing a bond by dragging from an atom: 30° snapping from the atom's bonds, Shift for a free angle,
// and snapping onto an existing atom to close a ring, but only a nearby one.

import { bondsOf, otherEnd, bondBetween } from '../model/model.js';
import { atomSpec } from '../model/elements.js';
import { snapAngle } from '../geometry/snap.js';

/** How far, in bond lengths, a drawn bond may reach to join an existing atom. */
export const CONNECT_REACH = 2;

/**
 * The command for a bond dragged from `from` toward `pt`, plus the ghost to show.
 * @param {import('./context.js').ToolContext} ctx
 * @param {string} from atom ID
 * @param {import('./context.js').Point} pt pointer, model units
 * @param {{ element: string, order: 1 | 2 | 3, free: boolean }} opts `element` is a button symbol (D is H-2)
 */
export function bondFrom(ctx, from, pt, opts) {
  const model = ctx.model();
  const a = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(from));
  const length = ctx.bondLength();
  const near = ctx.atomNear(pt, 0.35 * length);
  const t = near ? model.atoms.get(near) : undefined;
  // Farther than the reach, the drag makes an ordinary bond: a ring is closed between nearby atoms.
  const reached = t && t.id !== from && Math.hypot(t.x - a.x, t.y - a.y) <= CONNECT_REACH * length ? t.id : null;
  const existingAngles = bondsOf(model, from).map((b) => {
    const n = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(otherEnd(b, from)));
    return Math.atan2(n.y - a.y, n.x - a.x);
  });
  const raw = Math.atan2(pt.y - a.y, pt.x - a.x);
  const angle = opts.free ? raw : snapAngle(raw, existingAngles);
  const x = a.x + length * Math.cos(angle);
  const y = a.y + length * Math.sin(angle);
  // The snapped end landing on an atom closes the ring too, instead of stacking a new atom on it.
  const landed = reached ? null : ctx.atomNear({ x, y }, 0.35 * length);
  const target = reached ?? (landed && landed !== from ? landed : null);
  if (target) {
    const existing = bondBetween(model, from, target);
    const cmd = existing ? { op: 'setBondOrder', bond: existing.id, order: opts.order } : { op: 'addBond', a: from, b: target, order: opts.order };
    const halo = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(target));
    return { cmd, ghost: { model: ctx.preview(cmd) ?? undefined, halo: { x: halo.x, y: halo.y } } };
  }
  const cmd = { op: 'attachAtom', to: from, ...atomSpec(opts.element), order: opts.order, x, y };
  return { cmd, ghost: { model: ctx.preview(cmd) ?? undefined } };
}
