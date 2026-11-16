// Keeping stereo unless the user asked to change it, and reporting stereo in the diff.
// RDKit reads stereo from the drawing, so an edit or a move can change it by accident: a new bond
// opposite a wedge mirrors the centre, and dragging an atom across its neighbours does the same. After
// any command that isn't a stereo command, each existing centre is compared with what it was. RDKit
// says which way round every centre is; nothing here reads chemistry text. The one stereo an edit
// may add: E/Z as drawn, on a double bond where the edit first makes E/Z possible.

import { bondList, bondsOf, otherEnd } from '../model/model.js';
import { smallestCycle } from '../model/cycles.js';
import { CommandError } from './errors.js';

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {{ tag: string, neighbours: string[], cip: string | null }} Centre
 * @typedef {{ label: string, ends: string[], refs: string[] }} DoubleBond
 * @typedef {{ atoms: Map<string, Centre>, bonds: Map<string, DoubleBond> }} Stereo
 */

const ON_PURPOSE = new Set(['setBondStereo', 'invertCentre', 'flipDoubleBond', 'import']);
const SWAP = /** @type {const} */ ({ wedge: 'hash', hash: 'wedge' });

/** Does the command change stereo deliberately? Those are left alone. @param {any} cmd @returns {boolean} */
export function changesStereoOnPurpose(cmd) {
  if (cmd?.op === 'batch' && Array.isArray(cmd.commands)) return cmd.commands.some(changesStereoOnPurpose);
  return ON_PURPOSE.has(cmd?.op);
}

/** Neighbours in bond order, RDKit's order for a centre's tag; an implicit H counts last. @param {Model} model @param {string} id */
function neighbourList(model, id) {
  const list = bondList(model)
    .filter((b) => b.a === id || b.b === id)
    .map((b) => otherEnd(b, id));
  return list.length === 3 ? [...list, 'H'] : list;
}

/** @param {Model} model @param {any} bridge @returns {Stereo | null} null if RDKit rejects the model */
function snapshot(model, bridge) {
  if (model.atoms.size === 0) return { atoms: new Map(), bonds: new Map() };
  const read = bridge.stereo(model);
  if (!read) return null;
  /** @type {Map<string, Centre>} */
  const atoms = new Map();
  for (const [id, { tag, cip }] of read.atoms) atoms.set(id, { tag, cip, neighbours: neighbourList(model, id) });
  return { atoms, bonds: read.bonds };
}

/**
 * Do two records of one centre have the same handedness? One neighbour may have been replaced (a new
 * group takes the implicit H's place). Null if they can't be compared.
 * @param {Centre} before
 * @param {Centre} after
 */
function sameHand(before, after) {
  if (before.neighbours.length !== 4 || after.neighbours.length !== 4) return null;
  const added = after.neighbours.filter((n) => !before.neighbours.includes(n));
  const removed = before.neighbours.filter((n) => !after.neighbours.includes(n));
  if (added.length !== removed.length || added.length > 1) return null;
  const order = before.neighbours.map((n) => after.neighbours.indexOf(n === removed[0] ? added[0] : n));
  let swaps = 0;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (order[i] > order[j]) swaps++;
  return (before.tag === after.tag) === (swaps % 2 === 0);
}

/**
 * Is a double bond's real geometry unchanged? Its E/Z label can switch with no geometry change when a
 * neighbour's priority changes, so both records are measured from a neighbour present in both. Null
 * if an end has no such neighbour.
 * @param {DoubleBond} p
 * @param {DoubleBond} q
 * @param {Model} before
 * @param {Model} after
 */
function sameGeometry(p, q, before, after) {
  let flips = 0;
  for (let i = 0; i < 2; i++) {
    const end = p.ends[i];
    const partner = p.ends[1 - i];
    const around = (/** @type {Model} */ m) => bondsOf(m, end).map((b) => otherEnd(b, end)).filter((n) => n !== partner);
    const inAfter = around(after);
    const common = around(before).filter((n) => inAfter.includes(n));
    if (!common.length) return null;
    const ref = common.includes(p.refs[i]) ? p.refs[i] : common[0];
    if (p.refs[i] !== ref) flips++;
    if (q.refs[q.ends.indexOf(end)] !== ref) flips++;
  }
  return (p.label === q.label) === (flips % 2 === 0);
}

/** Same atoms and bonds, only the drawing differs? @param {Model} p @param {Model} q */
function sameStructure(p, q) {
  if (p.atoms.size !== q.atoms.size || p.bonds.size !== q.bonds.size) return false;
  for (const [id, a] of p.atoms) {
    const b = q.atoms.get(id);
    if (!b || a.element !== b.element || a.charge !== b.charge || a.isotope !== b.isotope || a.radicals !== b.radicals) return false;
  }
  for (const [id, a] of p.bonds) {
    const b = q.bonds.get(id);
    if (!b || a.order !== b.order || !((a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a))) return false;
  }
  return true;
}

/** Swap wedge and hash on the bonds whose narrow end is `id`. @param {Model} model @param {string} id */
function invert(model, id) {
  for (const b of bondsOf(model, id)) {
    if (b.a === id && (b.stereo === 'wedge' || b.stereo === 'hash')) b.stereo = SWAP[b.stereo];
  }
}

/**
 * A centre whose wedge went with a deleted group: draw a new wedge, out of a ring if there's a choice
 * (IUPAC 2006 ST-0.2), with the sense that keeps its handedness. Leaves the model alone if RDKit no
 * longer sees a centre there.
 * @param {Model} model
 * @param {string} id
 * @param {Centre} was
 * @param {any} bridge
 */
function restoreWedge(model, id, was, bridge) {
  const plain = bondsOf(model, id).filter((b) => b.order === 1 && b.stereo === 'none');
  const candidates = [...plain.filter((b) => !smallestCycle(model, b.id)), ...plain.filter((b) => smallestCycle(model, b.id))];
  const bond = candidates[0];
  if (!bond) return;
  const original = { a: bond.a, b: bond.b };
  const other = otherEnd(bond, id);
  bond.a = id;
  bond.b = other;
  bond.stereo = 'wedge';
  const centre = snapshot(model, bridge)?.atoms.get(id);
  const same = centre ? sameHand(was, centre) : null;
  if (same === null) {
    bond.a = original.a;
    bond.b = original.b;
    bond.stereo = 'none';
  } else if (!same) {
    bond.stereo = 'hash';
  }
}

/**
 * A double bond that could not be E or Z (in a ring, or with two like groups on an end) carries a
 * meaningless 'unknown' mark from loading. When an edit first makes E/Z possible there, the bond
 * takes the geometry as drawn, as one made in the editor does. Bonds that were already unknown
 * stay unknown. Mutates `work`.
 * @param {Model} base
 * @param {Model} work
 * @param {any} bridge
 */
function drawnGeometry(base, work, bridge) {
  const now = /** @type {Set<string> | null} */ (bridge.unknownEZ(work));
  if (!now?.size) return;
  const was = /** @type {Set<string> | null} */ (bridge.unknownEZ(base));
  if (!was) return;
  for (const id of now) {
    const before = base.bonds.get(id);
    const bond = work.bonds.get(id);
    if (bond && before?.order === 2 && before.stereo === 'either' && !was.has(id)) bond.stereo = 'none';
  }
}

/**
 * Undo any stereo change `work` picked up by accident. Centres are repaired by swapping wedges; a
 * double bond can't be, since E/Z is read from the drawing, so such a change is refused. A double bond
 * with no E/Z that gains one from the new layout is marked unknown. Mutates `work`.
 * @param {Model} base the model before the command
 * @param {Model} work the model after it
 * @param {any} bridge
 */
export function keepStereo(base, work, bridge) {
  const reposed = sameStructure(base, work);
  if (!reposed) drawnGeometry(base, work, bridge);
  if (!reposed && ![...base.bonds.values()].some((b) => b.stereo === 'wedge' || b.stereo === 'hash')) return;
  const was = snapshot(base, bridge);
  const now = snapshot(work, bridge);
  if (!was || !now) return; // RDKit rejects it; the caller's own check refuses it
  let repaired = false;
  for (const [id, centre] of was.atoms) {
    if (!work.atoms.has(id)) continue;
    const current = now.atoms.get(id);
    if (!current) {
      restoreWedge(work, id, centre, bridge);
      repaired = true;
    } else if (sameHand(centre, current) === false) {
      invert(work, id);
      repaired = true;
    }
  }
  if (repaired) {
    const check = snapshot(work, bridge);
    for (const [id, centre] of was.atoms) {
      const current = check?.atoms.get(id);
      if (work.atoms.has(id) && current && sameHand(centre, current) === false) {
        throw new CommandError('stereo-change', 'That would change a stereocentre. Use the Stereo tool to change it on purpose.');
      }
    }
  }
  if (!reposed) return;
  for (const [id, label] of was.bonds) {
    if (now.bonds.get(id)?.label !== label.label) {
      throw new CommandError('stereo-change', 'That would switch a double bond between E and Z. Use the Stereo tool to change it on purpose.');
    }
  }
  for (const id of now.bonds.keys()) {
    const bond = work.bonds.get(id);
    if (bond && !was.bonds.has(id) && bond.order === 2 && bond.stereo === 'none') bond.stereo = 'either';
  }
}

/**
 * Add stereo differences to a diff: `{ atom, stereo: [before, after] }` with R/S, and
 * `{ bond, stereo: [before, after] }` with E/Z; null means none. Mutates and returns `result`.
 * @param {import('../model/diff.js').Diff} result
 * @param {Model} before
 * @param {Model} after
 * @param {any} bridge
 */
export function addStereoChanges(result, before, after, bridge) {
  const was = snapshot(before, bridge);
  const now = snapshot(after, bridge);
  if (!was || !now) return result;
  /** @param {'atom' | 'bond'} kind @param {string} id @param {string | null} from @param {string | null} to */
  const note = (kind, id, from, to) => {
    const entry = result.changed.find((c) => c[kind] === id);
    if (entry) entry.stereo = [from, to];
    else result.changed.push({ [kind]: id, stereo: [from, to] });
  };
  for (const id of new Set([...was.atoms.keys(), ...now.atoms.keys()])) {
    if (!before.atoms.has(id) || !after.atoms.has(id)) continue;
    const p = was.atoms.get(id);
    const q = now.atoms.get(id);
    if (p && q) {
      if (sameHand(p, q) === false) note('atom', id, p.cip, q.cip);
    } else {
      note('atom', id, p?.cip ?? null, q?.cip ?? null);
    }
  }
  for (const id of new Set([...was.bonds.keys(), ...now.bonds.keys()])) {
    if (!before.bonds.has(id) || !after.bonds.has(id)) continue;
    const p = was.bonds.get(id);
    const q = now.bonds.get(id);
    if (p && q) {
      if (sameGeometry(p, q, before, after) === false) note('bond', id, p.label, q.label);
    } else {
      note('bond', id, p?.label ?? null, q?.label ?? null);
    }
  }
  return result;
}
