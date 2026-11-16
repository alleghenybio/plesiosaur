// addAtom { element, x, y, isotope? }: a free-standing atom.

import { addAtomTo } from '../model/model.js';
import { elementArg, isotopeArg, numberArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  addAtomTo(model, { element: elementArg(cmd.element), isotope: isotopeArg(cmd.isotope), x: numberArg(cmd.x, 'x'), y: numberArg(cmd.y, 'y') });
}
