// The one place Plesiosaur reads molfile text: which bonds RDKit drew as
// wedge, hash or wavy, and each atom's atom-map number. Input is only a V2000 molblock RDKit itself
// has just written from a molecule it already built. Per bond line it copies three numbers (the two
// atom numbers and the stereo code); per atom line, one (the atom-map number); nothing else.

/**
 * @typedef {{ a: number, b: number, code: number }} WedgeLine  0-based atom indices; code 1 wedge, 6 hash, 4 wavy
 */

/**
 * @param {string} molblock written by RDKit's `get_molblock()`
 * @param {number} atomCount from RDKit's `get_json()`, for the guardrail check
 * @param {Array<[number, number]>} bondAtoms atom pairs from `get_json()`, same order as the bond block
 * @returns {{ ok: true, lines: WedgeLine[] } | { ok: false, reason: 'v3000' | 'mismatch' }}
 */
export function readWedges(molblock, atomCount, bondAtoms) {
  const lines = molblock.split('\n');
  const counts = lines[3] ?? '';
  if (counts.includes('V3000')) return { ok: false, reason: 'v3000' };
  const nAtoms = Number(counts.slice(0, 3));
  const nBonds = Number(counts.slice(3, 6));
  if (nAtoms !== atomCount || nBonds !== bondAtoms.length) return { ok: false, reason: 'mismatch' };
  /** @type {WedgeLine[]} */
  const out = [];
  for (let k = 0; k < nBonds; k++) {
    const line = lines[4 + nAtoms + k] ?? '';
    const a = Number(line.slice(0, 3)) - 1;
    const b = Number(line.slice(3, 6)) - 1;
    const code = Number(line.slice(9, 12));
    const [ja, jb] = bondAtoms[k];
    const same = (a === ja && b === jb) || (a === jb && b === ja);
    if (!same || !Number.isInteger(code)) return { ok: false, reason: 'mismatch' };
    out.push({ a, b, code });
  }
  return { ok: true, lines: out };
}

/**
 * Atom-map numbers from RDKit's own V2000 output: columns 61–63 of each atom line (0 = unmapped).
 * RDKit.js has no other way to give them.
 * @param {string} molblock written by RDKit's `get_molblock()`
 * @param {number} atomCount from RDKit's `get_json()`, for the guardrail check
 * @returns {{ ok: true, maps: number[] } | { ok: false, reason: 'v3000' | 'mismatch' }}
 */
export function readAtomMaps(molblock, atomCount) {
  const lines = molblock.split('\n');
  const counts = lines[3] ?? '';
  if (counts.includes('V3000')) return { ok: false, reason: 'v3000' };
  if (Number(counts.slice(0, 3)) !== atomCount) return { ok: false, reason: 'mismatch' };
  /** @type {number[]} */
  const maps = [];
  for (let k = 0; k < atomCount; k++) {
    const field = (lines[4 + k] ?? '').slice(60, 63).trim();
    const map = field === '' ? 0 : Number(field);
    if (!Number.isInteger(map) || map < 0) return { ok: false, reason: 'mismatch' };
    maps.push(map);
  }
  return { ok: true, maps };
}
