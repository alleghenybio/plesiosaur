// A host's mapped molecule → editor commands, for proposeStructure. Atom-map number
// n is atom `an`; unmapped atoms are additions; IDs the molecule lacks are removals. Matching is by
// ID only: no structure search, so symmetric molecules never swap sides.

import { atomList, bondBetween, bondList } from '../model/model.js';
import { bondLength, medianBondOf } from '../geometry/placement.js';
import { fitTransform } from '../geometry/ghosts.js';

/**
 * How much of the host's stereo to copy. 0: none (surviving wedges stay, new bonds are plain);
 * 1: on bonds that are new, changed, or touch a new atom; 2: on every bond.
 * @typedef {0 | 1 | 2} StereoLevel
 */

/**
 * @param {import('../model/model.js').Model} model the current molecule
 * @param {import('../rdkit/read.js').MolData} data the host's molecule as RDKit read it
 * @param {number[]} maps atom-map number per atom of `data` (0 = unmapped)
 * @param {StereoLevel} level
 * @returns {{ ok: true, commands: object[] } | { ok: false, code: 'bad-map' | 'unsupported', message: string }}
 */
export function structureCommands(model, data, maps, level) {
  const seen = new Set();
  for (const n of maps) {
    if (n === 0) continue;
    if (seen.has(n)) return { ok: false, code: 'bad-map', message: 'Two atoms share an atom-map number.' };
    if (!model.atoms.has(`a${n}`)) return { ok: false, code: 'bad-map', message: 'An atom-map number names no atom in the editor.' };
    seen.add(n);
  }

  // IDs: mapped atoms keep theirs; new atoms get the next ones, in the host's atom order.
  let nextAtom = model.nextAtom;
  const ids = maps.map((n) => (n ? `a${n}` : `a${nextAtom++}`));
  const isNew = maps.map((n) => n === 0);
  // No command sets radicals, so a proposal can't change them.
  if (data.atoms.some((a, i) => a.radicals !== (isNew[i] ? 0 : /** @type {any} */ (model.atoms.get(ids[i])).radicals))) {
    return { ok: false, code: 'unsupported', message: 'Radicals cannot be proposed yet.' };
  }

  // New atoms go where the host drew them, fitted onto the current drawing (rotation, shift and the
  // current bond length; no mirror, which would invert wedges).
  const theirs = medianBondOf(data);
  const scale = theirs > 1e-6 ? bondLength(model) / theirs : 1;
  const scaled = data.atoms.map((a) => ({ x: a.x * scale, y: a.y * scale }));
  // Fit on the kept atoms within two bonds of a new one, so a host drawn in another pose elsewhere
  // (a flipped double bond, a turned ring) doesn't skew where the new atoms land (two atoms fix a
  // rotation); all kept atoms if that leaves fewer.
  const near = nearNew(data, isNew);
  const fitOn = (/** @type {(i: number) => boolean} */ use) =>
    data.atoms.flatMap((_, i) => (isNew[i] || !use(i) ? [] : [{ from: scaled[i], to: /** @type {any} */ (model.atoms.get(ids[i])) }]));
  const local = fitOn((i) => near.has(i));
  const place = fitTransform(local.length >= 2 ? local : fitOn(() => true), { mirror: false });

  /** @type {object[]} */
  const commands = [];
  const kept = new Set(ids.filter((_, i) => !isNew[i]));
  const gone = atomList(model).filter((a) => !kept.has(a.id)).map((a) => a.id);
  if (gone.length) commands.push({ op: 'deleteAtoms', atoms: gone });

  const wanted = new Set(data.bonds.map((b) => key(ids[b.a], ids[b.b])));
  const cut = bondList(model).filter((b) => kept.has(b.a) && kept.has(b.b) && !wanted.has(key(b.a, b.b))).map((b) => b.id);
  if (cut.length) commands.push({ op: 'deleteBonds', bonds: cut });

  data.atoms.forEach((a, i) => {
    if (isNew[i]) return;
    const now = /** @type {import('../model/model.js').Atom} */ (model.atoms.get(ids[i]));
    if (now.element !== a.element || now.isotope !== a.isotope) commands.push({ op: 'setElement', atom: ids[i], element: a.element, isotope: a.isotope });
    if (now.charge !== a.charge) commands.push({ op: 'setCharge', atom: ids[i], charge: a.charge });
  });
  data.atoms.forEach((a, i) => {
    if (!isNew[i]) return;
    const p = place(scaled[i]);
    commands.push({ op: 'addAtom', element: a.element, x: round(p.x), y: round(p.y), ...(a.isotope ? { isotope: a.isotope } : {}) });
    if (a.charge) commands.push({ op: 'setCharge', atom: ids[i], charge: a.charge });
  });

  // Bonds: order changes, then new bonds (their IDs follow on from the model's counter).
  let nextBond = model.nextBond;
  /** @type {Array<{ id: string, rec: import('../rdkit/read.js').BondRecord, fresh: boolean, stereo: string, a: string | null }>} */
  const placed = [];
  for (const rec of data.bonds) {
    const [p, q] = [ids[rec.a], ids[rec.b]];
    const existing = kept.has(p) && kept.has(q) ? bondBetween(model, p, q) : undefined;
    if (existing) {
      const changed = existing.order !== rec.order;
      if (changed) commands.push({ op: 'setBondOrder', bond: existing.id, order: rec.order });
      // setBondOrder drops a stereo flag, so a changed bond starts plain.
      placed.push({ id: existing.id, rec, fresh: changed || isNew[rec.a] || isNew[rec.b], stereo: changed ? 'none' : existing.stereo, a: existing.a });
    } else {
      commands.push({ op: 'addBond', a: p, b: q, order: rec.order });
      placed.push({ id: `b${nextBond++}`, rec, fresh: true, stereo: 'none', a: null });
    }
  }

  if (level > 0) {
    for (const { id, rec, fresh, stereo, a } of placed) {
      if ((level === 1 && !fresh) || rec.order === 3) continue;
      const narrow = ids[rec.a];
      const same = stereo === rec.stereo && (rec.stereo === 'none' || rec.order === 2 || a === narrow);
      if (same) continue;
      if (rec.order === 2) {
        // RDKit reads every double bond without E/Z (C=O included) as 'either', so only an existing
        // known E/Z the host made unknown is copied; a new double bond stays as drawn.
        if (rec.stereo === 'either' && !model.bonds.has(id)) continue;
        commands.push({ op: 'setBondStereo', bond: id, stereo: rec.stereo === 'either' ? 'either' : 'none' });
      } else if (rec.stereo === 'none') {
        commands.push({ op: 'setBondStereo', bond: id, stereo: 'none' });
      } else {
        commands.push({ op: 'setBondStereo', bond: id, stereo: rec.stereo, centre: narrow });
      }
    }
  }
  return { ok: true, commands };
}

/** Indices of atoms within two bonds of a new atom. @param {import('../rdkit/read.js').MolData} data @param {boolean[]} isNew */
function nearNew(data, isNew) {
  /** @type {number[][]} */
  const adj = data.atoms.map(() => []);
  for (const b of data.bonds) {
    adj[b.a].push(b.b);
    adj[b.b].push(b.a);
  }
  let frontier = data.atoms.flatMap((_, i) => (isNew[i] ? [i] : []));
  const out = new Set(frontier);
  for (let step = 0; step < 2; step++) {
    frontier = frontier.flatMap((i) => adj[i]).filter((j) => !out.has(j));
    for (const j of frontier) out.add(j);
  }
  return out;
}

const key = (/** @type {string} */ p, /** @type {string} */ q) => (p < q ? `${p}|${q}` : `${q}|${p}`);
const round = (/** @type {number} */ v) => Math.round(v * 1e4) / 1e4;

