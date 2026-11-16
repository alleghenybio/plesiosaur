// v0.1 stereo rule: every stereocentre survives load, edits, rotation, flips and export.

import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor, FIXTURES } from './helpers.js';

const STEREO = FIXTURES.filter((f) => /@|\/|\\/.test(f.smiles));

describe.each(BUILDS)('stereo safety on %s', (pkg) => {
  it(`keeps the molecule through rotations, flips (with wedge swap) and clean-up: ${STEREO.length} fixtures`, async () => {
    const { editor, live } = await makeEditor(pkg);
    const failures = [];
    for (const fx of STEREO) {
      editor.load(fx.smiles);
      const smiles = editor.getSmiles();
      const steps = [
        { op: 'rotateAtoms', atoms: [], angle: 30 },
        { op: 'flipAtoms', atoms: [], axis: 'horizontal' },
        { op: 'rotateAtoms', atoms: [], angle: 137 },
        { op: 'flipAtoms', atoms: [], axis: 'vertical' },
        { op: 'cleanUp' },
      ];
      for (const cmd of steps) {
        const r = editor.dispatch(cmd);
        if (!r.ok || editor.getSmiles() !== smiles) failures.push(`${fx.name}: ${cmd.op}`);
      }
      const mb = /** @type {string} */ (editor.getMolblock());
      editor.load(mb);
      if (editor.getSmiles() !== smiles) failures.push(`${fx.name}: export`);
    }
    expect(failures).toEqual([]);
    expect(live()).toBe(0);
  });

  it('a flip swaps wedge and hash; two flips make a 180° turn', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const smiles = editor.getSmiles();
    const before = editor.getState().bonds.map((b) => b.stereo);
    editor.dispatch({ op: 'flipAtoms', atoms: [], axis: 'horizontal' });
    const after = editor.getState().bonds.map((b) => b.stereo);
    const swap = { wedge: 'hash', hash: 'wedge' };
    expect(after).toEqual(before.map((s) => swap[/** @type {'wedge'} */ (s)] ?? s));
    expect(before.some((s) => s === 'wedge' || s === 'hash')).toBe(true);
    editor.undo();
    editor.dispatch({
      op: 'batch',
      commands: [{ op: 'flipAtoms', atoms: [], axis: 'horizontal' }, { op: 'flipAtoms', atoms: [], axis: 'vertical' }, { op: 'rotateAtoms', atoms: [], angle: 180 }],
    });
    expect(editor.getSmiles()).toBe(smiles); // two flips = a 180° turn: same molecule
  });

  it('edits away from a stereocentre leave it alone', async () => {
    const { editor } = await makeEditor(pkg);
    const failures = [];
    for (const fx of STEREO) {
      editor.load(fx.smiles);
      const smiles = editor.getSmiles();
      const state = editor.getState();
      const wedged = new Set(state.bonds.filter((b) => b.stereo === 'wedge' || b.stereo === 'hash').flatMap((b) => [b.a, b.b]));
      const degree = (/** @type {string} */ id) => state.bonds.filter((b) => b.a === id || b.b === id).length;
      const target = state.atoms.find((a) => a.element === 'C' && !wedged.has(a.id) && degree(a.id) === 1);
      if (!target) continue;
      const r = editor.dispatch({ op: 'attachAtom', to: target.id, element: 'C' });
      if (!r.ok) continue;
      editor.dispatch({ op: 'deleteAtoms', atoms: r.created?.atoms ?? [] });
      if (editor.getSmiles() !== smiles) failures.push(fx.name);
    }
    expect(failures).toEqual([]);
  });
});

describe.each(BUILDS)('stereo editing on %s', (pkg) => {
  const stereoOf = (/** @type {any} */ editor, /** @type {string} */ id) => editor.getState().bonds.find((/** @type {any} */ b) => b.id === id);

  it('puts the narrow end on the stereocentre, whichever end is named, and wedge vs hash are mirror images', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CC(N)C(=O)O'); // b1 joins the methyl a1 to the stereocentre a2
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'wedge', near: 'a1' }).ok).toBe(true);
    expect(stereoOf(editor, 'b1')).toMatchObject({ a: 'a2', b: 'a1', stereo: 'wedge' });
    const wedge = editor.getSmiles();
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'hash' }).ok).toBe(true);
    const hash = editor.getSmiles();
    expect(wedge).toMatch(/@/);
    expect(hash).toBe(raw.get_mol(wedge).get_smiles().replace('@@', '§').replace('@', '@@').replace('§', '@'));
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'either' }).ok).toBe(true);
    expect(stereoOf(editor, 'b1')).toMatchObject({ a: 'a2', stereo: 'either' });
    expect(editor.getSmiles()).not.toMatch(/@/);
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'none' }).ok).toBe(true);
    expect(editor.getSmiles()).not.toMatch(/@/);
  });

  it('refuses a wedge with no stereocentre at either end, or at a named non-centre', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(N)C(=O)O');
    const before = editor.getState();
    editor.load('CCO');
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'wedge' }).error?.code).toBe('not-stereo');
    editor.load('CC(N)C(=O)O');
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'wedge', centre: 'a1' }).error?.code).toBe('not-stereo');
    expect(editor.getState()).toEqual(before);
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'wedge', centre: 'a9' }).error?.code).toBe('bad-args');
  });

  it('between two stereocentres, `near` picks the narrow end', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(O)C(O)C'); // b3 joins the two centres a2 and a4
    const b3 = stereoOf(editor, 'b3');
    expect([b3.a, b3.b].sort()).toEqual(['a2', 'a4']);
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b3', stereo: 'wedge', near: 'a4' }).ok).toBe(true);
    expect(stereoOf(editor, 'b3').a).toBe('a4');
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b3', stereo: 'wedge', near: 'a2' }).ok).toBe(true);
    expect(stereoOf(editor, 'b3').a).toBe('a2');
  });

  it('invertCentre needs a wedge starting at the atom', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(N)C(=O)O');
    expect(editor.dispatch({ op: 'invertCentre', atom: 'a2' }).error?.code).toBe('not-stereo');
  });

  it('flipDoubleBond keeps stereocentres on the moved side, and refuses rings, unknown E/Z and no E/Z', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('C/C=C/[C@H](O)CC');
    const b = editor.getState().bonds.find((/** @type {any} */ x) => x.order === 2).id;
    expect(editor.dispatch({ op: 'flipDoubleBond', bond: b }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(raw.get_mol('C/C=C\\[C@H](O)CC').get_smiles());
    editor.load('C1=CCCCC1');
    expect(editor.dispatch({ op: 'flipDoubleBond', bond: 'b1' }).error?.code).toBe('not-stereo');
    editor.load('C=CC');
    expect(editor.dispatch({ op: 'flipDoubleBond', bond: 'b1' }).error?.code).toBe('not-stereo');
    editor.load('CC=CC'); // loaded with E/Z unknown
    expect(editor.dispatch({ op: 'flipDoubleBond', bond: 'b2' }).error?.code).toBe('not-stereo');
  });

  it('a double bond with unknown E/Z becomes known as drawn; one with no E/Z refuses "unknown"', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC=CC');
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b2', stereo: 'none' }).ok).toBe(true);
    expect(editor.getSmiles()).toMatch(/[/\\]/);
    editor.load('C=CC'); // loads as 'either'; make it plain first
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'none' }).ok).toBe(true);
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'either' }).error?.code).toBe('not-stereo');
  });
});
