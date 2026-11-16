// op name → command module. The command list is the future agent surface: keep names and args stable.

import * as addAtom from './addAtom.js';
import * as attachAtom from './attachAtom.js';
import * as addBond from './addBond.js';
import * as setElement from './setElement.js';
import * as setCharge from './setCharge.js';
import * as setBondOrder from './setBondOrder.js';
import * as deleteAtoms from './deleteAtoms.js';
import * as deleteBonds from './deleteBonds.js';
import * as moveAtoms from './moveAtoms.js';
import * as rotateAtoms from './rotateAtoms.js';
import * as flipAtoms from './flipAtoms.js';
import * as placeTemplate from './placeTemplate.js';
import * as importMolecule from './importMolecule.js';
import * as cleanUp from './cleanUp.js';
import * as setBondStereo from './setBondStereo.js';
import * as invertCentre from './invertCentre.js';
import * as flipDoubleBond from './flipDoubleBond.js';
import * as batch from './batch.js';

/** @type {Record<string, { apply: (model: any, cmd: any, ctx: any) => void }>} */
export const COMMANDS = {
  addAtom,
  attachAtom,
  addBond,
  setElement,
  setCharge,
  setBondOrder,
  deleteAtoms,
  deleteBonds,
  moveAtoms,
  rotateAtoms,
  flipAtoms,
  placeTemplate,
  import: importMolecule,
  cleanUp,
  setBondStereo,
  invertCentre,
  flipDoubleBond,
  batch,
};
