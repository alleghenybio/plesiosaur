// Where new atoms go. Model coordinates: y points up, angles in radians.

import { bondsOf, otherEnd } from '../model/model.js';

/** RDKit lays bonds out 1.5 units long; used when a molecule has no bonds yet. */
export const DEFAULT_BOND_LENGTH = 1.5;

/** Median bond length of the drawing, so additions match a host's scale. @param {import('../model/model.js').Model} model */
export function bondLength(model) {
  const lengths = [];
  for (const b of model.bonds.values()) {
    const p = model.atoms.get(b.a);
    const q = model.atoms.get(b.b);
    if (p && q) lengths.push(Math.hypot(q.x - p.x, q.y - p.y));
  }
  const usable = lengths.filter((d) => d > 1e-6).sort((s, t) => s - t);
  return usable.length ? usable[Math.floor(usable.length / 2)] : DEFAULT_BOND_LENGTH;
}

/**
 * Median bond length of RDKit records (bonds index into atoms). 0 if there are no bonds.
 * @param {{ atoms: Array<{ x: number, y: number }>, bonds: Array<{ a: number, b: number }> }} data
 */
export function medianBondOf(data) {
  const lengths = data.bonds
    .map((b) => Math.hypot(data.atoms[b.a].x - data.atoms[b.b].x, data.atoms[b.a].y - data.atoms[b.b].y))
    .filter((d) => d > 1e-6)
    .sort((p, q) => p - q);
  return lengths.length ? lengths[lengths.length >> 1] : 0;
}

/**
 * How crowded a point is: sum of 1/d² to every atom except `skip`. Lower is emptier.
 * @param {import('../model/model.js').Model} model
 * @param {number} x
 * @param {number} y
 * @param {Set<string>} [skip]
 */
export function crowding(model, x, y, skip) {
  let score = 0;
  for (const a of model.atoms.values()) {
    if (skip?.has(a.id)) continue;
    const d2 = (a.x - x) ** 2 + (a.y - y) ** 2;
    score += 1 / Math.max(d2, 1e-4);
  }
  return score;
}

/**
 * Direction for a new bond from `atomId`: straight on after a triple bond or between two double
 * bonds, 120° from a single neighbour (the emptier side, so chains zig-zag), otherwise the middle
 * of the widest gap between existing bonds.
 * @param {import('../model/model.js').Model} model
 * @param {string} atomId
 * @param {number} length
 * @returns {number} angle in radians
 */
export function freeDirection(model, atomId, length) {
  const atom = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(atomId));
  const bonds = bondsOf(model, atomId);
  const angleTo = (/** @type {import('../model/model.js').Bond} */ b) => {
    const n = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(otherEnd(b, atomId)));
    return Math.atan2(n.y - atom.y, n.x - atom.x);
  };
  if (bonds.length === 0) return Math.PI / 6;
  const linear = bonds.some((b) => b.order === 3) || bonds.filter((b) => b.order === 2).length >= 2;
  if (bonds.length === 1) {
    const base = angleTo(bonds[0]);
    const candidates = linear ? [base + Math.PI] : [base + (2 * Math.PI) / 3, base - (2 * Math.PI) / 3];
    return emptiest(model, atom, candidates, length);
  }
  if (linear && bonds.length === 2) {
    const [p, q] = bonds.map(angleTo);
    return emptiest(model, atom, [(p + q) / 2 + Math.PI / 2, (p + q) / 2 - Math.PI / 2], length);
  }
  const angles = bonds.map(angleTo).sort((s, t) => s - t);
  let best = 0;
  let bestGap = -1;
  for (let i = 0; i < angles.length; i++) {
    const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
    const gap = next - angles[i];
    if (gap > bestGap + 1e-9) {
      bestGap = gap;
      best = angles[i] + gap / 2;
    }
  }
  return best;
}

/**
 * @param {import('../model/model.js').Model} model
 * @param {import('../model/model.js').Atom} atom
 * @param {number[]} candidates
 * @param {number} length
 */
function emptiest(model, atom, candidates, length) {
  const skip = new Set([atom.id]);
  let best = candidates[0];
  let bestScore = Infinity;
  for (const angle of candidates) {
    const score = crowding(model, atom.x + length * Math.cos(angle), atom.y + length * Math.sin(angle), skip);
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = angle;
    }
  }
  return best;
}

/** A new atom closer than this (in bond lengths) to an existing one counts as on top of it. */
const OVERLAP = 0.4;
/** A placement is clear when no new atom comes closer than this (in bond lengths) to an existing one. */
const NEAR = 0.6;

/** @typedef {{ x: number, y: number }} Point */

/**
 * The closest any of `points` comes to an existing atom.
 * @param {import('../model/model.js').Model} model
 * @param {Point[]} points
 * @param {Set<string>} [skip]
 */
export function clearance(model, points, skip) {
  let nearest = Infinity;
  for (const a of model.atoms.values()) {
    if (skip?.has(a.id)) continue;
    for (const p of points) nearest = Math.min(nearest, Math.hypot(a.x - p.x, a.y - p.y));
  }
  return nearest;
}

/**
 * How many times the new bonds cross existing ones. Bonds that share an atom in `skip` (the atom
 * the new part joins) meet there and don't count.
 * @param {import('../model/model.js').Model} model
 * @param {Array<[Point, Point]>} segments
 * @param {Set<string>} [skip]
 */
export function crossings(model, segments, skip) {
  let count = 0;
  for (const b of model.bonds.values()) {
    if (skip?.has(b.a) || skip?.has(b.b)) continue;
    const p = model.atoms.get(b.a);
    const q = model.atoms.get(b.b);
    if (!p || !q) continue;
    for (const [r, t] of segments) if (cross(p, q, r, t)) count++;
  }
  return count;
}

/** Whether segments pq and rt cross at a point inside both. @param {Point} p @param {Point} q @param {Point} r @param {Point} t */
function cross(p, q, r, t) {
  const side = (/** @type {Point} */ a, /** @type {Point} */ b, /** @type {Point} */ c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return side(p, q, r) * side(p, q, t) < -1e-9 && side(r, t, p) * side(r, t, q) < -1e-9;
}

/**
 * Directions to try for a new bond from `atomId` when the user hasn't aimed it, best first: the
 * free direction, the other 120° side of a single neighbour, then 30° steps either side, all round,
 * then the 15° steps between them.
 * A click-placed atom, group or ring takes the first one that is clear (see `clearest`).
 * @param {import('../model/model.js').Model} model
 * @param {string} atomId
 * @param {number} length
 * @returns {number[]} angles in radians
 */
export function directionsToTry(model, atomId, length) {
  const best = freeDirection(model, atomId, length);
  const out = [best];
  const bonds = bondsOf(model, atomId);
  if (bonds.length === 1) {
    const atom = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(atomId));
    const n = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(otherEnd(bonds[0], atomId)));
    out.push(2 * Math.atan2(n.y - atom.y, n.x - atom.x) - best);
  }
  for (const k of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) out.push(best + (k * Math.PI) / 6);
  // Then the 15° steps in between, for gaps the 30° steps miss.
  for (const k of [1, -1, 3, -3, 5, -5, 7, -7, 9, -9, 11, -11]) out.push(best + (k * Math.PI) / 12);
  const apart = (/** @type {number} */ p, /** @type {number} */ q) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q))) > 1e-6;
  return out.filter((angle, i) => out.slice(0, i).every((earlier) => apart(angle, earlier)));
}

/**
 * The first of `options` that is clear: its new bonds cross no existing bond and its atoms keep
 * 0.6 bond lengths from every existing atom. If none is, the least bad: anything not on top of an
 * atom, then the fewest crossings, then the most room.
 * @template T
 * @param {import('../model/model.js').Model} model
 * @param {Array<{ points: Point[], bonds?: Array<[Point, Point]>, value: T }>} options best first; not empty
 * @param {number} length bond length
 * @param {Set<string>} [skip] the atom the new part joins
 * @returns {T}
 */
export function clearest(model, options, length, skip) {
  let best = options[0];
  /** @type {number[] | null} */
  let bestRank = null;
  for (const option of options) {
    const room = clearance(model, option.points, skip);
    const crossed = crossings(model, option.bonds ?? [], skip);
    if (crossed === 0 && room >= NEAR * length) return option.value;
    const rank = [room < OVERLAP * length ? 1 : 0, crossed, -room];
    if (!bestRank || worse(bestRank, rank)) {
      best = option;
      bestRank = rank;
    }
  }
  return best.value;
}

/** Whether rank `p` is worse than `q`, comparing entries in order. @param {number[]} p @param {number[]} q */
function worse(p, q) {
  for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - q[i]) > 1e-9) return p[i] > q[i];
  return false;
}

/** Centroid of the given atoms. @param {Array<{ x: number, y: number }>} atoms */
export function centroid(atoms) {
  if (atoms.length === 0) return { x: 0, y: 0 };
  return {
    x: atoms.reduce((t, a) => t + a.x, 0) / atoms.length,
    y: atoms.reduce((t, a) => t + a.y, 0) / atoms.length,
  };
}
