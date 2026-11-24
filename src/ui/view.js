// The viewport: where model coordinates land on screen, what's under the pointer, and the overlay
// (hover, ghosts, halo, selection box). The model point (cx, cy) sits at the viewport's centre, so
// atoms stay put on screen across edits; zoom changes s and re-renders, pan only moves.

import { atomList, bondList } from '../model/model.js';
import { bondLength } from '../geometry/placement.js';

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ s: number, cx: number, cy: number, w: number, h: number }} ViewState  s = px per model unit
 */

/** Bonds open at about this many pixels, whatever units the molecule's coordinates use. */
const DEFAULT_BOND_PX = 36;
/**
 * Fit never shrinks bonds below this: under ~24 px, RDKit's letters fall below ~7 px tall, and
 * from 15 px down they stop shrinking at ~4 px and crowd the bonds (IUPAC GR-0.6, GR-1.1). A molecule
 * too big for the canvas at this size is centred and panned; manual zoom-out still goes smaller.
 */
const FIT_MIN_BOND_PX = 24;
export const DEFAULT_SCALE = 26;
const MIN_SCALE = 6;
const MAX_SCALE = 120;

/** @param {ViewState} v @param {Point} p model → viewport px */
export function toScreen(v, p) {
  return { x: v.w / 2 + v.s * (p.x - v.cx), y: v.h / 2 - v.s * (p.y - v.cy) };
}

/** @param {ViewState} v @param {Point} p viewport px → model */
export function toModel(v, p) {
  return { x: (p.x - v.w / 2) / v.s + v.cx, y: -(p.y - v.h / 2) / v.s + v.cy };
}

/**
 * Scale and centre that show the whole molecule, never larger than the default bond size and never
 * smaller than a readable one. @param {ViewState} v @param {Model} model
 */
export function fit(v, model) {
  const atoms = atomList(model);
  if (!atoms.length) return { ...v, s: DEFAULT_SCALE, cx: 0, cy: 0 };
  const xs = atoms.map((a) => a.x);
  const ys = atoms.map((a) => a.y);
  const length = bondLength(model);
  const margin = 2 * length;
  const bw = Math.max(...xs) - Math.min(...xs) + margin;
  const bh = Math.max(...ys) - Math.min(...ys) + margin;
  const s = clampScale(Math.max(FIT_MIN_BOND_PX / length, Math.min(DEFAULT_BOND_PX / length, v.w / bw, v.h / bh)));
  return { ...v, s, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 };
}

/** Zoom by `factor`, keeping the model point under `at` (viewport px) where it is. @param {ViewState} v */
export function zoom(v, /** @type {number} */ factor, /** @type {Point} */ at = { x: v.w / 2, y: v.h / 2 }) {
  const m = toModel(v, at);
  const s = clampScale(v.s * factor);
  return { ...v, s, cx: m.x - (at.x - v.w / 2) / s, cy: m.y + (at.y - v.h / 2) / s };
}

const clampScale = (/** @type {number} */ s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/**
 * What to do when the viewport changes size. A hidden editor (0 × 0) draws nothing, so a theme
 * change or edit made meanwhile leaves the old drawing stale; it is redrawn once visible.
 * @param {{ w: number, h: number, needsFit: boolean, drawn: boolean, stale: boolean }} state
 * @returns {'wait' | 'fit' | 'render' | 'place'}
 */
export function onResize({ w, h, needsFit, drawn, stale }) {
  if (w === 0 || h === 0) return 'wait';
  if (needsFit) return 'fit';
  if (!drawn || stale) return 'render';
  return 'place';
}

/**
 * Where a popover of size w × h goes beside an atom: the spot, kept inside the viewport, that hides
 * the fewest atoms and never the atom itself. Ties keep the first spot: below right.
 * @param {ViewState} v @param {Model} model @param {string} atomId @param {number} w @param {number} h
 * @returns {Point} the popover's top-left corner, viewport px
 */
export function popoverSpot(v, model, atomId, w, h) {
  const atom = model.atoms.get(atomId);
  if (!atom) return { x: 8, y: 8 };
  const q = toScreen(v, atom);
  const gap = 16;
  const spots = [
    { x: q.x + gap, y: q.y + gap }, // below right
    { x: q.x + gap, y: q.y - gap - h }, // above right
    { x: q.x - gap - w, y: q.y + gap }, // below left
    { x: q.x - gap - w, y: q.y - gap - h }, // above left
    { x: q.x - w / 2, y: q.y + gap + 8 }, // below
    { x: q.x - w / 2, y: q.y - gap - 8 - h }, // above
    { x: q.x + gap + 8, y: q.y - h / 2 }, // right
    { x: q.x - gap - 8 - w, y: q.y - h / 2 }, // left
  ].map((p) => ({ x: Math.min(Math.max(8, p.x), Math.max(8, v.w - w - 8)), y: Math.min(Math.max(8, p.y), Math.max(8, v.h - h - 8)) }));
  const points = atomList(model).map((a) => ({ id: a.id, ...toScreen(v, a) }));
  const inside = (/** @type {Point} */ p, /** @type {Point} */ s, /** @type {number} */ pad) =>
    p.x >= s.x - pad && p.x <= s.x + w + pad && p.y >= s.y - pad && p.y <= s.y + h + pad;
  const cost = (/** @type {Point} */ s) =>
    points.reduce((n, p) => n + (p.id === atomId ? (inside(p, s, 12) ? 1000 : 0) : inside(p, s, 6) ? 1 : 0), 0);
  let best = spots[0];
  let bestCost = cost(best);
  for (const s of spots.slice(1)) {
    const c = cost(s);
    if (c < bestCost) {
      best = s;
      bestCost = c;
    }
  }
  return best;
}

/**
 * The atom or bond under a viewport point. Atoms win over bonds; touch gets a 22 px minimum radius.
 * @param {ViewState} v @param {Model} model @param {Point} p @param {boolean} touch
 * @returns {{ type: 'atom' | 'bond', id: string } | null}
 */
export function hitTest(v, model, p, touch) {
  const bondPx = v.s * bondLength(model);
  const atomRadius = Math.max(0.3 * bondPx, touch ? 22 : 10);
  /** @type {string | null} */
  let best = null;
  let bestD = atomRadius;
  for (const a of model.atoms.values()) {
    const q = toScreen(v, a);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) {
      best = a.id;
      bestD = d;
    }
  }
  if (best) return { type: 'atom', id: best };
  const bondRadius = Math.max(0.18 * bondPx, touch ? 16 : 6);
  /** @type {string | null} */
  let bestBond = null;
  let bestBondD = bondRadius;
  for (const b of model.bonds.values()) {
    const p1 = toScreen(v, /** @type {Point} */ (model.atoms.get(b.a)));
    const p2 = toScreen(v, /** @type {Point} */ (model.atoms.get(b.b)));
    const d = segmentDistance(p, p1, p2);
    if (d <= bestBondD) {
      bestBond = b.id;
      bestBondD = d;
    }
  }
  return bestBond ? { type: 'bond', id: bestBond } : null;
}

const HANDLE_STEM = 22;
const HANDLE_CLEAR = 20; // px kept between the handle and any atom, so it never sits on a label

/**
 * Where the rotate handle sits for a selection of 2+ atoms: above the selection, in viewport px,
 * raised until it is clear of every atom. `runs` are the [top, bottom] pieces of its dashed line
 * down to the selection.
 * @param {ViewState} v @param {Model} model @param {Set<string>} selection
 * @returns {(Point & { runs: Array<[number, number]> }) | null}
 */
export function rotateHandle(v, model, selection) {
  const atoms = [...selection].map((id) => model.atoms.get(id)).filter((a) => a !== undefined);
  if (atoms.length < 2) return null;
  const points = atoms.map((a) => toScreen(v, /** @type {Point} */ (a)));
  const x = points.reduce((t, p) => t + p.x, 0) / points.length;
  const top = Math.min(...points.map((p) => p.y)) - 14;
  const all = [...model.atoms.values()].map((a) => toScreen(v, a));
  let stem = HANDLE_STEM;
  for (let tries = 0; tries < 12 && all.some((p) => Math.hypot(p.x - x, p.y - (top - stem)) < HANDLE_CLEAR); tries++) stem += 10;
  const y = top - stem;
  return { x, y, runs: stemRuns(v, model, x, y, top) };
}

/**
 * The pieces of a vertical line from y = `from` down to `to` that are clear of the drawing, so the
 * handle's line never runs through a label or along a bond. Each atom keeps the hover ring's
 * radius clear; a labelled atom twice that up and down, for an H written above or below it.
 * @param {ViewState} v @param {Model} model @param {number} x @param {number} from @param {number} to
 * @returns {Array<[number, number]>}
 */
function stemRuns(v, model, x, from, to) {
  const r = Math.max(0.3 * v.s * bondLength(model), 10);
  const atoms = atomList(model).map((a) => ({ ...toScreen(v, a), tall: a.element !== 'C' }));
  const bonds = bondList(model).map((b) => [b.a, b.b].map((id) => toScreen(v, /** @type {Point} */ (model.atoms.get(id)))));
  const clear = (/** @type {number} */ y) =>
    atoms.every((p) => Math.abs(p.x - x) >= r || Math.abs(p.y - y) >= (p.tall ? 2 * r : r)) &&
    bonds.every(([a, b]) => segmentDistance({ x, y }, a, b) > 4);
  /** @type {Array<[number, number]>} */
  const runs = [];
  let start = /** @type {number | null} */ (null);
  for (let y = from; y <= to; y++) {
    if (clear(y)) start ??= y;
    else if (start !== null) {
      runs.push([start, y - 1]);
      start = null;
    }
  }
  if (start !== null) runs.push([start, to]);
  return runs.filter(([a, b]) => b - a >= 3);
}

/** @param {Point} p @param {Point} a @param {Point} b */
function segmentDistance(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Overlay markup, in viewport px.
 * @param {ViewState} v
 * @param {Model} model
 * @param {{ hover: import('../tools/context.js').Hit, ghost: import('../tools/context.js').Ghost | null, handle?: (Point & { runs: Array<[number, number]> }) | null,
 *   removed?: import('../geometry/ghosts.js').Removed | null, selected?: string[] | null }} state
 */
export function overlaySVG(v, model, state) {
  const parts = [];
  if (state.removed) parts.push(removedSVG(v, state.removed, v.s * bondLength(model)));
  if (state.selected?.length) {
    // Selection as rings, so it never reads as a diff highlight.
    const r = Math.max(0.3 * v.s * bondLength(model), 10);
    for (const id of state.selected) {
      const atom = model.atoms.get(id);
      if (!atom) continue;
      const q = toScreen(v, atom);
      parts.push(`<circle class="selected" cx="${q.x}" cy="${q.y}" r="${r}"/>`);
    }
  }
  if (state.handle && !state.ghost) {
    const h = state.handle;
    // A filled button with a turn arrow and a dashed line: a control, not an atom on a bond.
    const stem = h.runs.map(([a, b]) => `<line class="handle-stem" x1="${h.x}" y1="${a}" x2="${h.x}" y2="${b}"/>`).join('');
    parts.push(`${stem}<g class="handle" transform="translate(${h.x} ${h.y})"><title>Drag to rotate (Shift: free angle)</title><circle r="9"/><path d="M4.6 0 A4.6 4.6 0 1 1 1.6 -4.3 M1.6 -4.3 L-1.2 -6.2 M1.6 -4.3 L-0.6 -1.7"/></g>`);
  }
  const bondPx = v.s * bondLength(model);
  const { hover, ghost } = state;
  if (hover?.type === 'atom' && model.atoms.has(hover.id)) {
    const q = toScreen(v, /** @type {Point} */ (model.atoms.get(hover.id)));
    parts.push(`<circle class="hover" cx="${q.x}" cy="${q.y}" r="${Math.max(0.3 * bondPx, 10)}"/>`);
  } else if (hover?.type === 'bond' && model.bonds.has(hover.id)) {
    const b = /** @type {import('../model/model.js').Bond} */ (model.bonds.get(hover.id));
    const p = toScreen(v, /** @type {Point} */ (model.atoms.get(b.a)));
    const q = toScreen(v, /** @type {Point} */ (model.atoms.get(b.b)));
    parts.push(`<line class="hover-bond" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke-width="${Math.max(0.3 * bondPx, 10)}"/>`);
  }
  if (ghost?.model) parts.push(ghostSVG(v, model, ghost.model));
  if (ghost?.halo) {
    const q = toScreen(v, ghost.halo);
    parts.push(`<circle class="halo" cx="${q.x}" cy="${q.y}" r="${Math.max(0.35 * bondPx, 12)}"/>`);
  }
  if (ghost?.lasso) {
    const a = toScreen(v, ghost.lasso.from);
    const b = toScreen(v, ghost.lasso.to);
    parts.push(`<rect class="lasso" x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(a.x - b.x)}" height="${Math.abs(a.y - b.y)}"/>`);
  }
  return `<rect width="100%" height="100%" fill="transparent"/>${parts.join('')}`;
}

/**
 * Removed atoms and bonds: a hatched halo, then dashed ghosts on top. Stripes, not a
 * tint, so "removed" reads apart from the solid added/changed halos without relying on colour.
 * @param {ViewState} v @param {import('../geometry/ghosts.js').Removed} removed @param {number} bondPx
 */
function removedSVG(v, removed, bondPx) {
  const polys = [];
  const half = Math.max(0.15 * bondPx, 5);
  for (const bond of removed.bonds) polys.push(band(toScreen(v, bond.p), toScreen(v, bond.q), half));
  const r = Math.max(0.3 * bondPx, 11);
  for (const atom of removed.atoms) polys.push(disc(toScreen(v, atom), r));
  const halo = polys.flatMap((poly) => hatch(poly, HATCH_GAP))
    .map(([a, b]) => `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/>`);
  const out = [];
  for (const bond of removed.bonds) out.push(...bondLines(v, bond.p, bond.q, bond.order, 'removed'));
  for (const atom of removed.atoms) {
    const q = toScreen(v, atom);
    if (atom.element === 'C') out.push(`<circle class="removed-atom" cx="${q.x}" cy="${q.y}" r="3"/>`);
    else out.push(`<circle class="removed-atom" cx="${q.x}" cy="${q.y}" r="9"/><text class="removed-label" x="${q.x}" y="${q.y}">${atom.element}</text>`);
  }
  return `<g class="removed-parts"><title>Removed</title><g class="removed-halo">${halo.join('')}</g>${out.join('')}</g>`;
}

const HATCH_GAP = 5;

/** A circle as a convex polygon. @param {Point} c @param {number} r @returns {Point[]} */
function disc(c, r) {
  return Array.from({ length: 20 }, (_, k) => ({ x: c.x + r * Math.cos((k * Math.PI) / 10), y: c.y + r * Math.sin((k * Math.PI) / 10) }));
}

/** The rectangle of half-width `half` around segment pq. @param {Point} p @param {Point} q @param {number} half @returns {Point[]} */
function band(p, q, half) {
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const nx = (-(q.y - p.y) / len) * half;
  const ny = ((q.x - p.x) / len) * half;
  return [{ x: p.x + nx, y: p.y + ny }, { x: q.x + nx, y: q.y + ny }, { x: q.x - nx, y: q.y - ny }, { x: p.x - nx, y: p.y - ny }];
}

/**
 * 45° stripes (x + y = k·gap, on one grid for the whole overlay so overlapping shapes line up) clipped
 * to a convex polygon.
 * @param {Point[]} poly @param {number} gap @returns {[Point, Point][]}
 */
export function hatch(poly, gap) {
  const sums = poly.map((p) => p.x + p.y);
  /** @type {[Point, Point][]} */
  const out = [];
  for (let c = Math.ceil(Math.min(...sums) / gap) * gap; c <= Math.max(...sums); c += gap) {
    const hits = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const fa = a.x + a.y - c;
      const fb = b.x + b.y - c;
      if ((fa < 0) === (fb < 0) || fa === fb) continue;
      const t = fa / (fa - fb);
      hits.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
    if (hits.length < 2) continue;
    hits.sort((m, n) => m.x - n.x);
    const a = hits[0];
    const b = hits[hits.length - 1];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0.5) out.push([a, b]);
  }
  return out;
}

/** One line per bond order, offset side by side. @param {ViewState} v @param {Point} a @param {Point} b @param {number} order @param {string} cls */
function bondLines(v, a, b, order, cls) {
  const p = toScreen(v, a);
  const q = toScreen(v, b);
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * 3.5;
  const ny = (dx / len) * 3.5;
  const offsets = order === 1 ? [0] : order === 2 ? [-1, 1] : [-2, 0, 2];
  return offsets.map((k) => `<line class="${cls}" x1="${p.x + k * nx}" y1="${p.y + k * ny}" x2="${q.x + k * nx}" y2="${q.y + k * ny}"/>`);
}

/** Dashed preview of what a command would add or move. @param {ViewState} v @param {Model} base @param {Model} next */
function ghostSVG(v, base, next) {
  const moved = (/** @type {string} */ id) => {
    const a = base.atoms.get(id);
    const b = next.atoms.get(id);
    return !a || !b || Math.abs(a.x - b.x) > 1e-9 || Math.abs(a.y - b.y) > 1e-9;
  };
  const out = [];
  for (const bond of bondList(next)) {
    const old = base.bonds.get(bond.id);
    if (old && old.order === bond.order && !moved(bond.a) && !moved(bond.b)) continue;
    out.push(...bondLines(v, /** @type {Point} */ (next.atoms.get(bond.a)), /** @type {Point} */ (next.atoms.get(bond.b)), bond.order, 'ghost'));
  }
  for (const atom of atomList(next)) {
    if (!moved(atom.id)) continue;
    const q = toScreen(v, atom);
    if (atom.element === 'C') out.push(`<circle class="ghost-atom" cx="${q.x}" cy="${q.y}" r="3"/>`);
    else out.push(`<circle class="ghost-atom" cx="${q.x}" cy="${q.y}" r="9"/><text class="ghost-label" x="${q.x}" y="${q.y}">${atom.element}</text>`);
  }
  return out.join('');
}
