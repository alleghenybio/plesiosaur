// The only module that calls RDKit.js. Everything else sees the model.
// Every molecule from `get_mol` is freed in a `finally`.

import { writeMolblock, idNumber, MAX_V2000 } from './molblock.js';
import { atomList, bondList } from '../model/model.js';
import { readMol, readMolMapped } from './read.js';

const REBUILD = JSON.stringify({ removeHs: false });
// Input: RDKit drops the H atoms it can imply, as it already does for SMILES, so a molfile with
// every H written out (PubChem's) reads like the same molecule as SMILES. Isotopes such as D stay.
const READ_INPUT = JSON.stringify({ removeHs: true });

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {import('./read.js').MolData} MolData
 * @typedef {{ code: 'invalid', reason: 'valence' | 'kekulize' | 'other', atom: string | null, message: string }} InvalidError
 * @typedef {{ ok: true, smiles: string, hs: Map<string, number> | null } | { ok: false, error: InvalidError }} CheckResult
 */

/** @param {any} RDKit an initialized RDKit.js module */
export function createBridge(RDKit) {
  /** @type {Map<string, MolData>} */
  const templateCache = new Map();

  /**
   * Run `fn` on a molecule and free it afterwards. Returns `null` when RDKit can't build one.
   * @template T
   * @param {string} text
   * @param {string | undefined} opts
   * @param {(mol: any) => T} fn
   * @returns {T | null}
   */
  function withMol(text, opts, fn) {
    const mol = opts === undefined ? RDKit.get_mol(text) : RDKit.get_mol(text, opts);
    if (!mol) return null;
    try {
      if (typeof mol.is_valid === 'function' && !mol.is_valid()) return null;
      return fn(mol);
    } finally {
      mol.delete();
    }
  }

  /** Give a molecule 2D coordinates with CoordGen, falling back to RDKit's default engine. */
  function layOut(/** @type {any} */ mol) {
    mol.set_new_coords(true);
    const first = readMol(mol);
    if (first.ok || first.code !== 'bad-coords') return first;
    mol.set_new_coords(false);
    return readMol(mol);
  }

  /**
   * Read the editor's own molblock with log capture, so a refusal can name the atom.
   * @param {Model} model
   * @param {{ aromatic?: Set<string>, atomMaps?: boolean, plainDoubles?: Set<string> }} [opts]
   * @param {(mol: any) => any} [fn]
   * @returns {{ ok: true, value: any, atomIds: string[], bondIds: string[], text: string } | { ok: false, error: InvalidError }}
   */
  function build(model, opts, fn) {
    const { text, atomIds, bondIds } = writeMolblock(model, opts);
    const logger = RDKit.set_log_capture('rdApp.*');
    try {
      const result = withMol(text, REBUILD, (mol) => ({ value: fn ? fn(mol) : null }));
      if (result) return { ok: true, value: result.value, atomIds, bondIds, text };
      return { ok: false, error: describe(String(logger?.get_buffer?.() ?? ''), model, atomIds) };
    } finally {
      logger?.delete?.();
    }
  }

  return {
    version: () => String(RDKit.version()),

    /**
     * Read host or user input. Never passes RDKit's messages on: parse errors echo the input.
     * @param {string} input SMILES or molfile text
     * @param {{ otherLayout?: boolean }} [opts] lay out with RDKit's other engine (a second try)
     * @returns {{ ok: true, data: MolData, smiles: string } | { ok: false, code: string }}
     */
    read(input, opts = {}) {
      const empty = { atoms: [], bonds: [], wedgesDropped: false };
      if (input.trim() === '') return { ok: true, data: empty, smiles: '' };
      const result = withMol(input, READ_INPUT, (mol) => {
        const smiles = String(mol.get_smiles());
        if (smiles === '') return { read: /** @type {const} */ ({ ok: true, data: empty }), smiles };
        const given = mol.has_coords() ? readMol(mol, { inputWedges: true }) : null;
        if (given && (given.ok || given.code !== 'bad-coords')) return { read: given, smiles };
        if (opts.otherLayout) {
          mol.set_new_coords(false);
          return { read: readMol(mol), smiles };
        }
        return { read: layOut(mol), smiles };
      });
      if (!result) return { ok: false, code: 'parse' };
      const { read, smiles } = result;
      if (!read.ok) return read;
      if (read.data.atoms.length > MAX_V2000) return { ok: false, code: 'too-large' };
      return { ok: true, data: read.data, smiles };
    },

    /**
     * Read a host's mapped molecule (molfile or SMILES) for `proposeStructure`: RDKit's records, with
     * RDKit's own wedges for its own layout, and each atom's atom-map number. Never passes
     * RDKit's messages on.
     * @param {string} input
     * @returns {{ ok: true, data: MolData, maps: number[] } | { ok: false, code: string }}
     */
    readMapped(input) {
      const result = withMol(input, undefined, (mol) => {
        if (String(mol.get_smiles()) === '') return /** @type {{ ok: true, data: MolData, maps: number[] }} */ ({ ok: true, data: { atoms: [], bonds: [], wedgesDropped: false }, maps: [] });
        if (!mol.has_coords()) mol.set_new_coords(true);
        return readMolMapped(mol);
      });
      if (!result) return { ok: false, code: 'parse' };
      if (result.ok && result.data.atoms.length > MAX_V2000) return { ok: false, code: 'too-large' };
      return result;
    },

    /**
     * Is the model a molecule RDKit's sanitization accepts? `details` adds implicit H counts.
     * @param {Model} model
     * @param {{ details?: boolean }} [opts]
     * @returns {CheckResult}
     */
    check(model, opts = {}) {
      if (model.atoms.size > MAX_V2000) {
        return { ok: false, error: { code: 'invalid', reason: 'other', atom: null, message: 'Too many atoms.' } };
      }
      const r = build(model, undefined, (mol) => ({
        smiles: mol.get_smiles(),
        hs: opts.details ? hydrogenCounts(mol) : null,
      }));
      if (!r.ok) return { ok: false, error: /** @type {InvalidError} */ (r.error) };
      const { smiles, hs } = r.value;
      return { ok: true, smiles, hs: hs && new Map(r.atomIds.map((id, i) => [id, hs[i]])) };
    },

    /**
     * RDKit's view of every stereocentre and E/Z double bond, by stable ID. `tag` is the
     * centre's handedness relative to its bonds in ID order; `cip` is R or S. A double bond's `label` is
     * E or Z; `refs[i]` is the neighbour of `ends[i]` that the label is measured from. Null if RDKit rejects the
     * model. Read from RDKit's JSON, never from chemistry text.
     * @param {Model} model
     * @returns {{ atoms: Map<string, { tag: string, cip: string | null }>, bonds: Map<string, { label: string, ends: string[], refs: string[] }> } | null}
     */
    stereo(model) {
      const r = build(model, undefined, (mol) => mol.get_json());
      if (!r.ok) return null;
      let json;
      try {
        json = JSON.parse(/** @type {string} */ (r.value));
      } catch {
        return null; // NaN coordinates, as in read.js
      }
      const m = json.molecules[0];
      const cipCodes = new Map(m.extensions?.find((/** @type {any} */ e) => e.cipCodes)?.cipCodes ?? []);
      /** @type {Map<string, { tag: string, cip: string | null }>} */
      const atoms = new Map();
      (m.atoms ?? []).forEach((/** @type {any} */ a, /** @type {number} */ i) => {
        const tag = a.stereo ?? json.defaults.atom.stereo;
        if (tag === 'cw' || tag === 'ccw') atoms.set(r.atomIds[i], { tag, cip: /** @type {string | undefined} */ (cipCodes.get(i)) ?? null });
      });
      /** @type {Map<string, { label: string, ends: string[], refs: string[] }>} */
      const bonds = new Map();
      (m.bonds ?? []).forEach((/** @type {any} */ b, /** @type {number} */ i) => {
        const stereo = b.stereo ?? json.defaults.bond.stereo;
        if (stereo !== 'cis' && stereo !== 'trans') return;
        bonds.set(r.bondIds[i], {
          label: stereo === 'cis' ? 'Z' : 'E',
          ends: b.atoms.map((/** @type {number} */ k) => r.atomIds[k]),
          refs: (b.stereoAtoms ?? []).map((/** @type {number} */ k) => r.atomIds[k]),
        });
      });
      return { atoms, bonds };
    },

    /**
     * The model as V2000 molfile text, or null if RDKit rejects it. With `atomMaps`, each atom's ID
     * number is its atom-map number; null if one doesn't fit V2000's three digits.
     * @param {Model} model
     * @param {{ atomMaps?: boolean }} [opts]
     */
    molblock(model, opts = {}) {
      if (opts.atomMaps && [...model.atoms.keys()].some((id) => idNumber(id) > MAX_V2000)) return null;
      const r = build(model, { atomMaps: Boolean(opts.atomMaps) });
      return r.ok ? r.text : null;
    },

    /**
     * New RDKit coordinates for the whole molecule (`cleanUp`). Wedges are re-chosen by RDKit to fit
     * the new layout. Returns records in ID order, or null if RDKit rejects the model.
     * @param {Model} model
     */
    relayout(model) {
      const r = build(model, undefined, (mol) => layOut(mol));
      if (!r.ok || !r.value.ok) return null;
      return { data: /** @type {MolData} */ (r.value.data), atomIds: r.atomIds };
    },

    /**
     * Let RDKit choose single and double bonds for `bonds`, written as aromatic. Returns RDKit's
     * Kekulé orders for every bond (by ID) and its canonical SMILES, or null if it can't kekulize.
     * @param {Model} model
     * @param {Set<string>} bonds
     */
    kekulize(model, bonds) {
      const r = build(model, { aromatic: bonds }, (mol) => ({ read: readMol(mol), smiles: mol.get_smiles() }));
      if (!r.ok || !r.value.read.ok) return null;
      const data = /** @type {MolData} */ (r.value.read.data);
      /** @type {Map<string, number>} */
      const orders = new Map(r.bondIds.map((id, i) => [id, data.bonds[i].order]));
      /** @type {Map<string, number>} */
      const hs = new Map(r.atomIds.map((id, i) => [id, data.atoms[i].hs]));
      return { orders, hs, smiles: /** @type {string} */ (r.value.smiles) };
    },

    /**
     * A template SMILES (with `*` for the attachment point) laid out by RDKit. Cached: templates are
     * fixed strings from the editor's own table.
     * @param {string} smiles
     * @returns {MolData | null}
     */
    template(smiles) {
      const cached = templateCache.get(smiles);
      if (cached) return cached;
      const result = withMol(smiles, undefined, (mol) => layOut(mol));
      if (!result || !result.ok) return null;
      templateCache.set(smiles, result.data);
      return result.data;
    },

    /**
     * The double bonds marked 'either' that could be E or Z, as RDKit sees it: written without the
     * mark, those get cis/trans from the coordinates. Null if RDKit rejects the model.
     * @param {Model} model
     * @returns {Set<string> | null}
     */
    unknownEZ(model) {
      const either = new Set(bondList(model).filter((b) => b.order === 2 && b.stereo === 'either').map((b) => b.id));
      if (!either.size) return new Set();
      const probe = build(model, { plainDoubles: either }, (mol) => JSON.parse(mol.get_json()));
      if (!probe.ok) return null;
      const json = /** @type {any} */ (probe.value);
      const db = json.defaults.bond;
      const bonds = json.molecules[0].bonds ?? [];
      return new Set(probe.bondIds.filter((id, i) => either.has(id) && ['cis', 'trans'].includes(bonds[i]?.stereo ?? db.stereo)));
    },

    /**
     * RDKit's SVG drawing of the model. `highlight` names atoms and bonds by ID; the bridge turns them
     * into RDKit indices. Returns null if RDKit rejects the model.
     * @param {Model} model
     * @param {Record<string, unknown>} options RDKit drawing options (no highlight keys)
     * @param {{ atoms?: Map<string, number[]>, bonds?: Map<string, number[]>, radius?: number }} [highlight] colour per ID
     */
    svg(model, options, highlight) {
      const atomIndex = new Map(atomList(model).map((a, i) => [a.id, i]));
      const bondIndex = new Map(bondList(model).map((b, i) => [b.id, i]));
      /** @type {Record<string, unknown>} */
      const opts = { ...options };
      if (highlight?.atoms?.size || highlight?.bonds?.size) {
        const atoms = [...(highlight.atoms ?? [])].filter(([id]) => atomIndex.has(id));
        const bonds = [...(highlight.bonds ?? [])].filter(([id]) => bondIndex.has(id));
        opts.atoms = atoms.map(([id]) => atomIndex.get(id));
        opts.bonds = bonds.map(([id]) => bondIndex.get(id));
        opts.highlightAtomColors = Object.fromEntries(atoms.map(([id, c]) => [atomIndex.get(id), c]));
        opts.highlightBondColors = Object.fromEntries(bonds.map(([id, c]) => [bondIndex.get(id), c]));
        if (highlight.radius) opts.highlightAtomRadii = Object.fromEntries(atoms.map(([id]) => [atomIndex.get(id), highlight.radius]));
      }
      // The drawing uses the model's own wedges (useMolBlockWedging), so an 'either' mark on a
      // double bond that can't be E/Z (C=O, a ring C=C) would draw as unknown E/Z. RDKit says which can:
      // written plain, those get cis/trans from the coordinates; the rest are drawn plain.
      const canBeEZ = this.unknownEZ(model);
      const plainDoubles = canBeEZ
        ? new Set(bondList(model).filter((b) => b.order === 2 && b.stereo === 'either' && !canBeEZ.has(b.id)).map((b) => b.id))
        : undefined;
      const r = build(model, { plainDoubles }, (mol) => String(mol.get_svg_with_highlights(JSON.stringify(opts))));
      return r.ok ? /** @type {string} */ (r.value) : null;
    },

    /**
     * Molecular formula (Hill order) and average molecular weight, from RDKit's own counts.
     * @param {Model} model
     */
    formula(model) {
      if (model.atoms.size === 0) return { formula: '', mw: 0 };
      const r = build(model, undefined, (mol) => ({
        read: readMol(mol),
        mw: Number(JSON.parse(mol.get_descriptors()).amw),
      }));
      if (!r.ok || !r.value.read.ok) return null;
      return { formula: hill(/** @type {MolData} */ (r.value.read.data)), mw: r.value.mw };
    },
  };
}

/** @param {any} mol @returns {number[]} implicit H count per atom, in RDKit order */
function hydrogenCounts(mol) {
  const json = JSON.parse(mol.get_json());
  const d = json.defaults.atom.impHs;
  return json.molecules[0].atoms.map((/** @type {any} */ a) => a.impHs ?? d);
}

/**
 * Turn RDKit's captured message into a refusal that names a stable ID. The text comes from the
 * editor's own molblock, so it can't echo user input.
 * @param {string} log
 * @param {Model} model
 * @param {string[]} atomIds RDKit index → stable ID
 * @returns {InvalidError}
 */
function describe(log, model, atomIds) {
  const index = /atom #\s*(\d+)/i.exec(log)?.[1] ?? /Unkekulized atoms:\s*(\d+)/i.exec(log)?.[1];
  const atom = index === undefined ? null : (atomIds[Number(index)] ?? null);
  const element = atom ? model.atoms.get(atom)?.element : null;
  if (/valence/i.test(log)) {
    return { code: 'invalid', reason: 'valence', atom, message: `Too many bonds at ${element ?? 'an atom'} for RDKit's valence rules.` };
  }
  if (/kekulize/i.test(log)) {
    return { code: 'invalid', reason: 'kekulize', atom, message: 'RDKit cannot assign this ring a valid pattern of double bonds.' };
  }
  return { code: 'invalid', reason: 'other', atom, message: 'RDKit sanitization rejects this structure.' };
}

/** @param {MolData} data */
function hill(data) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  const add = (/** @type {string} */ el, /** @type {number} */ n) => counts.set(el, (counts.get(el) ?? 0) + n);
  let charge = 0;
  for (const a of data.atoms) {
    add(a.element, 1);
    if (a.hs) add('H', a.hs);
    charge += a.charge;
  }
  const part = (/** @type {string} */ el) => {
    const n = counts.get(el) ?? 0;
    counts.delete(el);
    return n ? el + (n > 1 ? n : '') : '';
  };
  const hasCarbon = counts.has('C');
  const head = hasCarbon ? part('C') + part('H') : '';
  const rest = [...counts.keys()].sort().map(part).join('');
  const sign = charge === 0 ? '' : (Math.abs(charge) > 1 ? Math.abs(charge) : '') + (charge > 0 ? '+' : '−');
  return head + rest + sign;
}
