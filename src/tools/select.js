// Select: click an atom for the quick-edit popover, Shift-click to add to the selection, click a bond
// to cycle its order 1 → 2 → 3 → 1. Drag atoms to move them (the selection, if the atom is in it);
// Shift-drag on empty canvas draws a selection box; the handle above a selection rotates it, in 15°
// steps (Shift for a free angle). Plain drags on empty canvas pan.

import { centroid } from '../geometry/placement.js';

const STEP = 15; // degrees per rotate-handle step

/** @type {import('./context.js').Tool & { drag: any }} */
export const select = {
  name: 'select',
  drag: null,

  click(ctx, hit, _pt, ev) {
    if (hit?.type === 'atom') {
      if (ev.shiftKey) {
        const next = new Set(ctx.selection);
        if (next.has(hit.id)) next.delete(hit.id);
        else next.add(hit.id);
        ctx.select(next);
      } else {
        ctx.openPopover(hit.id);
      }
    } else if (hit?.type === 'bond') {
      const bond = ctx.model().bonds.get(hit.id);
      if (bond) ctx.dispatch({ op: 'setBondOrder', bond: hit.id, order: (bond.order % 3) + 1 });
    } else {
      ctx.select([]);
    }
  },

  dragStart(ctx, hit, pt, ev) {
    if (hit?.type === 'handle') {
      const atoms = [...ctx.selection];
      const c = centroid(atoms.map((id) => /** @type {import('../model/model.js').Atom} */ (ctx.model().atoms.get(id))));
      this.drag = { kind: 'rotate', atoms, c, start: Math.atan2(pt.y - c.y, pt.x - c.x) };
      return true;
    }
    if (hit?.type === 'atom') {
      const atoms = ctx.selection.has(hit.id) ? [...ctx.selection] : [hit.id];
      this.drag = { kind: 'move', atoms, from: pt };
      return true;
    }
    if (!hit && ev.shiftKey) {
      this.drag = { kind: 'lasso', from: pt };
      return true;
    }
    return false;
  },

  dragMove(ctx, pt, ev) {
    const d = this.drag;
    if (d?.kind === 'rotate') {
      ctx.setGhost({ model: ctx.preview(rotation(d, pt, ev.shiftKey)) ?? undefined });
    } else if (d?.kind === 'move') {
      const preview = ctx.preview({ op: 'moveAtoms', atoms: d.atoms, dx: pt.x - d.from.x, dy: pt.y - d.from.y });
      ctx.setGhost({ model: preview ?? undefined });
    } else if (d?.kind === 'lasso') {
      ctx.setGhost({ lasso: { from: d.from, to: pt } });
    }
  },

  dragEnd(ctx, pt, ev) {
    const d = this.drag;
    this.drag = null;
    ctx.setGhost(null);
    if (d?.kind === 'rotate') {
      ctx.dispatch(rotation(d, pt, ev.shiftKey));
    } else if (d?.kind === 'move') {
      ctx.dispatch({ op: 'moveAtoms', atoms: d.atoms, dx: pt.x - d.from.x, dy: pt.y - d.from.y });
    } else if (d?.kind === 'lasso') {
      const [x0, x1] = [Math.min(d.from.x, pt.x), Math.max(d.from.x, pt.x)];
      const [y0, y1] = [Math.min(d.from.y, pt.y), Math.max(d.from.y, pt.y)];
      const inside = [...ctx.model().atoms.values()].filter((a) => a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1);
      ctx.select([...ctx.selection, ...inside.map((a) => a.id)]);
    }
  },
};

/** The rotateAtoms command for a handle drag. @param {any} d @param {import('./context.js').Point} pt @param {boolean} free */
function rotation(d, pt, free) {
  const raw = ((Math.atan2(pt.y - d.c.y, pt.x - d.c.x) - d.start) * 180) / Math.PI;
  const angle = free ? raw : Math.round(raw / STEP) * STEP;
  return { op: 'rotateAtoms', atoms: d.atoms, angle, cx: d.c.x, cy: d.c.y };
}
