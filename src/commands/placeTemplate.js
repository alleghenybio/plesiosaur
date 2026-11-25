// placeTemplate { template, at }: one command for every template button.
//   at { x, y }  a ring: free, centred on the point. A group: only on a blank canvas, on a new carbon there
//   at { atom }  groups join through `*` with that bond's order; rings join by a new single bond.
//                Optional `angle` (degrees, counter-clockwise from +x) aims the new bond; without
//                it the emptiest direction is used, turned (and a group turned over) if a new
//                bond would cross an old one or a new atom land close to an old one
//   at { bond }  rings fuse onto the bond, on the emptier side
// Templates are read by RDKit (bridge.template); aromatic rings get their double bonds from RDKit too.

import { addAtomTo, addBondTo, bondBetween, atomList } from '../model/model.js';
import { bondLength, crowding, directionsToTry, clearest } from '../geometry/placement.js';
import { polygon, polygonOnEdge, emptierSide, circumradius, ringOrder } from '../geometry/rings.js';
import { findTemplate } from '../templates.js';
import { atomArg, bondArg, numberArg } from './args.js';
import { CommandError } from './errors.js';
import { assignKekule } from './kekule.js';

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {import('../rdkit/read.js').MolData} MolData
 * @typedef {{ x: number, y: number }} Point
 */

/** Existing atoms closer than this (in bond lengths) to a new ring vertex are reused, closing rings. */
const MERGE_DISTANCE = 0.25;

/** @param {Model} model @param {any} cmd @param {{ bridge: any }} ctx */
export function apply(model, cmd, ctx) {
  const template = findTemplate(cmd.template);
  if (!template) throw new CommandError('bad-args', 'template must be a known template key');
  const data = /** @type {MolData | null} */ (ctx.bridge.template(template.smiles));
  if (!data) throw new CommandError('bad-args', 'template could not be read');
  const at = cmd.at;
  if (!at || typeof at !== 'object') throw new CommandError('bad-args', 'at must be { x, y }, { atom } or { bond }');
  const star = data.atoms.findIndex((a) => a.element === '*');
  if (star >= 0) placeGroup(model, data, star, at);
  else placeRing(model, data, at, ctx.bridge);
}

/** @param {Model} model @param {MolData} data @param {number} star @param {any} at */
function placeGroup(model, data, star, at) {
  if (at.atom === undefined) {
    // On a blank canvas a group starts on a new carbon, so OH gives methanol, not water. Once
    // anything is drawn it needs an atom, so a stray click never adds a separate piece.
    if (at.bond !== undefined || model.atoms.size > 0) {
      throw new CommandError('bad-args', 'A group attaches to an atom, not to empty space or a bond.');
    }
    const point = pointArg(at);
    at = { atom: addAtomTo(model, { element: 'C', x: point.x, y: point.y }).id };
  }
  const length = bondLength(model);
  const scale = length / templateBondLength(data);
  const target = atomArg(model, at.atom, 'at.atom');
  const starBond = data.bonds.find((b) => b.a === star || b.b === star);
  if (!starBond) throw new CommandError('bad-args', 'template has no attachment bond');
  const attach = starBond.a === star ? starBond.b : starBond.a;
  const s = data.atoms[star];
  const v = { x: data.atoms[attach].x - s.x, y: data.atoms[attach].y - s.y };
  /** @param {number} angle direction of the new bond @param {1 | -1} mirror */
  const transform = (angle, mirror) => (/** @type {Point} */ p) => {
    // Local frame along the star→attach bond; mirroring flips the perpendicular component.
    const turn = angle - Math.atan2(v.y, v.x);
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const ux = v.x / Math.hypot(v.x, v.y);
    const uy = v.y / Math.hypot(v.x, v.y);
    const along = dx * ux + dy * uy;
    const across = mirror * (-dx * uy + dy * ux);
    const lx = along * ux - across * uy;
    const ly = along * uy + across * ux;
    const c = Math.cos(turn);
    const sn = Math.sin(turn);
    return { x: target.x + scale * (c * lx - sn * ly), y: target.y + scale * (sn * lx + c * ly) };
  };
  const skip = new Set([target.id]);
  const members = data.atoms.filter((_, i) => i !== star);
  /** New bonds of a placement: the join to the target and the group's own bonds. @param {(p: Point) => Point} t */
  const groupBonds = (t) => data.bonds.map((b) => /** @type {[Point, Point]} */ ([
    b.a === star ? target : t(data.atoms[b.a]),
    b.b === star ? target : t(data.atoms[b.b]),
  ]));
  const score = (/** @type {(p: Point) => Point} */ t) => members.reduce((sum, p) => sum + crowding(model, t(p).x, t(p).y, skip), 0);
  // Each direction, with the group turned whichever way round is less crowded first.
  const options = aims(model, target.id, length, at).flatMap((angle) => {
    const plain = transform(angle, 1);
    const mirrored = transform(angle, -1);
    const ordered = score(mirrored) < score(plain) - 1e-9 ? [mirrored, plain] : [plain, mirrored];
    return ordered.map((place) => ({ points: members.map(place), bonds: groupBonds(place), value: place }));
  });
  const ids = addRecords(model, data, clearest(model, options, length, skip), star);
  addBondTo(model, target.id, /** @type {string} */ (ids[attach]), starBond.order);
}

/** @param {Model} model @param {MolData} data @param {any} at @param {any} bridge */
function placeRing(model, data, at, bridge) {
  const ring = ringOrder(data);
  if (!ring) throw new CommandError('bad-args', 'only single-ring templates are supported');
  let cycle = ring;
  const n = cycle.length;
  const before = new Set(model.bonds.keys());
  const length = bondLength(model);
  /** @type {Point[]} */
  let vertices;
  /** @type {(string | null)[]} existing atom for each vertex, or null for a new one */
  const reuse = new Array(n).fill(null);
  /** @type {string | null} */
  let joinTo = null;
  if (at.bond !== undefined) {
    const bond = bondArg(model, at.bond, 'at.bond');
    const p = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(bond.a));
    const q = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(bond.b));
    const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    const near = atomList(model).filter((a) => a.id !== p.id && a.id !== q.id && Math.hypot(a.x - mid.x, a.y - mid.y) < 3 * length);
    vertices = polygonOnEdge(n, p, q, emptierSide(p, q, near));
    // The bond takes the place of the template's first C–C bond, so a heterocycle keeps its heteroatoms.
    const k = cycle.findIndex((i, j) => data.atoms[i].element === 'C' && data.atoms[cycle[(j + 1) % n]].element === 'C');
    if (k > 0) cycle = [...cycle.slice(k), ...cycle.slice(0, k)];
    reuse[0] = p.id;
    reuse[1] = q.id;
  } else if (at.atom !== undefined) {
    const target = atomArg(model, at.atom, 'at.atom');
    const r = circumradius(n, length);
    const options = aims(model, target.id, length, at).map((angle) => {
      const centre = { x: target.x + (length + r) * Math.cos(angle), y: target.y + (length + r) * Math.sin(angle) };
      const points = polygon(n, centre, length, angle + Math.PI);
      /** @type {Array<[Point, Point]>} */
      const bonds = points.map((p, k) => [p, points[(k + 1) % n]]);
      bonds.push([target, points[0]]);
      return { points, bonds, value: points };
    });
    vertices = clearest(model, options, length, new Set([target.id]));
    joinTo = target.id;
  } else {
    vertices = polygon(n, pointArg(at), length, Math.PI / 2);
  }
  for (let k = 0; k < n; k++) {
    if (reuse[k]) continue;
    const v = vertices[k];
    const hit = atomList(model).find((a) => Math.hypot(a.x - v.x, a.y - v.y) < MERGE_DISTANCE * length);
    if (hit && !reuse.includes(hit.id)) reuse[k] = hit.id;
  }
  const ids = vertices.map((v, k) => {
    if (reuse[k]) return /** @type {string} */ (reuse[k]);
    const rec = data.atoms[cycle[k]];
    return addAtomTo(model, { element: rec.element, charge: rec.charge, isotope: rec.isotope, radicals: rec.radicals, x: v.x, y: v.y }).id;
  });
  const ringBonds = new Set();
  /** @type {Map<import('../model/model.js').Bond, 1 | 2 | 3>} shared bonds and the template's order there */
  const shared = new Map();
  let aromatic = false;
  for (let k = 0; k < n; k++) {
    const a = ids[k];
    const b = ids[(k + 1) % n];
    const rec = data.bonds.find((x) => (x.a === cycle[k] && x.b === cycle[(k + 1) % n]) || (x.b === cycle[k] && x.a === cycle[(k + 1) % n]));
    const order = rec?.order ?? 1;
    if (order === 2) aromatic = true;
    const existing = bondBetween(model, a, b);
    if (existing) shared.set(existing, order);
    ringBonds.add(existing ? existing.id : addBondTo(model, a, b, order).id);
  }
  if (joinTo) addBondTo(model, joinTo, ids[0], 1);
  // If RDKit can't kekulize the ring (an aromatic NH, whose H RDKit can't place from bonds alone, or
  // a bond with no room), the template's own double bonds stay. The shared bonds take the template's
  // order too if RDKit accepts that (pyrazole on cyclohexane stays aromatic); otherwise they keep
  // theirs, and dispatch's check refuses the result if RDKit rejects it.
  if (aromatic && !assignKekule(model, ringBonds, bridge, before)) {
    const changed = [...shared].filter(([bond, order]) => bond.order !== order);
    const old = changed.map(([bond]) => bond.order);
    changed.forEach(([bond, order]) => (bond.order = order));
    if (changed.length && !bridge.check(model).ok) changed.forEach(([bond], i) => (bond.order = old[i]));
    else changed.forEach(([bond]) => (bond.stereo = 'none'));
  }
}

/**
 * Add a template's atoms and bonds (all but `skip`) at transformed positions.
 * @param {Model} model
 * @param {MolData} data
 * @param {(p: Point) => Point} place
 * @param {number} skip index of the `*` atom
 * @returns {(string | undefined)[]} new atom ID per template index
 */
function addRecords(model, data, place, skip) {
  /** @type {(string | undefined)[]} */
  const ids = data.atoms.map((rec, i) => {
    if (i === skip) return undefined;
    const p = place(rec);
    return addAtomTo(model, { element: rec.element, charge: rec.charge, isotope: rec.isotope, radicals: rec.radicals, x: p.x, y: p.y }).id;
  });
  for (const b of data.bonds) {
    if (b.a === skip || b.b === skip) continue;
    addBondTo(model, /** @type {string} */ (ids[b.a]), /** @type {string} */ (ids[b.b]), b.order, b.stereo === 'either' ? 'none' : b.stereo);
  }
  return ids;
}

/** Median bond length of a template as RDKit laid it out. @param {MolData} data */
function templateBondLength(data) {
  const lengths = data.bonds
    .map((b) => Math.hypot(data.atoms[b.a].x - data.atoms[b.b].x, data.atoms[b.a].y - data.atoms[b.b].y))
    .filter((d) => d > 1e-6)
    .sort((s, t) => s - t);
  return lengths.length ? lengths[Math.floor(lengths.length / 2)] : 1.5;
}

/** Directions to try for the new bond from an atom, radians: only `at.angle` if given, else the emptiest first. */
function aims(/** @type {Model} */ model, /** @type {string} */ atom, /** @type {number} */ length, /** @type {any} */ at) {
  return at.angle === undefined ? directionsToTry(model, atom, length) : [(numberArg(at.angle, 'at.angle') * Math.PI) / 180];
}

/** @param {any} at @returns {Point} */
function pointArg(at) {
  return { x: numberArg(at.x, 'at.x'), y: numberArg(at.y, 'at.y') };
}
