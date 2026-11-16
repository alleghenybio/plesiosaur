// Regular-polygon placement for ring templates.

/** @typedef {{ x: number, y: number }} Point */

/** Circumradius of a regular n-gon with side `side`. */
export function circumradius(/** @type {number} */ n, /** @type {number} */ side) {
  return side / (2 * Math.sin(Math.PI / n));
}

/**
 * Vertices of a regular n-gon around `centre`, the first one at angle `start`.
 * @param {number} n
 * @param {Point} centre
 * @param {number} side
 * @param {number} start radians
 * @returns {Point[]}
 */
export function polygon(n, centre, side, start) {
  const r = circumradius(n, side);
  return Array.from({ length: n }, (_, k) => {
    const angle = start + (2 * Math.PI * k) / n;
    return { x: centre.x + r * Math.cos(angle), y: centre.y + r * Math.sin(angle) };
  });
}

/**
 * A regular n-gon sharing the edge p→q, on the side `sign` (+1 left of p→q, −1 right).
 * Returns all n vertices: p, q, then the new ones in order around the ring.
 * @param {number} n
 * @param {Point} p
 * @param {Point} q
 * @param {1 | -1} sign
 * @returns {Point[]}
 */
export function polygonOnEdge(n, p, q, sign) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const side = Math.hypot(dx, dy);
  const apothem = side / (2 * Math.tan(Math.PI / n));
  const centre = { x: (p.x + q.x) / 2 - (sign * dy * apothem) / side, y: (p.y + q.y) / 2 + (sign * dx * apothem) / side };
  const r = circumradius(n, side);
  const startP = Math.atan2(p.y - centre.y, p.x - centre.x);
  const startQ = Math.atan2(q.y - centre.y, q.x - centre.x);
  // Step in whichever direction leads from p to q.
  let step = (2 * Math.PI) / n;
  const diff = Math.atan2(Math.sin(startQ - startP), Math.cos(startQ - startP));
  if (diff < 0) step = -step;
  return Array.from({ length: n }, (_, k) => {
    if (k === 0) return { x: p.x, y: p.y };
    if (k === 1) return { x: q.x, y: q.y };
    const angle = startP + step * k;
    return { x: centre.x + r * Math.cos(angle), y: centre.y + r * Math.sin(angle) };
  });
}

/**
 * Which side of the line p→q has fewer of `points` (+1 = left). Ties go left.
 * @param {Point} p
 * @param {Point} q
 * @param {Point[]} points
 * @returns {1 | -1}
 */
export function emptierSide(p, q, points) {
  let left = 0;
  let right = 0;
  for (const s of points) {
    const cross = (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
    if (cross > 1e-6) left++;
    else if (cross < -1e-6) right++;
  }
  return right < left ? -1 : 1;
}

/**
 * Atom indices of a single-ring template in ring order, starting at atom 0; null if the template is
 * not one simple ring.
 * @param {{ atoms: unknown[], bonds: Array<{ a: number, b: number }> }} data
 * @returns {number[] | null}
 */
export function ringOrder(data) {
  /** @type {number[][]} */
  const adjacent = data.atoms.map(() => []);
  for (const b of data.bonds) {
    adjacent[b.a].push(b.b);
    adjacent[b.b].push(b.a);
  }
  if (adjacent.some((list) => list.length !== 2)) return null;
  const order = [0];
  let prev = -1;
  let current = 0;
  while (order.length < data.atoms.length) {
    const next = adjacent[current].find((x) => x !== prev && !order.includes(x));
    if (next === undefined) break;
    order.push(next);
    prev = current;
    current = next;
  }
  return order.length === data.atoms.length ? order : null;
}
