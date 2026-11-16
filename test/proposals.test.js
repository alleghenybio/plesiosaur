// Proposals: commands previewed on a copy, applied only on accept,
// as one undo step with the same IDs the preview showed.

import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor } from './helpers.js';
import { toState } from '../src/model/state.js';

const MAKE_ACID = [
  { op: 'setElement', atom: 'a3', element: 'O' },
  { op: 'attachAtom', to: 'a2', element: 'O', order: 2 },
];

describe.each(BUILDS)('proposals on %s', (pkg) => {
  it('previews without applying, then accept applies it as one undo step', async () => {
    const { editor, live } = await makeEditor(pkg);
    editor.load('CCC');
    const before = editor.getState();
    const result = editor.propose(MAKE_ACID, { label: 'Make the acid' });
    expect(result.ok).toBe(true);
    expect(result.diff).toEqual({
      added: { atoms: ['a4'], bonds: ['b3'] },
      removed: { atoms: [], bonds: [] },
      changed: [{ atom: 'a3', element: ['C', 'O'] }],
    });
    expect(editor.getState()).toEqual(before);
    expect(editor.canUndo()).toBe(false);
    expect(editor.getProposal()?.label).toBe('Make the acid');
    const shown = toState(/** @type {any} */ (editor.peekProposal()));

    const accepted = editor.accept();
    expect(accepted.ok).toBe(true);
    expect(accepted.created).toEqual({ atoms: ['a4'], bonds: ['b3'] });
    expect(editor.getState()).toEqual(shown);
    expect(editor.getSmiles()).toBe('CC(=O)O');
    expect(editor.getProposal()).toBeNull();
    expect(editor.undo()).toBe(true);
    expect(editor.getState()).toEqual(before);
    expect(editor.canUndo()).toBe(false);
    expect(live()).toBe(0);
  });

  it('reject discards it and changes nothing', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCC');
    const before = editor.getState();
    editor.propose(MAKE_ACID);
    expect(editor.reject()).toBe(true);
    expect(editor.reject()).toBe(false);
    expect(editor.getProposal()).toBeNull();
    expect(editor.getState()).toEqual(before);
    expect(editor.accept().error?.code).toBe('no-proposal');
  });

  it('refuses malformed, invalid and empty proposals without opening one', async () => {
    const { editor, live } = await makeEditor(pkg);
    editor.load('CN(C)C');
    expect(editor.propose([]).error?.code).toBe('bad-args');
    expect(editor.propose(/** @type {any} */ ({ op: 'cleanUp' })).error?.code).toBe('bad-args');
    expect(editor.propose([{ op: 'setElement', atom: 'a99', element: 'N' }]).error?.code).toBe('unknown-atom');
    const invalid = editor.propose([{ op: 'attachAtom', to: 'a2', element: 'C' }]);
    expect(invalid.ok).toBe(false);
    expect(invalid.error?.code).toBe('invalid');
    expect(invalid).not.toHaveProperty('fixes');
    expect(editor.propose([{ op: 'moveAtoms', atoms: ['a1'], dx: 0, dy: 0 }]).error?.code).toBe('no-change');
    expect(editor.getProposal()).toBeNull();
    expect(live()).toBe(0);
  });

  it('a new proposal replaces the open one', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCC');
    editor.propose(MAKE_ACID, { label: 'first' });
    editor.propose([{ op: 'setElement', atom: 'a1', element: 'N' }], { label: 'second' });
    expect(editor.getProposal()?.label).toBe('second');
    editor.accept();
    expect(editor.getSmiles()).toBe('CCN');
  });

  it.each([
    ['dispatch', (/** @type {any} */ e) => e.dispatch({ op: 'setCharge', atom: 'a1', charge: 1 })],
    ['undo', (/** @type {any} */ e) => e.undo()],
    ['redo', (/** @type {any} */ e) => e.redo()],
    ['load', (/** @type {any} */ e) => e.load('CCO')],
    ['clear', (/** @type {any} */ e) => e.clear()],
  ])('any change to the model drops it (%s)', async (_name, act) => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCC');
    editor.dispatch({ op: 'attachAtom', to: 'a1', element: 'C' });
    editor.undo();
    editor.propose(MAKE_ACID);
    act(editor);
    expect(editor.getProposal()).toBeNull();
  });
});

describe.each(BUILDS)('mapped molblocks on %s', (pkg) => {
  /** RDKit's own SMILES of a molblock. @param {any} raw @param {string} mb */
  const smilesOf = (raw, mb) => {
    const mol = raw.get_mol(mb);
    try {
      return mol.get_smiles();
    } finally {
      mol.delete();
    }
  };

  it('writes each atom ID number as its atom-map number, and only when asked', async () => {
    const { editor, raw, live } = await makeEditor(pkg);
    editor.load('CCO');
    editor.dispatch({ op: 'deleteAtoms', atoms: ['a1'] });
    editor.dispatch({ op: 'attachAtom', to: 'a3', element: 'C' });
    const mapped = /** @type {string} */ (editor.getMolblock({ atomMaps: true }));
    expect(smilesOf(raw, mapped)).toBe(smilesOf(raw, '[CH3:2][O:3][CH3:4]'));
    expect(smilesOf(raw, /** @type {string} */ (editor.getMolblock()))).toBe('COC');
    expect(live()).toBe(0);
  });

  it('refuses (null) when an ID number no longer fits V2000', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C');
    for (let i = 0; i < 1000; i++) {
      editor.dispatch({ op: 'attachAtom', to: 'a1', element: 'C' });
      editor.undo();
    }
    editor.dispatch({ op: 'attachAtom', to: 'a1', element: 'O' });
    expect(editor.getMolblock({ atomMaps: true })).toBeNull();
    expect(editor.getMolblock()).not.toBeNull();
  });
});

describe.each(BUILDS)('proposeStructure on %s', (pkg) => {
  it('matches atoms by atom-map number: unmapped atoms are added, missing ones removed', async () => {
    const { editor, raw, live } = await makeEditor(pkg);
    editor.load('CCC(=O)O'); // a1–a5; a5 is the OH oxygen
    const r = editor.proposeStructure('[CH3:1][CH2:2][C:3](=[O:4])N', { label: 'Amide' });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.diff?.added.atoms).toEqual(['a6']);
    expect(r.diff?.removed.atoms).toEqual(['a5']);
    expect(editor.getProposal()?.label).toBe('Amide');
    expect(editor.accept().ok).toBe(true);
    expect(editor.getSmiles()).toBe(raw.get_mol('CCC(N)=O').get_smiles());
    // The new N sits beside the carbon it's bonded to.
    const s = editor.getState();
    const at = (/** @type {string} */ id) => /** @type {any} */ (s.atoms.find((a) => a.id === id));
    expect(Math.hypot(at('a6').x - at('a3').x, at('a6').y - at('a3').y)).toBeLessThan(2.5 * 1.5);
    expect(live()).toBe(0);
  });

  it('reads a mapped molfile, as the plan intends, and keeps a stereocentre the host left alone', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O'); // a1 C, a2 C@, a3 N, a4 C, a5 O, a6 O
    const host = raw.get_mol('[CH3:1][C@H:2]([NH2:3])[C:4](=[O:5])OC');
    const molblock = host.get_molblock();
    host.delete();
    const r = editor.proposeStructure(molblock);
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    editor.accept();
    expect(editor.getSmiles()).toBe(raw.get_mol('C[C@H](N)C(=O)OC').get_smiles());
  });

  it('reproduces a centre the host inverted', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    const r = editor.proposeStructure('[CH3:1][C@@H:2]([NH2:3])[C:4](=[O:5])[OH:6]');
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    editor.accept();
    expect(editor.getSmiles()).toBe(raw.get_mol('C[C@@H](N)C(=O)O').get_smiles());
  });

  it('reproduces a double bond the host flipped', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CC/C=C/CCO'); // a1–a7
    const r = editor.proposeStructure('[CH3:1][CH2:2]/[CH:3]=[CH:4]\\[CH2:5][CH2:6][OH:7]');
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    editor.accept();
    expect(editor.getSmiles()).toBe(raw.get_mol('CC/C=C\\CCO').get_smiles());
  });

  it('reproduces a flipped double bond together with new atoms', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CC/C=C\\CCO');
    const r = editor.proposeStructure('[CH3:1][CH2:2]/[CH:3]=[CH:4]/[CH2:5][CH2:6][O:7]C(=O)C');
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    editor.accept();
    expect(editor.getSmiles()).toBe(raw.get_mol('CC/C=C/CCOC(C)=O').get_smiles());
  });

  it('changes bond orders, elements and charges in place, keeping IDs', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CCCN'); // a1–a4, b1–b3
    const r = editor.proposeStructure('[CH2:1]=[CH:2][CH2:3][NH3+:4]');
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.diff?.added.atoms).toEqual([]);
    expect(r.diff?.changed).toEqual(expect.arrayContaining([{ bond: 'b1', order: [1, 2] }, { atom: 'a4', charge: [0, 1] }]));
    editor.accept();
    expect(editor.getSmiles()).toBe(raw.get_mol('C=CC[NH3+]').get_smiles());
  });

  it('refuses unknown or repeated map numbers, no change, and unreadable input, without leaking it', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCO');
    expect(editor.proposeStructure('[CH3:99]C').error?.code).toBe('bad-map');
    expect(editor.proposeStructure('[CH3:1][CH3:1]').error?.code).toBe('bad-map');
    expect(editor.proposeStructure('[CH3:1][CH2:2][OH:3]').error?.code).toBe('no-change');
    const bad = editor.proposeStructure('C1CC(secret');
    expect(bad.error?.code).toBe('parse');
    expect(JSON.stringify(bad)).not.toContain('secret');
    expect(editor.proposeStructure(42).error?.code).toBe('bad-args');
    expect(editor.getProposal()).toBeNull();
  });
});
