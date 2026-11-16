// import { input }: replace the molecule with pasted or loaded SMILES or molfile text. Unlike the host's
// load(), it's undoable; like it, the new molecule becomes the diff parent (core.js keeps the
// old one for undo). New atoms get fresh IDs. Input RDKit rejects is refused with a generic message
// that never repeats it.

import { addAtomTo, addBondTo, createModel } from '../model/model.js';
import { CommandError } from './errors.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd @param {{ bridge: any }} ctx */
export function apply(model, cmd, ctx) {
  if (typeof cmd.input !== 'string') throw new CommandError('bad-args', 'input must be a string');
  const result = readExact(ctx.bridge, cmd.input);
  if (!result.ok) {
    if (result.code === 'too-large') throw new CommandError('too-large', 'The structure is too large for the editor.');
    if (result.code === 'unsupported') throw new CommandError('unsupported', 'The structure uses features the editor does not support yet.');
    throw new CommandError('parse', 'RDKit could not read the input.');
  }
  model.atoms.clear();
  model.bonds.clear();
  addMolData(model, result.data);
}

/**
 * Read host or user input for load() and import alike. Safety net: the records must rebuild into
 * exactly the molecule RDKit read, stereo included. Some cages and strained rings come out
 * wrong from one layout engine and right from the other, so there is a second try.
 * @param {any} bridge
 * @param {string} input
 * @returns {{ ok: true, data: import('../rdkit/read.js').MolData } | { ok: false, code: string }}
 */
export function readExact(bridge, input) {
  for (const otherLayout of [false, true]) {
    const read = bridge.read(input, { otherLayout });
    if (!read.ok) return otherLayout ? { ok: false, code: 'unsupported' } : read;
    const model = createModel();
    addMolData(model, read.data);
    const check = bridge.check(model);
    if (check.ok && check.smiles === read.smiles) return { ok: true, data: read.data };
  }
  return { ok: false, code: 'unsupported' };
}

/**
 * Add RDKit records to the model with fresh IDs, in RDKit's atom order.
 * @param {import('../model/model.js').Model} model
 * @param {import('../rdkit/read.js').MolData} data
 */
export function addMolData(model, data) {
  const ids = data.atoms.map((a) =>
    addAtomTo(model, { element: a.element, charge: a.charge, isotope: a.isotope, radicals: a.radicals, x: a.x, y: a.y }).id,
  );
  for (const b of data.bonds) addBondTo(model, ids[b.a], ids[b.b], b.order, b.stereo);
}
