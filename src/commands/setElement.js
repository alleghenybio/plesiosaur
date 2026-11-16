// setElement { atom, element, isotope? }. The old isotope is dropped (it belonged to the old element)
// unless `isotope` is given, e.g. H with isotope 2 for D; the charge stays.

import { atomArg, elementArg, isotopeArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const atom = atomArg(model, cmd.atom);
  const element = elementArg(cmd.element);
  if (atom.element === element && cmd.isotope === undefined) return;
  atom.element = element;
  atom.isotope = isotopeArg(cmd.isotope);
}
