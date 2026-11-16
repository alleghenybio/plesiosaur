// Small drawings for the ring buttons, from RDKit's reading of each template: a regular
// polygon in the usual orientation (first heteroatom at the bottom), double bonds with an inner
// line, heteroatoms as coloured letters.

import { ringOrder } from '../geometry/rings.js';

/** @type {Map<string, { svg: string, hetero: boolean } | null>} */
const cache = new Map();

const SIZE = 24;
const RADIUS = 9.5;

/**
 * @param {string} key template key, for the cache
 * @param {import('../rdkit/read.js').MolData | null} data the template as RDKit read it
 * @returns {{ svg: string, hetero: boolean } | null}
 */
export function ringIcon(key, data) {
  if (cache.has(key)) return /** @type {any} */ (cache.get(key));
  const ring = data ? ringOrder(data) : null;
  const icon = data && ring ? draw(data, ring) : null;
  cache.set(key, icon);
  return icon;
}

/** @param {import('../rdkit/read.js').MolData} data @param {number[]} ring atom indices in ring order */
function draw(data, ring) {
  const n = ring.length;
  const first = ring.findIndex((i) => data.atoms[i].element !== 'C');
  // SVG angles (y down): π/2 is the bottom. A heteroatom goes at the bottom vertex; carbocycles
  // point up, except 4- and 8-rings, which sit on a flat edge.
  const step = (2 * Math.PI) / n;
  const start = first >= 0 ? Math.PI / 2 - first * step : -Math.PI / 2 + (n % 4 === 0 ? step / 2 : 0);
  const at = new Map(ring.map((atom, k) => [atom, { x: SIZE / 2 + RADIUS * Math.cos(start + k * step), y: SIZE / 2 + RADIUS * Math.sin(start + k * step) }]));
  const c = { x: SIZE / 2, y: SIZE / 2 };
  const f = (/** @type {number} */ v) => v.toFixed(2);
  const lines = [];
  for (const b of data.bonds) {
    const p = /** @type {{ x: number, y: number }} */ (at.get(b.a));
    const q = /** @type {{ x: number, y: number }} */ (at.get(b.b));
    lines.push(`<line x1="${f(p.x)}" y1="${f(p.y)}" x2="${f(q.x)}" y2="${f(q.y)}"/>`);
    if (b.order === 2) {
      // Inner line: pulled toward the ring centre and shortened at both ends.
      const inner = (/** @type {{ x: number, y: number }} */ s) => ({ x: s.x + 0.28 * (c.x - s.x), y: s.y + 0.28 * (c.y - s.y) });
      const p2 = inner(p);
      const q2 = inner(q);
      const t = 0.15;
      lines.push(`<line x1="${f(p2.x + t * (q2.x - p2.x))}" y1="${f(p2.y + t * (q2.y - p2.y))}" x2="${f(q2.x + t * (p2.x - q2.x))}" y2="${f(q2.y + t * (p2.y - q2.y))}"/>`);
    }
  }
  const labels = ring
    .filter((i) => data.atoms[i].element !== 'C')
    .map((i) => {
      const p = /** @type {{ x: number, y: number }} */ (at.get(i));
      const el = data.atoms[i].element;
      return `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="4.2" class="knock"/><text x="${f(p.x)}" y="${f(p.y)}" class="el-${el}">${el}</text>`;
    })
    .join('');
  const svg = `<svg class="ring-icon" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" aria-hidden="true"><g class="bonds">${lines.join('')}</g>${labels}</svg>`;
  return { svg, hetero: first >= 0 };
}
