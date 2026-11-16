// RDKit molecule → plain atom and bond records, in RDKit's order.
// Structure, charges, isotopes, radicals, hydrogens and coordinates come from `get_json()`;
// wedges come from RDKit's own molblock (wedges.js).

import { symbolOf } from '../model/elements.js';
import { readWedges, readAtomMaps } from './wedges.js';

/**
 * @typedef {{ element: string, charge: number, isotope: number, radicals: number, x: number, y: number, hs: number }} AtomRecord
 * @typedef {{ a: number, b: number, order: 1 | 2 | 3, stereo: import('../model/model.js').BondStereo }} BondRecord
 * @typedef {{ atoms: AtomRecord[], bonds: BondRecord[], wedgesDropped: boolean }} MolData
 */

/**
 * @param {any} mol an RDKit.js molecule (not freed here)
 * @param {{ inputWedges?: boolean }} [opts] keep the wedges of the molfile RDKit read, instead of
 *   letting RDKit choose new ones. Only valid while the input's own coordinates are kept: RDKit
 *   2025.3.4 re-wedges some cages wrongly, which this avoids.
 * @returns {{ ok: true, data: MolData } | { ok: false, code: 'too-large' | 'bad-coords' | 'unsupported' }}
 */
export function readMol(mol, opts = {}) {
  return readMolWith(mol, opts);
}

/**
 * readMol plus each atom's atom-map number (0 = unmapped), for `proposeStructure`.
 * @param {any} mol an RDKit.js molecule (not freed here)
 * @returns {{ ok: true, data: MolData, maps: number[] } | { ok: false, code: 'too-large' | 'bad-coords' | 'unsupported' | 'bad-map' }}
 */
export function readMolMapped(mol) {
  const read = readMolWith(mol, {});
  if (!read.ok) return read;
  const maps = readAtomMaps(mol.get_molblock(), read.data.atoms.length);
  if (!maps.ok) return { ok: false, code: maps.reason === 'v3000' ? 'too-large' : 'bad-map' };
  return { ok: true, data: read.data, maps: maps.maps };
}

/**
 * @param {any} mol
 * @param {{ inputWedges?: boolean }} opts
 * @returns {{ ok: true, data: MolData } | { ok: false, code: 'too-large' | 'bad-coords' | 'unsupported' }}
 */
function readMolWith(mol, opts) {
  let json;
  try {
    json = JSON.parse(mol.get_json());
  } catch {
    // RDKit writes NaN coordinates as invalid JSON (CoordGen on H2).
    return { ok: false, code: 'bad-coords' };
  }
  const m = json.molecules[0];
  const da = json.defaults.atom;
  const db = json.defaults.bond;
  const coords = m.conformers?.[0]?.coords ?? [];
  /** @type {AtomRecord[]} */
  const atoms = (m.atoms ?? []).map((/** @type {any} */ a, /** @type {number} */ i) => ({
    element: (a.z ?? da.z) === 0 ? '*' : symbolOf(a.z ?? da.z), // '*' only appears in templates
    charge: a.chg ?? da.chg,
    isotope: a.isotope ?? da.isotope,
    radicals: a.nRad ?? da.nRad,
    x: coords[i]?.[0] ?? 0,
    y: coords[i]?.[1] ?? 0,
    hs: a.impHs ?? da.impHs,
  }));
  const jsonBonds = m.bonds ?? [];
  for (const b of jsonBonds) {
    const order = b.bo ?? db.bo;
    // Kekulé output only has 1, 2 and 3; anything else (dative, zero-order) isn't in the v0.1 model.
    if (order !== 1 && order !== 2 && order !== 3) return { ok: false, code: 'unsupported' };
  }
  const molblock = opts.inputWedges ? mol.get_molblock(JSON.stringify({ useMolBlockWedging: true })) : mol.get_molblock();
  const wedges = readWedges(molblock, atoms.length, jsonBonds.map((/** @type {any} */ b) => b.atoms));
  // RDKit also writes V3000 for small molecules with features V2000 can't hold (racemic markings).
  if (!wedges.ok && wedges.reason === 'v3000') return { ok: false, code: atoms.length > 999 ? 'too-large' : 'unsupported' };
  /** @type {BondRecord[]} */
  const bonds = jsonBonds.map((/** @type {any} */ b, /** @type {number} */ i) => {
    let [a, c] = b.atoms;
    const order = b.bo ?? db.bo;
    /** @type {import('../model/model.js').BondStereo} */
    let stereo = 'none';
    const w = wedges.ok ? wedges.lines[i] : null;
    if (w && order === 1 && (w.code === 1 || w.code === 6)) {
      stereo = w.code === 1 ? 'wedge' : 'hash';
      [a, c] = [w.a, w.b]; // narrow end (the stereocentre) first
    } else if (w && order === 1 && w.code === 4) {
      stereo = 'either';
    }
    // Double bonds RDKit didn't mark cis/trans must not gain E/Z from the drawn geometry.
    const bs = b.stereo ?? db.stereo;
    if (order === 2 && bs !== 'cis' && bs !== 'trans') stereo = 'either';
    return { a, b: c, order, stereo };
  });
  return { ok: true, data: { atoms, bonds, wedgesDropped: !wedges.ok } };
}
