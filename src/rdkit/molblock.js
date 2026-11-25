// Model → V2000 molblock writer. Writing is allowed; reading chemistry text by hand is not.
// Atoms and bonds are written in ID order, so RDKit index i is the i-th atom in ID order.

import { atomList, bondList } from '../model/model.js';

export const MAX_V2000 = 999;

/** The integer in a stable ID: `a14` → 14. @param {string} id */
export const idNumber = (id) => Number(id.slice(1));

const STEREO_CODE = { none: 0, wedge: 1, hash: 6 };
const p3 = (/** @type {number} */ n) => String(n).padStart(3);
const f10 = (/** @type {number} */ n) => n.toFixed(4).padStart(10);

/**
 * @param {import('../model/model.js').Model} model
 * @param {{ aromatic?: Set<string>, atomMaps?: boolean, plainDoubles?: Set<string> }} [opts] `aromatic`: bonds to write as
 *   aromatic (type 4), so RDKit kekulizes them. `atomMaps`: each atom's ID number as its atom-map number.
 *   `plainDoubles`: 'either' double bonds to write without the crossed code, for drawing only.
 * @returns {{ text: string, atomIds: string[], bondIds: string[] }}
 */
export function writeMolblock(model, opts = {}) {
  const atoms = atomList(model);
  const bonds = bondList(model);
  const index = new Map(atoms.map((a, i) => [a.id, i + 1]));
  const lines = ['', '  molosaur', '', `${p3(atoms.length)}${p3(bonds.length)}  0  0  0  0  0  0  0  0999 V2000`];
  for (const a of atoms) {
    const map = opts.atomMaps ? idNumber(a.id) : 0;
    lines.push(`${f10(a.x)}${f10(a.y)}${f10(0)} ${a.element.padEnd(3)} 0  0  0  0  0  0  0  0  0${p3(map)}  0  0`);
  }
  for (const b of bonds) {
    const aromatic = opts.aromatic?.has(b.id);
    const type = aromatic ? 4 : b.order;
    // 'either' is a crossed double bond (3) or a wavy single bond (4).
    const code = aromatic || opts.plainDoubles?.has(b.id) ? 0 : b.stereo === 'either' ? (b.order === 2 ? 3 : 4) : STEREO_CODE[b.stereo];
    lines.push(`${p3(/** @type {number} */ (index.get(b.a)))}${p3(/** @type {number} */ (index.get(b.b)))}${p3(type)}${p3(code)}`);
  }
  /** @param {string} tag @param {Array<[number, number]>} list */
  const property = (tag, list) => {
    for (let k = 0; k < list.length; k += 8) {
      const chunk = list.slice(k, k + 8);
      lines.push(`M  ${tag}${p3(chunk.length)}` + chunk.map(([i, v]) => ` ${p3(i)} ${p3(v)}`).join(''));
    }
  };
  const at = (/** @type {string} */ id) => /** @type {number} */ (index.get(id));
  property('CHG', atoms.filter((a) => a.charge).map((a) => [at(a.id), a.charge]));
  property('ISO', atoms.filter((a) => a.isotope).map((a) => [at(a.id), a.isotope]));
  // MDL radical codes: 2 = doublet (one unpaired electron), 3 = triplet.
  property('RAD', atoms.filter((a) => a.radicals).map((a) => [at(a.id), a.radicals === 1 ? 2 : 3]));
  lines.push('M  END');
  return { text: lines.join('\n'), atomIds: atoms.map((a) => a.id), bondIds: bonds.map((b) => b.id) };
}
