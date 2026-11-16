// Atoms and bonds that are gone, placed so they can be drawn as dashed ghosts. The "before"
// drawing may since have been moved, rotated or flipped, so its coordinates are first fitted onto
// the current drawing through the atoms both share.

/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ atoms: Array<{ id: string, element: string, isotope?: number, x: number, y: number }>,
 *   bonds: Array<{ id: string, a: string, b: string, order: number }> }} Drawing
 * @typedef {{ atoms: Array<{ id: string, element: string, x: number, y: number }>,
 *   bonds: Array<{ id: string, order: number, p: Point, q: Point }> }} Removed
 */

/**
 * What `before` has and `after` doesn't, in `after`'s coordinates. A removed bond to a surviving
 * atom ends where that atom is drawn now.
 * @param {Drawing} before
 * @param {import('../model/model.js').Model} after
 * @returns {Removed}
 */
export function removedParts(before, after) {
  const pairs = before.atoms.filter((a) => after.atoms.has(a.id)).map((a) => ({ from: a, to: /** @type {Point} */ (after.atoms.get(a.id)) }));
  const place = fitTransform(pairs);
  const gone = new Map(before.atoms.filter((a) => !after.atoms.has(a.id)).map((a) => [a.id, { id: a.id, element: a.element, ...place(a) }]));
  const at = (/** @type {string} */ id) => /** @type {Point} */ (after.atoms.get(id) ?? gone.get(id));
  const bonds = before.bonds
    .filter((b) => !after.bonds.has(b.id))
    .map((b) => ({ id: b.id, order: b.order, p: at(b.a), q: at(b.b) }))
    .filter((b) => b.p && b.q);
  return { atoms: [...gone.values()], bonds };
}

/**
 * The rigid motion (rotation, optionally a mirror, then a shift) that best maps each `from` onto its
 * `to`, by least squares. One pair gives a shift; none gives no change. `mirror: false` allows
 * rotations only, for coordinates that carry wedges (a mirror would invert them).
 * @param {Array<{ from: Point, to: Point }>} pairs
 * @param {{ mirror?: boolean }} [opts]
 * @returns {(p: Point) => Point}
 */
export function fitTransform(pairs, opts = {}) {
  if (pairs.length === 0) return (p) => ({ x: p.x, y: p.y });
  const mean = (/** @type {(q: { from: Point, to: Point }) => number} */ f) => pairs.reduce((s, q) => s + f(q), 0) / pairs.length;
  const cf = { x: mean((q) => q.from.x), y: mean((q) => q.from.y) };
  const ct = { x: mean((q) => q.to.x), y: mean((q) => q.to.y) };
  let best = { err: Infinity, cos: 1, sin: 0, mirror: 1 };
  for (const mirror of opts.mirror === false ? [1] : [1, -1]) {
    let dot = 0;
    let cross = 0;
    for (const { from, to } of pairs) {
      const px = from.x - cf.x;
      const py = mirror * (from.y - cf.y);
      const qx = to.x - ct.x;
      const qy = to.y - ct.y;
      dot += px * qx + py * qy;
      cross += px * qy - py * qx;
    }
    const angle = Math.atan2(cross, dot);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let err = 0;
    for (const { from, to } of pairs) {
      const px = from.x - cf.x;
      const py = mirror * (from.y - cf.y);
      err += (cos * px - sin * py + ct.x - to.x) ** 2 + (sin * px + cos * py + ct.y - to.y) ** 2;
    }
    if (err < best.err - 1e-9) best = { err, cos, sin, mirror };
  }
  const { cos, sin, mirror } = best;
  return (p) => {
    const px = p.x - cf.x;
    const py = mirror * (p.y - cf.y);
    return { x: cos * px - sin * py + ct.x, y: sin * px + cos * py + ct.y };
  };
}
