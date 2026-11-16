// Where RDKit drew each atom (checked in Safari and Chrome to well under a pixel). Model → SVG coordinates:
// X = s·x + tx, Y = −s·y + ty. The scale s is ours (fixedBondLength); the translation is read back
// from RDKit's drawn bond lines: shared end points first, then bond-line fits, then single-bond line
// ends, and for a lone atom the box of its label. This reads drawing geometry, never chemistry.

/** @typedef {[number, number]} Pt */
/** @typedef {{ bond: number, atoms: [number, number], pts: Pt[] }} BondPath */

const median = (/** @type {number[]} */ values) => {
  const sorted = [...values].sort((p, q) => p - q);
  return sorted[sorted.length >> 1];
};

/** @param {string} d @returns {Pt[]} */
function points(d) {
  const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  /** @type {Pt[]} */
  const out = [];
  for (let k = 0; k + 1 < nums.length; k += 2) out.push([nums[k], nums[k + 1]]);
  return out;
}

/** Every bond path in RDKit's SVG. @param {string} svg @returns {BondPath[]} */
export function bondPaths(svg) {
  /** @type {BondPath[]} */
  const out = [];
  for (const m of svg.matchAll(/<path class='bond-(\d+) atom-(\d+) atom-(\d+)[^']*' d='([^']*)'/g)) {
    out.push({ bond: Number(m[1]), atoms: [Number(m[2]), Number(m[3])], pts: points(m[4]) });
  }
  return out;
}

/** Atom indices RDKit drew a label for. @param {string} svg */
export function labeledAtoms(svg) {
  return new Set([...svg.matchAll(/<path class='atom-(\d+)'/g)].map((m) => Number(m[1])));
}

/** End points shared by 2+ bonds whose only common atom is A: atom A is there. @param {BondPath[]} paths */
function anchors(paths) {
  /** @type {Map<string, BondPath[]>} */
  const byPoint = new Map();
  // Wedges are polygons that neighbouring bonds are trimmed to, so only straight lines count.
  for (const p of paths.filter((q) => q.pts.length === 2)) {
    for (const pt of p.pts) {
      const key = pt.join(',');
      if (!byPoint.has(key)) byPoint.set(key, []);
      /** @type {BondPath[]} */ (byPoint.get(key)).push(p);
    }
  }
  /** @type {Map<number, Pt>} */
  const found = new Map();
  for (const [key, ps] of byPoint) {
    if (new Set(ps.map((p) => p.bond)).size < 2) continue;
    const common = ps.map((p) => /** @type {number[]} */ (p.atoms)).reduce((a, b) => a.filter((x) => b.includes(x)));
    if (common.length === 1) found.set(common[0], /** @type {Pt} */ (key.split(',').map(Number)));
  }
  return found;
}

/**
 * Least-squares translation from straight single-bond lines (each line lies on its bond's axis).
 * @param {BondPath[]} paths @param {Pt[]} coords @param {number[]} order @param {number} s
 */
function fromLines(paths, coords, order, s) {
  let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0, n = 0;
  for (const p of paths) {
    if (p.pts.length !== 2 || order[p.bond] !== 1) continue;
    const [i, j] = p.atoms;
    const Pi = [s * coords[i][0], -s * coords[i][1]];
    const Pj = [s * coords[j][0], -s * coords[j][1]];
    const dx = Pj[0] - Pi[0], dy = Pj[1] - Pi[1], L = Math.hypot(dx, dy);
    const [A, B] = p.pts;
    const sx = B[0] - A[0], sy = B[1] - A[1], sl = Math.hypot(sx, sy);
    if (L < 1e-6 || sl < 1e-6 || Math.abs((sx * dy - sy * dx) / (sl * L)) > 0.01) continue;
    const nx = -dy / L, ny = dx / L;
    const rhs = nx * (A[0] - Pi[0]) + ny * (A[1] - Pi[1]);
    a11 += nx * nx; a12 += nx * ny; a22 += ny * ny; b1 += nx * rhs; b2 += ny * rhs; n++;
  }
  const det = a11 * a22 - a12 * a12;
  if (n < 2 || Math.abs(det) < 1e-6) return null;
  return { tx: (a22 * b1 - a12 * b2) / det, ty: (a11 * b2 - a12 * b1) / det };
}

/**
 * Straight single bonds: the far end of a bond's line toward an unlabeled atom is that atom's centre.
 * Atoms in `skip` (next to wedge, hash or wavy bonds, which RDKit trims to) are left out.
 * @param {BondPath[]} paths @param {Pt[]} coords @param {number[]} order @param {Set<number>} labeled
 * @param {Set<number>} skip @param {number} s
 */
function lineEnds(paths, coords, order, labeled, skip, s) {
  /** @type {Map<number, BondPath[]>} */
  const byBond = new Map();
  for (const p of paths) {
    if (p.pts.length !== 2 || order[p.bond] !== 1) continue;
    if (!byBond.has(p.bond)) byBond.set(p.bond, []);
    /** @type {BondPath[]} */ (byBond.get(p.bond)).push(p);
  }
  /** @type {Array<{ atom: number, pt: Pt }>} */
  const out = [];
  for (const ps of byBond.values()) {
    const [i, j] = ps[0].atoms;
    const dx = s * (coords[j][0] - coords[i][0]), dy = -s * (coords[j][1] - coords[i][1]);
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    const parallel = ps.every(({ pts: [A, B] }) => {
      const sx = B[0] - A[0], sy = B[1] - A[1], sl = Math.hypot(sx, sy);
      return sl > 1e-6 && Math.abs((sx * dy - sy * dx) / (L * sl)) <= 0.01;
    });
    if (!parallel) continue;
    const ends = ps.flatMap((p) => p.pts).map((pt) => ({ pt, t: (pt[0] * dx + pt[1] * dy) / L }));
    const lo = ends.reduce((a, b) => (b.t < a.t ? b : a));
    const hi = ends.reduce((a, b) => (b.t > a.t ? b : a));
    if (!labeled.has(i) && !skip.has(i)) out.push({ atom: i, pt: lo.pt });
    if (!labeled.has(j) && !skip.has(j)) out.push({ atom: j, pt: hi.pt });
  }
  return out;
}

/** Centre of an atom's label glyphs, from their path coordinates. @param {string} svg @param {number} atom */
function glyphCentre(svg, atom) {
  const pts = [...svg.matchAll(new RegExp(`<path class='atom-${atom}' d='([^']*)'`, 'g'))].flatMap((m) => points(m[1]));
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/**
 * The translation (and, if RDKit had to shrink the drawing, the scale) for one RDKit SVG.
 * @param {string} svg
 * @param {Pt[]} coords model coordinates, in RDKit atom order
 * @param {number[]} order bond orders, in RDKit bond order
 * @param {Set<number>} skip atom indices next to wedge, hash or wavy bonds
 * @param {number} s the scale passed as fixedBondLength
 * @returns {{ tx: number, ty: number, s: number, method: string }}
 */
export function translation(svg, coords, order, skip, s) {
  const paths = bondPaths(svg);
  const found = anchors(paths);
  if (found.size) {
    const fitted = fittedScale(found, coords);
    const scale = fitted && Math.abs(fitted - s) / s > 0.01 ? fitted : s;
    return {
      tx: median([...found].map(([i, [X]]) => X - scale * coords[i][0])),
      ty: median([...found].map(([i, [, Y]]) => Y + scale * coords[i][1])),
      s: scale,
      method: 'anchors',
    };
  }
  const lines = fromLines(paths, coords, order, s);
  if (lines) return { ...lines, s, method: 'bond lines' };
  const ends = lineEnds(paths, coords, order, labeledAtoms(svg), skip, s);
  if (ends.length) {
    return {
      tx: median(ends.map(({ atom, pt }) => pt[0] - s * coords[atom][0])),
      ty: median(ends.map(({ atom, pt }) => pt[1] + s * coords[atom][1])),
      s,
      method: 'line ends',
    };
  }
  for (let i = 0; i < coords.length; i++) {
    const c = glyphCentre(svg, i);
    if (c) return { tx: c[0] - s * coords[i][0], ty: c[1] + s * coords[i][1], s, method: 'label' };
  }
  return { tx: 0, ty: 0, s, method: 'none' };
}

/** Least-squares scale from anchors, to catch RDKit shrinking a drawing that didn't fit. */
function fittedScale(/** @type {Map<number, Pt>} */ found, /** @type {Pt[]} */ coords) {
  const pairs = [...found].map(([i, [X, Y]]) => ({ x: coords[i][0], y: coords[i][1], X, Y }));
  if (pairs.length < 3) return null;
  const n = pairs.length;
  const mx = pairs.reduce((t, p) => t + p.x, 0) / n, my = pairs.reduce((t, p) => t + p.y, 0) / n;
  const MX = pairs.reduce((t, p) => t + p.X, 0) / n, MY = pairs.reduce((t, p) => t + p.Y, 0) / n;
  let num = 0, den = 0;
  for (const p of pairs) {
    num += (p.x - mx) * (p.X - MX) - (p.y - my) * (p.Y - MY);
    den += (p.x - mx) ** 2 + (p.y - my) ** 2;
  }
  return den > 1e-9 ? num / den : null;
}
