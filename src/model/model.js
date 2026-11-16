// The editor's model: a plain, chemistry-naive graph with stable IDs.
// Atoms and bonds are always listed in ID order, so Map insertion order never matters.

/**
 * @typedef {string} AtomId  `a1`, `a2` …
 * @typedef {string} BondId  `b1`, `b2` …
 * @typedef {'none' | 'wedge' | 'hash' | 'either'} BondStereo
 * @typedef {{ id: AtomId, element: string, charge: number, isotope: number, radicals: number, x: number, y: number }} Atom
 * @typedef {{ id: BondId, a: AtomId, b: AtomId, order: 1 | 2 | 3, stereo: BondStereo }} Bond
 * @typedef {{ atoms: Map<AtomId, Atom>, bonds: Map<BondId, Bond>, nextAtom: number, nextBond: number }} Model
 */

/** @returns {Model} */
export function createModel() {
  return { atoms: new Map(), bonds: new Map(), nextAtom: 1, nextBond: 1 };
}

/** @param {Model} model @returns {Model} */
export function cloneModel(model) {
  return {
    atoms: new Map([...model.atoms].map(([id, a]) => [id, { ...a }])),
    bonds: new Map([...model.bonds].map(([id, b]) => [id, { ...b }])),
    nextAtom: model.nextAtom,
    nextBond: model.nextBond,
  };
}

/** Integer part of an ID: `a12` → 12. */
export function idNumber(/** @type {string} */ id) {
  return Number(id.slice(1));
}

const byId = (/** @type {{ id: string }} */ p, /** @type {{ id: string }} */ q) => idNumber(p.id) - idNumber(q.id);

/** @param {Model} model @returns {Atom[]} */
export function atomList(model) {
  return [...model.atoms.values()].sort(byId);
}

/** @param {Model} model @returns {Bond[]} */
export function bondList(model) {
  return [...model.bonds.values()].sort(byId);
}

/** Take the next atom ID. IDs are never reused in a session. */
export function takeAtomId(/** @type {Model} */ model) {
  return `a${model.nextAtom++}`;
}

export function takeBondId(/** @type {Model} */ model) {
  return `b${model.nextBond++}`;
}

/**
 * @param {Model} model
 * @param {Partial<Atom> & { element: string, x: number, y: number }} fields
 * @returns {Atom}
 */
export function addAtomTo(model, fields) {
  const atom = { charge: 0, isotope: 0, radicals: 0, ...fields, id: takeAtomId(model) };
  model.atoms.set(atom.id, atom);
  return atom;
}

/**
 * @param {Model} model
 * @param {AtomId} a
 * @param {AtomId} b
 * @param {1 | 2 | 3} order
 * @param {BondStereo} [stereo]
 * @returns {Bond}
 */
export function addBondTo(model, a, b, order, stereo = 'none') {
  const bond = { id: takeBondId(model), a, b, order, stereo };
  model.bonds.set(bond.id, bond);
  return bond;
}

/** Bonds touching `atom`, in ID order. @param {Model} model @param {AtomId} atom */
export function bondsOf(model, atom) {
  return bondList(model).filter((b) => b.a === atom || b.b === atom);
}

/** @param {Bond} bond @param {AtomId} atom */
export function otherEnd(bond, atom) {
  return bond.a === atom ? bond.b : bond.a;
}

/** Neighbour atoms of `atom`, in bond-ID order. @param {Model} model @param {AtomId} atom */
export function neighbours(model, atom) {
  return bondsOf(model, atom).map((b) => /** @type {Atom} */ (model.atoms.get(otherEnd(b, atom))));
}

/** @param {Model} model @param {AtomId} a @param {AtomId} b @returns {Bond | undefined} */
export function bondBetween(model, a, b) {
  for (const bond of model.bonds.values()) {
    if ((bond.a === a && bond.b === b) || (bond.a === b && bond.b === a)) return bond;
  }
  return undefined;
}

/** Remove an atom and every bond touching it. @param {Model} model @param {AtomId} atom */
export function removeAtom(model, atom) {
  for (const b of bondsOf(model, atom)) model.bonds.delete(b.id);
  model.atoms.delete(atom);
}
