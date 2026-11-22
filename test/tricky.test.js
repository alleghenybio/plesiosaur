// Tricky cases: seeded random editing sessions and edits that are easy to get subtly wrong (2026-11-08).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual as same } from 'node:util';
import { BUILDS, makeEditor, canonical, FIXTURES } from './helpers.js';

/** @type {Array<{ name: string, smiles: string }>} */
const TRICKY = JSON.parse(readFileSync(new URL('./fixtures/tricky.json', import.meta.url), 'utf8'));
const MOLECULES = [...FIXTURES.filter((f) => f.smiles.length <= 150), ...TRICKY];
const NO_CHANGE = { added: { atoms: [], bonds: [] }, removed: { atoms: [], bonds: [] }, changed: [] };
const SLOW = 120_000;

/** Repeatable random numbers (mulberry32). @param {number} seed */
function random(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One random command for the current state. @param {() => number} r @param {any} state */
function randomCommand(r, state) {
  /** @template T @param {T[]} list @returns {T} */
  const pick = (list) => list[Math.floor(r() * list.length)];
  const atom = () => pick(state.atoms).id;
  const bond = () => pick(state.bonds).id;
  const hasBonds = state.bonds.length > 0;
  if (!state.atoms.length) return { op: 'addAtom', element: 'C', x: 0, y: 0 };
  const k = r();
  if (k < 0.12) return { op: 'setElement', atom: atom(), element: pick(['C', 'N', 'O', 'S', 'F', 'Cl', 'P']) };
  if (k < 0.18) return { op: 'setCharge', atom: atom(), charge: pick([-1, 0, 1]) };
  if (k < 0.28 && hasBonds) return { op: 'setBondOrder', bond: bond(), order: pick([1, 2, 3]) };
  if (k < 0.36) return { op: 'attachAtom', to: atom(), element: pick(['C', 'N', 'O', 'F']), order: pick([1, 1, 1, 2]) };
  if (k < 0.46) return { op: 'placeTemplate', template: pick(['Me', 'CF3', 'Ph', 'oxo', 'NO2', 'OH', 'NMe2', 'tBu', 'SO2NH2', 'COOH', 'cPr']), at: { atom: atom() } };
  if (k < 0.54 && hasBonds) return { op: 'placeTemplate', template: pick(['benzene', 'cyclopropane', 'pyridine', 'cyclohexane', 'imidazole', 'thiophene', 'morpholine']), at: { bond: bond() } };
  if (k < 0.65) return { op: 'deleteAtoms', atoms: [atom()] };
  if (k < 0.7 && hasBonds) return { op: 'deleteBonds', bonds: [bond()] };
  if (k < 0.74) return { op: 'addBond', a: atom(), b: atom(), order: 1 };
  if (k < 0.78) return { op: 'invertCentre', atom: atom() };
  if (k < 0.82 && hasBonds) return { op: 'flipDoubleBond', bond: bond() };
  if (k < 0.87 && hasBonds) return { op: 'setBondStereo', bond: bond(), stereo: pick(['wedge', 'hash', 'either', 'none']) };
  if (k < 0.9) return { op: 'rotateAtoms', atoms: [], angle: pick([15, 45, 90, 180, -30]) };
  if (k < 0.93) return { op: 'flipAtoms', atoms: [], axis: pick(['horizontal', 'vertical']) };
  if (k < 0.96) return { op: 'cleanUp' };
  return { op: 'batch', commands: [{ op: 'setElement', atom: atom(), element: 'N' }, { op: 'placeTemplate', template: 'Me', at: { atom: atom() } }] };
}

/** Commands that are allowed to move atoms that already exist. */
const MOVES_ATOMS = new Set(['rotateAtoms', 'flipAtoms', 'moveAtoms', 'cleanUp', 'flipDoubleBond']);

describe.each(BUILDS)('random editing sessions on %s', (pkg) => {
  it(`hold every rule after every edit: ${MOLECULES.length} molecules`, async () => {
    const { editor, live, raw } = await makeEditor(pkg);
    /** @type {string[]} */
    const failures = [];
    for (const [index, molecule] of MOLECULES.entries()) {
      if (!editor.load(molecule.smiles).ok) {
        failures.push(`${molecule.name}: refused on load`);
        continue;
      }
      const r = random(index + 1);
      const states = [editor.getState()];
      for (let step = 0; step < 12; step++) {
        const before = editor.getState();
        const smilesBefore = editor.getSmiles();
        const cmd = randomCommand(r, before);
        const where = `${molecule.name} step ${step} ${JSON.stringify(cmd)}`;
        const result = editor.dispatch(cmd);
        if (live() !== 0) failures.push(`leaked RDKit objects: ${where}`);
        const after = editor.getState();
        if (!result.ok) {
          if (!same(before, after)) failures.push(`refused but changed: ${where}`);
          const fixes = result.fixes ?? [];
          if (fixes.length) {
            // IDs are never rewound, so only one of the offered fixes can be tried per refusal.
            const fix = fixes[Math.floor(r() * fixes.length)];
            const applied = editor.dispatch(fix.command);
            if (!applied.ok) failures.push(`offered fix refused: ${where}`);
            else if (!same(editor.getState(), before)) {
              editor.undo();
              if (!same(editor.getState(), before)) failures.push(`undoing a fix changed the molecule: ${where}`);
            }
          }
          continue;
        }
        if (same(before, after)) continue;
        states.push(after);
        const smiles = editor.getSmiles();
        if (smiles === null) {
          failures.push(`accepted an invalid molecule: ${where}`);
          break;
        }
        if (after.atoms.some((a) => !Number.isFinite(a.x) || !Number.isFinite(a.y))) failures.push(`bad coordinates: ${where}`);
        if ((cmd.op === 'rotateAtoms' || cmd.op === 'flipAtoms') && smiles !== smilesBefore) failures.push(`reorienting changed the molecule: ${where}`);
        if (!MOVES_ATOMS.has(cmd.op)) {
          const old = new Map(before.atoms.map((a) => [a.id, a]));
          for (const a of after.atoms) {
            const prior = old.get(a.id);
            if (prior && (prior.x !== a.x || prior.y !== a.y)) {
              failures.push(`moved an atom it didn't touch: ${where}`);
              break;
            }
          }
        }
        if (after.atoms.length && canonical(raw, /** @type {string} */ (editor.getMolblock())) !== smiles) failures.push(`molfile export differs: ${where}`);
      }
      for (let k = states.length - 2; k >= 0; k--) {
        editor.undo();
        if (!same(editor.getState(), states[k])) {
          failures.push(`undo differs: ${molecule.name} at ${k}`);
          break;
        }
      }
      for (let k = 1; k < states.length; k++) {
        editor.redo();
        if (!same(editor.getState(), states[k])) {
          failures.push(`redo differs: ${molecule.name} at ${k}`);
          break;
        }
      }
    }
    expect(failures).toEqual([]);
    expect(live()).toBe(0);
  }, SLOW);

  it('leaves no RDKit objects behind after 500 consecutive edits (v0.1 acceptance)', async () => {
    const { editor, live } = await makeEditor(pkg);
    const fx = /** @type {{ smiles: string }} */ (FIXTURES.find((f) => f.name === 'imatinib'));
    editor.load(fx.smiles);
    const r = random(500);
    let applied = 0;
    while (applied < 500) {
      const state = editor.getState();
      if (state.atoms.length < 6) editor.load(fx.smiles);
      if (editor.dispatch(randomCommand(r, editor.getState())).ok) applied++;
      expect(live()).toBe(0);
    }
  }, SLOW);
});

describe.each(BUILDS)('edits that are easy to get subtly wrong on %s', (pkg) => {
  it('adding a group next to the wedged bond keeps the configuration', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'F', order: 1 }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, 'C[C@](F)(N)C(=O)O'));
  });

  it('changing one atom in a fused aromatic reports one change and no bond changes', async () => {
    const { editor } = await makeEditor(pkg);
    for (const smiles of ['c1ccc2ccccc2c1', 'c1ccc2ncccc2c1', 'c1ccc2cccc2cc1', 'c1ccc2[nH]ccc2c1']) {
      editor.load(smiles);
      for (const atom of editor.getState().atoms.filter((a) => a.element === 'C')) {
        editor.load(smiles);
        if (!editor.dispatch({ op: 'setElement', atom: atom.id, element: 'N' }).ok) continue;
        expect(editor.getDiff().changed).toEqual([{ atom: atom.id, element: ['C', 'N'] }]);
      }
    }
  });

  it('proposeStructure reproduces an edit made in a second editor, stereo included', async () => {
    const { editor: a } = await makeEditor(pkg);
    const { editor: b } = await makeEditor(pkg);
    const edits = [
      (/** @type {any} */ s) => {
        const atom = s.atoms.find((/** @type {any} */ x) => x.element === 'C');
        return atom && { op: 'setElement', atom: atom.id, element: 'N' };
      },
      (/** @type {any} */ s) => {
        const wedge = s.bonds.find((/** @type {any} */ x) => x.stereo === 'wedge' || x.stereo === 'hash');
        return wedge && { op: 'invertCentre', atom: wedge.a };
      },
      (/** @type {any} */ s) => {
        const double = s.bonds.find((/** @type {any} */ x) => x.order === 2 && x.stereo !== 'either');
        return double && { op: 'flipDoubleBond', bond: double.id };
      },
      (/** @type {any} */ s) => s.atoms.length > 1 && { op: 'deleteAtoms', atoms: [s.atoms[s.atoms.length - 1].id] },
    ];
    /** @type {string[]} */
    const failures = [];
    for (const molecule of MOLECULES.slice(0, 60)) {
      for (const edit of edits) {
        if (!a.load(molecule.smiles).ok || !b.load(molecule.smiles).ok) continue;
        const cmd = edit(a.getState());
        if (!cmd || !a.dispatch(cmd).ok) continue;
        const wanted = a.getSmiles();
        if (wanted === b.getSmiles()) continue;
        const proposed = b.proposeStructure(/** @type {string} */ (a.getMolblock({ atomMaps: true })), { label: 't' });
        if (!proposed.ok) failures.push(`${molecule.name} ${cmd.op}: refused ${proposed.error?.code}`);
        else if (b.accept().ok && b.getSmiles() !== wanted) failures.push(`${molecule.name} ${cmd.op}: wrong molecule`);
      }
    }
    expect(failures).toEqual([]);
  }, SLOW);

  it('Diff does not call an E/Z label change a stereo change when the geometry stayed', async () => {
    const { editor } = await makeEditor(pkg);
    const tamoxifen = /** @type {{ smiles: string }} */ (FIXTURES.find((f) => f.name === 'tamoxifen'));
    editor.load(tamoxifen.smiles);
    for (const atom of editor.getState().atoms.filter((a) => a.element === 'C').slice(0, 10)) {
      editor.load(tamoxifen.smiles);
      if (!editor.dispatch({ op: 'setElement', atom: atom.id, element: 'N' }).ok) continue;
      expect(editor.getDiff().changed).toEqual([{ atom: atom.id, element: ['C', 'N'] }]);
    }
  });

  it('deleting the group that carries the wedge keeps the configuration', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('C[C@](O)(F)C(=O)O');
    const fluorine = /** @type {any} */ (editor.getState().atoms.find((a) => a.element === 'F'));
    const centre = /** @type {any} */ (editor.getState().atoms[1]);
    for (const b of editor.getState().bonds.filter((x) => x.a === centre.id && x.stereo !== 'none')) editor.dispatch({ op: 'setBondStereo', bond: b.id, stereo: 'none' });
    const bond = /** @type {any} */ (editor.getState().bonds.find((b) => b.a === fluorine.id || b.b === fluorine.id));
    editor.dispatch({ op: 'setBondStereo', bond: bond.id, stereo: 'wedge', centre: centre.id });
    // The right answer: the same drawing with that atom as an H, which RDKit then folds away.
    editor.dispatch({ op: 'setElement', atom: fluorine.id, element: 'H' });
    const expected = canonical(raw, canonical(raw, /** @type {string} */ (editor.getMolblock())));
    editor.undo();
    expect(expected).toMatch(/@/);
    editor.dispatch({ op: 'deleteAtoms', atoms: [fluorine.id] });
    expect(editor.getSmiles()).toBe(expected);
  });

  it('a whole-molecule round trip through an undone guard repair is exact', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const start = editor.getState();
    const [, centre, nitrogen] = start.atoms;
    editor.dispatch({ op: 'moveAtoms', atoms: [nitrogen.id], dx: 2 * (centre.x - nitrogen.x), dy: 2 * (centre.y - nitrogen.y) });
    editor.undo();
    expect(editor.getState()).toEqual(start);
  });

  it('never silently drops racemic or relative stereo markings: refused on load', async () => {
    const { editor } = await makeEditor(pkg);
    for (const smiles of ['C[C@H](N)C(=O)O |&1:1|', 'C[C@H](N)C(=O)O |o1:1|']) expect(editor.load(smiles).ok).toBe(false);
  });

  // Each of these was a confirmed bug (2026-11-08).

  it('adding a group opposite the wedged bond keeps the configuration', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('C[C@@H](C1=CC2=C(C=C1)C=C(C=C2)OC)C(=O)O');
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'F', order: 1 }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, 'C[C@@](F)(C1=CC2=C(C=C1)C=C(C=C2)OC)C(=O)O'));
  });

  it('dragging a substituent across its centre does not silently invert it', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const smiles = editor.getSmiles();
    const [, centre, nitrogen] = editor.getState().atoms;
    editor.dispatch({ op: 'moveAtoms', atoms: [nitrogen.id], dx: 2 * (centre.x - nitrogen.x), dy: 2 * (centre.y - nitrogen.y) });
    expect(editor.getSmiles()).toBe(smiles);
  });

  it('dragging a group across a double bond does not silently flip E/Z', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C/C=C/C');
    const smiles = editor.getSmiles();
    const [end, p, q] = editor.getState().atoms;
    const ax = q.x - p.x;
    const ay = q.y - p.y;
    const t = ((end.x - p.x) * ax + (end.y - p.y) * ay) / (ax * ax + ay * ay);
    editor.dispatch({ op: 'moveAtoms', atoms: [end.id], dx: 2 * (p.x + t * ax - end.x), dy: 2 * (p.y + t * ay - end.y) });
    expect(editor.getSmiles()).toBe(smiles);
  });

  it('rotating part of a molecule about a centre keeps the configuration', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const smiles = editor.getSmiles();
    const atoms = editor.getState().atoms;
    editor.dispatch({ op: 'rotateAtoms', atoms: [atoms[3].id, atoms[4].id, atoms[5].id], angle: 180, cx: atoms[1].x, cy: atoms[1].y });
    expect(editor.getSmiles()).toBe(smiles);
  });

  it('flipping part of a molecule keeps the configuration', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const smiles = editor.getSmiles();
    const atoms = editor.getState().atoms;
    editor.dispatch({ op: 'flipAtoms', atoms: [atoms[0].id, atoms[1].id], axis: 'vertical' });
    expect(editor.getSmiles()).toBe(smiles);
  });

  it('Diff reports an inverted stereocentre', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const wedge = editor.getState().bonds.find((b) => b.stereo === 'wedge' || b.stereo === 'hash');
    editor.dispatch({ op: 'invertCentre', atom: /** @type {any} */ (wedge).a });
    expect(editor.getDiff()).not.toEqual(NO_CHANGE);
  });

  it('a proposal that only flips E/Z says so in its diff', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C/C=C/C');
    const double = editor.getState().bonds.find((b) => b.order === 2);
    const proposed = editor.propose([{ op: 'flipDoubleBond', bond: /** @type {any} */ (double).id }], { label: 't' });
    expect(proposed.diff).not.toEqual(NO_CHANGE);
  });

  it('Clean does not invent E/Z for a double bond that had none', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC#CC');
    const triple = editor.getState().bonds.find((b) => b.order === 3);
    editor.dispatch({ op: 'setBondOrder', bond: /** @type {any} */ (triple).id, order: 2 });
    const smiles = editor.getSmiles();
    editor.dispatch({ op: 'cleanUp' });
    expect(editor.getSmiles()).toBe(smiles);
  });

  it('a refused edit never offers a fix that does nothing', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(C)(C)C');
    const before = editor.getState();
    const refused = editor.dispatch({ op: 'setBondOrder', bond: 'b1', order: 2 });
    for (const fix of refused.fixes ?? []) {
      editor.dispatch(fix.command);
      expect(editor.getState()).not.toEqual(before);
    }
  });

  it('a refused racemic marking is not described as too large', async () => {
    const { editor } = await makeEditor(pkg);
    expect(editor.load('C[C@H](N)C(=O)O |&1:1|').error?.code).not.toBe('too-large');
  });

  it('the molfile of an empty canvas loads back', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    editor.clear();
    expect(editor.load(/** @type {string} */ (editor.getMolblock())).ok).toBe(true);
  });
});

describe.each(BUILDS)('2026-11-15 review fixes on %s', (pkg) => {
  /** Smallest distance from an atom the command added to one that was already there, in bond lengths. */
  const gapAfter = (/** @type {any} */ editor, /** @type {object} */ cmd) => {
    const before = editor.getState();
    const old = new Set(before.atoms.map((/** @type {any} */ a) => a.id));
    const at = (/** @type {string} */ id) => before.atoms.find((/** @type {any} */ a) => a.id === id);
    const lengths = before.bonds.map((/** @type {any} */ b) => Math.hypot(at(b.a).x - at(b.b).x, at(b.a).y - at(b.b).y)).sort((/** @type {number} */ p, /** @type {number} */ q) => p - q);
    const length = lengths[lengths.length >> 1];
    expect(editor.dispatch(cmd).ok).toBe(true);
    let gap = Infinity;
    for (const a of editor.getState().atoms) {
      if (old.has(a.id)) continue;
      for (const b of before.atoms) gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y));
    }
    return gap / length;
  };

  it('a pasted molecule gets the same second layout try as a loaded one', async () => {
    const { editor, raw } = await makeEditor(pkg);
    const smiles = 'C1CCC/C=C/CC1'; // trans-cyclooctene: wrong from one layout engine, right from the other
    expect(editor.load(smiles).ok).toBe(true);
    const loaded = editor.getSmiles();
    expect(editor.load('C').ok).toBe(true);
    expect(editor.dispatch({ op: 'import', input: smiles }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(loaded);
    expect(loaded).toBe(canonical(raw, smiles));
  });

  /** How many new bonds cross a bond that was already there. @param {any} before @param {any} after */
  const crossed = (before, after) => {
    const old = new Set(before.bonds.map((/** @type {any} */ b) => b.id));
    const pos = new Map(after.atoms.map((/** @type {any} */ a) => [a.id, a]));
    const side = (/** @type {any} */ p, /** @type {any} */ q, /** @type {any} */ r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    let n = 0;
    for (const nb of after.bonds) {
      if (old.has(nb.id)) continue;
      for (const ob of before.bonds) {
        if ([ob.a, ob.b].includes(nb.a) || [ob.a, ob.b].includes(nb.b)) continue;
        const [p, q, r, t] = [ob.a, ob.b, nb.a, nb.b].map((id) => pos.get(id));
        if (side(p, q, r) * side(p, q, t) < -1e-9 && side(r, t, p) * side(r, t, q) < -1e-9) n++;
      }
    }
    return n;
  };

  it('a click-placed group crosses no bond when another direction is clear', async () => {
    const { editor } = await makeEditor(pkg);
    // Ibuprofen's CH: the first clear-looking direction used to send iPr and Ac across the C–OH bond.
    for (const template of ['iPr', 'Ac']) {
      expect(editor.load('CC(C)Cc1ccc(cc1)C(C)C(=O)O').ok).toBe(true);
      const before = editor.getState();
      expect(gapAfter(editor, { op: 'placeTemplate', template, at: { atom: 'a11' } })).toBeGreaterThan(0.4);
      expect(crossed(before, editor.getState())).toBe(0);
    }
  });

  it('a click-placed group never lands on an existing atom when a nearby direction is free', async () => {
    const { editor } = await makeEditor(pkg);
    // Naproxen's CH already has three neighbours: straight into the widest gap, NHAc's carbonyl
    // carbon lands exactly on the acid's oxygen.
    expect(editor.load('C[C@@H](C1=CC2=C(C=C1)C=C(C=C2)OC)C(=O)O').ok).toBe(true);
    expect(gapAfter(editor, { op: 'placeTemplate', template: 'NHAc', at: { atom: 'a2' } })).toBeGreaterThan(0.2);
    editor.undo();
    // Ibuprofen's CH and an acetyl group: a direction 30° off is completely clear.
    expect(editor.load('CC(C)Cc1ccc(cc1)C(C)C(=O)O').ok).toBe(true);
    expect(gapAfter(editor, { op: 'placeTemplate', template: 'Ac', at: { atom: 'a11' } })).toBeGreaterThan(0.4);
  });

  it('click placement is unchanged where the free direction is already clear, and repeats exactly', async () => {
    const { editor } = await makeEditor(pkg);
    expect(editor.load('CCO').ok).toBe(true);
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' }).ok).toBe(true);
    const first = editor.getState();
    const [c, added] = [first.atoms[1], first.atoms[3]];
    // Middle of the widest gap between the two existing bonds, one bond length out.
    const [p, q] = [first.atoms[0], first.atoms[2]].map((n) => Math.atan2(n.y - c.y, n.x - c.x));
    const away = Math.atan2(-(Math.sin(p) + Math.sin(q)), -(Math.cos(p) + Math.cos(q)));
    expect(Math.atan2(added.y - c.y, added.x - c.x)).toBeCloseTo(away);
    editor.undo();
    editor.redo();
    expect(same(editor.getState(), first)).toBe(true);
  });

  it('single clicks on every atom of the fixtures stack almost nothing and rarely cross a bond', async () => {
    const { editor } = await makeEditor(pkg);
    let stacked = 0;
    let crossing = 0;
    let placed = 0;
    for (const molecule of FIXTURES.filter((f) => f.smiles.length <= 80)) {
      if (!editor.load(molecule.smiles).ok) continue;
      for (const atom of editor.getState().atoms) {
        for (const cmd of [{ op: 'attachAtom', to: atom.id, element: 'C' }, { op: 'placeTemplate', template: 'iPr', at: { atom: atom.id } }, { op: 'placeTemplate', template: 'benzene', at: { atom: atom.id } }]) {
          const before = editor.getState();
          if (!editor.dispatch(cmd).ok) continue;
          placed++;
          const old = new Set(before.atoms.map((/** @type {any} */ a) => a.id));
          const fresh = editor.getState().atoms.filter((/** @type {any} */ a) => !old.has(a.id));
          if (fresh.some((/** @type {any} */ a) => before.atoms.some((/** @type {any} */ b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.15))) stacked++;
          if (crossed(before, editor.getState())) crossing++;
          editor.undo();
        }
      }
    }
    expect(placed).toBeGreaterThan(1000);
    expect(stacked / placed).toBeLessThan(0.005);
    // What still crosses is mostly inside cages and fused small rings, where no direction is clear.
    expect(crossing / placed).toBeLessThan(0.03);
  }, SLOW);
});

describe.each(BUILDS)('E/Z as drawn when an edit first makes it possible, on %s', (pkg) => {
  it('a group added to a loaded vinyl gives the drawn E/Z; undo, redo and Clean keep to it', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C=CCO');
    expect(editor.dispatch({ op: 'placeTemplate', template: 'Me', at: { atom: 'a1' } }).ok).toBe(true);
    const made = editor.getSmiles();
    expect(made).toMatch(/[/\\]/);
    expect(editor.getDiff().changed).toEqual([{ bond: 'b1', stereo: [null, expect.stringMatching(/^[EZ]$/)] }]);
    editor.undo();
    expect(editor.getSmiles()).toBe('C=CCO');
    editor.redo();
    expect(editor.getSmiles()).toBe(made);
    expect(editor.dispatch({ op: 'cleanUp' }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(made);
  });

  it('opening a ring gives its double bonds the geometry they had in the ring', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CCC1=CCCCC1');
    const bond = editor.getState().bonds.find((/** @type {any} */ b) => [b.a, b.b].includes('a7') && [b.a, b.b].includes('a8'));
    expect(editor.dispatch({ op: 'deleteBonds', bonds: [bond.id] }).ok).toBe(true);
    // The two former ring neighbours sat on the same side of the double bond.
    expect(editor.getSmiles()).toBe(canonical(raw, 'C/C(CC)=C\\CCC'));
  });

  it('a double bond loaded with unknown E/Z stays unknown through edits', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC=CC');
    expect(editor.dispatch({ op: 'placeTemplate', template: 'OH', at: { atom: 'a1' } }).ok).toBe(true);
    expect(editor.getSmiles()).not.toMatch(/[/\\]/);
  });

  it('a move or Clean alone never adds E/Z', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC#CC');
    editor.dispatch({ op: 'setBondOrder', bond: 'b2', order: 2 });
    editor.dispatch({ op: 'cleanUp' });
    expect(editor.getSmiles()).not.toMatch(/[/\\]/);
  });
});
