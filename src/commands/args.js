// Argument checks shared by the commands. Each throws a CommandError instead of returning.

import { isElement } from '../model/elements.js';
import { CommandError } from './errors.js';

/** @typedef {import('../model/model.js').Model} Model */

/** @param {Model} model @param {unknown} id @param {string} name */
export function atomArg(model, id, name = 'atom') {
  if (typeof id !== 'string') throw new CommandError('bad-args', `${name} must be an atom ID`);
  const atom = model.atoms.get(id);
  if (!atom) throw new CommandError('unknown-atom', `No atom ${id}`);
  return atom;
}

/** @param {Model} model @param {unknown} id @param {string} name */
export function bondArg(model, id, name = 'bond') {
  if (typeof id !== 'string') throw new CommandError('bad-args', `${name} must be a bond ID`);
  const bond = model.bonds.get(id);
  if (!bond) throw new CommandError('unknown-bond', `No bond ${id}`);
  return bond;
}

/** @param {Model} model @param {unknown} ids @param {string} name */
export function atomListArg(model, ids, name = 'atoms') {
  if (!Array.isArray(ids)) throw new CommandError('bad-args', `${name} must be an array of atom IDs`);
  return [...new Set(ids)].map((id) => atomArg(model, id, name));
}

/** @param {Model} model @param {unknown} ids @param {string} name */
export function bondListArg(model, ids, name = 'bonds') {
  if (!Array.isArray(ids)) throw new CommandError('bad-args', `${name} must be an array of bond IDs`);
  return [...new Set(ids)].map((id) => bondArg(model, id, name));
}

/** @param {unknown} value @param {string} name */
export function elementArg(value, name = 'element') {
  if (!isElement(value)) throw new CommandError('bad-args', `${name} must be an element symbol`);
  return /** @type {string} */ (value);
}

/** Optional mass number; 0 (or absent) means natural abundance. @param {unknown} value */
export function isotopeArg(value, name = 'isotope') {
  return value === undefined ? 0 : intArg(value, name, 0, 300);
}

/** @param {unknown} value @param {string} name @returns {1 | 2 | 3} */
export function orderArg(value, name = 'order') {
  if (value !== 1 && value !== 2 && value !== 3) throw new CommandError('bad-args', `${name} must be 1, 2 or 3`);
  return value;
}

/** @param {unknown} value @param {string} name */
export function numberArg(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new CommandError('bad-args', `${name} must be a number`);
  return value;
}

/** @param {unknown} value @param {string} name @param {number} min @param {number} max */
export function intArg(value, name, min, max) {
  if (!Number.isInteger(value) || /** @type {number} */ (value) < min || /** @type {number} */ (value) > max) {
    throw new CommandError('bad-args', `${name} must be an integer from ${min} to ${max}`);
  }
  return /** @type {number} */ (value);
}
