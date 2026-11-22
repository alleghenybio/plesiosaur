// attachAtom { to, element, order = 1, x?, y?, isotope? }: a new atom bonded to `to`. Without x and y it goes in
// the emptiest direction, turned if the new bond would cross another or the atom land close to
// one; with them (a drawn bond, after snapping) it goes exactly there.

import { addAtomTo, addBondTo } from '../model/model.js';
import { bondLength, directionsToTry, clearest } from '../geometry/placement.js';
import { atomArg, elementArg, isotopeArg, orderArg, numberArg } from './args.js';

/** @typedef {{ x: number, y: number }} Point */

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const to = atomArg(model, cmd.to, 'to');
  const element = elementArg(cmd.element);
  const order = orderArg(cmd.order ?? 1);
  const isotope = isotopeArg(cmd.isotope);
  let x;
  let y;
  if (cmd.x !== undefined || cmd.y !== undefined) {
    x = numberArg(cmd.x, 'x');
    y = numberArg(cmd.y, 'y');
  } else {
    const length = bondLength(model);
    const spots = directionsToTry(model, to.id, length).map((angle) => {
      const point = { x: to.x + length * Math.cos(angle), y: to.y + length * Math.sin(angle) };
      return { points: [point], bonds: /** @type {Array<[Point, Point]>} */ ([[to, point]]), value: point };
    });
    ({ x, y } = clearest(model, spots, length, new Set([to.id])));
  }
  const atom = addAtomTo(model, { element, isotope, x, y });
  addBondTo(model, to.id, atom.id, order);
}
