// Drawing-time snapping, so drawn bonds stay tidy. Model coordinates, angles in radians.

const STEP = Math.PI / 6; // 30°

/**
 * Snap `angle` to 30° steps measured from the first existing bond at the atom, so chains fall into
 * 120° zig-zags; with no bonds, to absolute 30° steps.
 * @param {number} angle
 * @param {number[]} existing angles of the atom's existing bonds
 */
export function snapAngle(angle, existing) {
  const base = existing.length ? existing[0] : 0;
  return base + Math.round((angle - base) / STEP) * STEP;
}

/**
 * Points of a zig-zag carbon chain from `start` toward `end`: bonds of `length`, alternating ±30°
 * about the drag direction (so each bond angle is 120°). The first point is not included.
 * @param {{ x: number, y: number }} start
 * @param {number} angle drag direction
 * @param {number} distance drag length
 * @param {number} length bond length
 * @param {1 | -1} [side] which way the first bond bends
 */
export function chainPoints(start, angle, distance, length, side = 1) {
  const step = length * Math.cos(STEP); // progress along the drag per bond
  const n = Math.max(1, Math.round(distance / step));
  const out = [];
  let p = start;
  for (let k = 0; k < n; k++) {
    const a = angle + (k % 2 === 0 ? side : -side) * STEP;
    p = { x: p.x + length * Math.cos(a), y: p.y + length * Math.sin(a) };
    out.push(p);
  }
  return out;
}
