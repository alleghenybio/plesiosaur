import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor, canonical } from './helpers.js';

/**
 * Each case: load `start`, dispatch `cmd`, expect `smiles`. Every case is also checked for
 * undo → identical state, redo → identical state, and identical IDs when replayed.
 * `prep` runs first, as setup.
 * @type {Array<{ name: string, start: string, prep?: any, cmd: any, smiles: string, created?: string[] }>}
 */
const CASES = [
  { name: 'addAtom', start: 'CC', cmd: { op: 'addAtom', element: 'O', x: 5, y: 5 }, smiles: 'CC.O', created: ['a3'] },
  { name: 'attachAtom', start: 'CC', cmd: { op: 'attachAtom', to: 'a2', element: 'O' }, smiles: 'CCO', created: ['a3'] },
  { name: 'attachAtom double', start: 'CC', cmd: { op: 'attachAtom', to: 'a2', element: 'O', order: 2 }, smiles: 'CC=O' },
  { name: 'addBond closes a ring', start: 'CCCCCC', cmd: { op: 'addBond', a: 'a1', b: 'a6' }, smiles: 'C1CCCCC1' },
  { name: 'setElement', start: 'c1ccccc1', cmd: { op: 'setElement', atom: 'a1', element: 'N' }, smiles: 'c1ccncc1' },
  { name: 'setElement to D (H with isotope 2)', start: 'CO', cmd: { op: 'setElement', atom: 'a2', element: 'H', isotope: 2 }, smiles: '[2H]C' },
  { name: 'setElement with isotope 0 makes an atom plain', start: '[13CH3]O', cmd: { op: 'setElement', atom: 'a1', element: 'C', isotope: 0 }, smiles: 'CO' },
  { name: 'attachAtom D', start: 'C', cmd: { op: 'attachAtom', to: 'a1', element: 'H', isotope: 2 }, smiles: '[2H]C' },
  { name: 'addAtom with an isotope', start: 'C', cmd: { op: 'addAtom', element: 'C', isotope: 13, x: 4, y: 4 }, smiles: '[13CH4].C' },
  { name: 'setCharge', start: 'CN', cmd: { op: 'setCharge', atom: 'a2', charge: 1 }, smiles: 'C[NH3+]' },
  { name: 'setBondOrder', start: 'CCC', cmd: { op: 'setBondOrder', bond: 'b1', order: 2 }, smiles: 'C=CC' },
  { name: 'deleteAtoms', start: 'CCO', cmd: { op: 'deleteAtoms', atoms: ['a3'] }, smiles: 'CC' },
  { name: 'deleteBonds', start: 'C1CCCCC1', cmd: { op: 'deleteBonds', bonds: ['b6'] }, smiles: 'CCCCCC' },
  { name: 'moveAtoms', start: 'CCO', cmd: { op: 'moveAtoms', atoms: ['a1', 'a2', 'a3'], dx: 1, dy: -2 }, smiles: 'CCO' },
  { name: 'rotateAtoms', start: 'C[C@H](N)C(=O)O', cmd: { op: 'rotateAtoms', atoms: [], angle: 37 }, smiles: 'C[C@H](N)C(=O)O' },
  { name: 'flipAtoms horizontal', start: 'C[C@H](N)C(=O)O', cmd: { op: 'flipAtoms', atoms: [], axis: 'horizontal' }, smiles: 'C[C@H](N)C(=O)O' },
  { name: 'flipAtoms vertical', start: 'C[C@H](N)C(=O)O', cmd: { op: 'flipAtoms', atoms: [], axis: 'vertical' }, smiles: 'C[C@H](N)C(=O)O' },
  { name: 'placeTemplate group on atom', start: 'c1ccccc1', cmd: { op: 'placeTemplate', template: 'Me', at: { atom: 'a1' } }, smiles: 'Cc1ccccc1' },
  { name: 'placeTemplate =O makes a ketone', start: 'C1CCCCC1', cmd: { op: 'placeTemplate', template: 'oxo', at: { atom: 'a1' } }, smiles: 'O=C1CCCCC1' },
  { name: 'placeTemplate phosphate', start: 'CC', cmd: { op: 'placeTemplate', template: 'OPO3H2', at: { atom: 'a2' } }, smiles: 'CCOP(=O)(O)O' },
  { name: 'placeTemplate group on a lone atom', start: 'C', cmd: { op: 'placeTemplate', template: 'OH', at: { atom: 'a1' } }, smiles: 'CO' },
  { name: 'placeTemplate group on a blank canvas', start: '', cmd: { op: 'placeTemplate', template: 'COOH', at: { x: 0, y: 0 } }, smiles: 'CC(=O)O', created: ['a1', 'a2', 'a3', 'a4'] },
  { name: 'placeTemplate benzene fused onto benzene', start: 'c1ccccc1', cmd: { op: 'placeTemplate', template: 'benzene', at: { bond: 'b1' } }, smiles: 'c1ccc2ccccc2c1' },
  { name: 'placeTemplate benzene fused onto cyclohexane', start: 'C1CCCCC1', cmd: { op: 'placeTemplate', template: 'benzene', at: { bond: 'b1' } }, smiles: 'c1ccc2c(c1)CCCC2' },
  { name: 'placeTemplate cyclopentane fused onto benzene', start: 'c1ccccc1', cmd: { op: 'placeTemplate', template: 'cyclopentane', at: { bond: 'b1' } }, smiles: 'c1ccc2c(c1)CCC2' },
  { name: 'placeTemplate ring on a point', start: '', cmd: { op: 'placeTemplate', template: 'benzene', at: { x: 1, y: 2 } }, smiles: 'c1ccccc1' },
  { name: 'placeTemplate ring on an atom', start: 'CC', cmd: { op: 'placeTemplate', template: 'cyclopropane', at: { atom: 'a2' } }, smiles: 'CCC1CC1' },
  { name: 'placeTemplate group aimed with an angle', start: 'CC', cmd: { op: 'placeTemplate', template: 'Et', at: { atom: 'a2', angle: 90 } }, smiles: 'CCCC' },
  { name: 'placeTemplate morpholine on an atom is N-linked', start: 'CC', cmd: { op: 'placeTemplate', template: 'morpholine', at: { atom: 'a2' } }, smiles: 'CCN1CCOCC1' },
  { name: 'placeTemplate pyrazole fused onto cyclohexane stays aromatic', start: 'C1CCCCC1', cmd: { op: 'placeTemplate', template: 'pyrazole', at: { bond: 'b1' } }, smiles: 'c1n[nH]c2c1CCCC2' },
  { name: 'import', start: 'CC', cmd: { op: 'import', input: 'OCO' }, smiles: 'OCO', created: ['a3', 'a4', 'a5'] },
  { name: 'cleanUp', start: 'CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O', prep: { op: 'moveAtoms', atoms: ['a1', 'a2'], dx: 0.7, dy: 0.3 }, cmd: { op: 'cleanUp' }, smiles: 'CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O' },
  { name: 'setBondStereo makes E/Z unknown', start: 'C/C=C/C', cmd: { op: 'setBondStereo', bond: 'b2', stereo: 'either' }, smiles: 'CC=CC' },
  { name: 'flipDoubleBond E → Z', start: 'C/C=C/C', cmd: { op: 'flipDoubleBond', bond: 'b2' }, smiles: 'C/C=C\\C' },
  { name: 'invertCentre', start: 'C[C@H](N)C(=O)O', cmd: { op: 'invertCentre', atom: 'a2' }, smiles: 'C[C@@H](N)C(=O)O' },
  { name: 'setBondStereo wedge', start: 'CC(N)C(=O)O', cmd: { op: 'setBondStereo', bond: 'b1', stereo: 'wedge' }, smiles: 'C[C@H](N)C(=O)O' },
  { name: 'batch', start: 'C', cmd: { op: 'batch', commands: [{ op: 'attachAtom', to: 'a1', element: 'C' }, { op: 'attachAtom', to: 'a2', element: 'O' }] }, smiles: 'CCO' },
];

describe.each(BUILDS)('commands on %s', (pkg) => {
  it.each(CASES)('$name: applies, undoes, redoes and replays', async ({ start, prep, cmd, smiles, created }) => {
    const { editor, raw, live } = await makeEditor(pkg);
    expect(editor.load(start).ok).toBe(true);
    if (prep) expect(editor.dispatch(prep).ok).toBe(true);
    const before = editor.getState();
    const result = editor.dispatch(cmd);
    expect(result.ok, JSON.stringify(result.error)).toBe(true);
    if (created) expect(result.created?.atoms).toEqual(created);
    expect(editor.getSmiles()).toBe(canonical(raw, smiles));
    const after = editor.getState();

    expect(editor.undo()).toBe(true);
    expect(editor.getState()).toEqual(before);
    expect(editor.redo()).toBe(true);
    expect(editor.getState()).toEqual(after);

    const { editor: again } = await makeEditor(pkg);
    again.load(start);
    if (prep) again.dispatch(prep);
    again.dispatch(cmd);
    expect(again.getState()).toEqual(after);
    expect(live()).toBe(0);
  });
});

describe.each(BUILDS)('stable IDs on %s', (pkg) => {
  it('never reuses an ID, even after delete or undo', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' }).created?.atoms).toEqual(['a3']);
    editor.dispatch({ op: 'deleteAtoms', atoms: ['a3'] });
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' }).created?.atoms).toEqual(['a4']);
    editor.undo();
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'N' }).created?.atoms).toEqual(['a5']);
  });

  it('undo of a delete restores the original IDs and fields', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[N+](C)(C)C');
    const before = editor.getState();
    editor.dispatch({ op: 'deleteAtoms', atoms: ['a2'] });
    expect(editor.getState().atoms.map((a) => a.id)).toEqual(['a1', 'a3', 'a4', 'a5']);
    editor.undo();
    expect(editor.getState()).toEqual(before);
  });

  it('refused and malformed commands change nothing and use no IDs', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(C)(C)C');
    const before = editor.getState();
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' }).ok).toBe(false);
    expect(editor.dispatch({ op: 'nope' }).error?.code).toBe('unknown-op');
    expect(editor.dispatch({ op: 'setElement', atom: 'a99', element: 'N' }).error?.code).toBe('unknown-atom');
    expect(editor.dispatch({ op: 'setElement', atom: 'a1', element: 'Xx' }).error?.code).toBe('bad-args');
    expect(editor.dispatch({ op: 'setElement', atom: 'a1', element: 'H', isotope: -1 }).error?.code).toBe('bad-args');
    expect(editor.dispatch({ op: 'addAtom', element: 'C', isotope: 1.5, x: 0, y: 0 }).error?.code).toBe('bad-args');
    expect(editor.dispatch({ op: 'setBondOrder', bond: 'b1', order: 4 }).error?.code).toBe('bad-args');
    expect(editor.dispatch({ op: 'addBond', a: 'a1', b: 'a2' }).error?.code).toBe('bad-args');
    expect(editor.dispatch(null).error?.code).toBe('bad-args');
    expect(editor.getState()).toEqual(before);
    expect(editor.canUndo()).toBe(false);
    expect(editor.dispatch({ op: 'attachAtom', to: 'a1', element: 'O' }).created?.atoms).toEqual(['a6']);
  });

  it('setElement without an isotope keeps the isotope of an unchanged element', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('[13CH3]O');
    editor.dispatch({ op: 'setElement', atom: 'a1', element: 'C' });
    expect(editor.getSmiles()).toBe('[13CH3]O');
    editor.dispatch({ op: 'setElement', atom: 'a1', element: 'N' });
    expect(editor.getSmiles()).toBe('NO');
  });

  it('a command that changes nothing adds no undo step', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    expect(editor.dispatch({ op: 'setElement', atom: 'a1', element: 'C' }).ok).toBe(true);
    expect(editor.canUndo()).toBe(false);
  });

  it('a new command clears redo; history keeps 200 steps', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C');
    const x0 = editor.getState().atoms[0].x;
    for (let i = 0; i < 205; i++) editor.dispatch({ op: 'moveAtoms', atoms: ['a1'], dx: 1, dy: 0 });
    let steps = 0;
    while (editor.undo()) steps++;
    expect(steps).toBe(200);
    expect(editor.getState().atoms[0].x).toBeCloseTo(x0 + 5, 6); // the first 5 moves fell off
    editor.redo();
    editor.dispatch({ op: 'moveAtoms', atoms: ['a1'], dx: 0, dy: 1 });
    expect(editor.canRedo()).toBe(false);
  });

  it('load resets history and the diff parent', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'O' });
    editor.load('CN');
    expect(editor.canUndo()).toBe(false);
    expect(editor.getDiff()).toEqual({ added: { atoms: [], bonds: [] }, removed: { atoms: [], bonds: [] }, changed: [] });
  });

  it('clear() empties the canvas as one undo step', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCO');
    expect(editor.clear().ok).toBe(true);
    expect(editor.getSmiles()).toBe('');
    editor.undo();
    expect(editor.getState().atoms).toHaveLength(3);
  });

  it('500 edits leave no live RDKit objects', async () => {
    const { editor, live } = await makeEditor(pkg);
    editor.load('c1ccccc1');
    for (let i = 0; i < 250; i++) {
      editor.dispatch({ op: 'setElement', atom: 'a1', element: i % 2 ? 'C' : 'N' });
      editor.dispatch({ op: 'attachAtom', to: 'a1', element: 'C', order: 3 }); // refused half the time
    }
    expect(live()).toBe(0);
  });
});

describe.each(BUILDS)('diff vs parent on %s', (pkg) => {
  it('lists added, removed and changed atoms and bonds by ID', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCCO');
    editor.dispatch({ op: 'setElement', atom: 'a2', element: 'N' });
    editor.dispatch({ op: 'deleteAtoms', atoms: ['a4'] });
    editor.dispatch({ op: 'attachAtom', to: 'a3', element: 'F' });
    editor.dispatch({ op: 'setBondOrder', bond: 'b1', order: 2 });
    editor.dispatch({ op: 'moveAtoms', atoms: ['a1'], dx: 1, dy: 1 });
    expect(editor.getDiff()).toEqual({
      added: { atoms: ['a5'], bonds: ['b4'] },
      removed: { atoms: ['a4'], bonds: ['b3'] },
      changed: [{ atom: 'a2', element: ['C', 'N'] }, { bond: 'b1', order: [1, 2] }],
    });
  });

  it('a flip is not a change', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C[C@H](N)C(=O)O');
    editor.dispatch({ op: 'flipAtoms', atoms: [], axis: 'horizontal' });
    expect(editor.getDiff().changed).toEqual([]);
  });
});

describe.each(BUILDS)('an import starts the diff over, undoably on %s', (pkg) => {
  it('compares against the imported molecule; undo and redo move the baseline with it', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCO');
    const empty = { added: { atoms: [], bonds: [] }, removed: { atoms: [], bonds: [] }, changed: [] };
    expect(editor.dispatch({ op: 'import', input: 'CC(N)C(=O)O' }).ok).toBe(true);
    expect(editor.getDiff()).toEqual(empty);
    expect(editor.dispatch({ op: 'deleteAtoms', atoms: [editor.getState().atoms[0].id] }).ok).toBe(true);
    expect(editor.getDiff().removed.atoms).toHaveLength(1);
    editor.undo();
    editor.undo(); // back to CCO: compared with the molecule as loaded again
    expect(editor.getSmiles()).toBe('CCO');
    expect(editor.getDiff()).toEqual(empty);
    editor.redo(); // the import again
    expect(editor.getDiff()).toEqual(empty);
    expect(editor.dispatch({ op: 'deleteAtoms', atoms: [editor.getState().atoms[0].id] }).ok).toBe(true);
    editor.undo();
    editor.undo();
    editor.load('CCN'); // a host load still resets everything
    expect(editor.getDiff()).toEqual(empty);
  });

  it('an edit that empties the canvas starts the diff over; undo brings the comparison back', async () => {
    const { editor } = await makeEditor(pkg);
    const empty = { added: { atoms: [], bonds: [] }, removed: { atoms: [], bonds: [] }, changed: [] };
    editor.load('CCO');
    editor.dispatch({ op: 'setElement', atom: 'a3', element: 'N' });
    expect(editor.clear().ok).toBe(true);
    expect(editor.getDiff()).toEqual(empty); // no ghosts of CCN on the empty canvas
    editor.dispatch({ op: 'addAtom', element: 'C', x: 0, y: 0 });
    expect(editor.getDiff().added.atoms).toHaveLength(1);
    editor.undo();
    editor.undo(); // the clear: CCN again, compared with CCO as loaded
    expect(editor.getDiff().changed).toEqual([{ atom: 'a3', element: ['O', 'N'] }]);
    editor.redo();
    expect(editor.getDiff()).toEqual(empty);
    editor.undo();
    // Erasing the last atom by hand is the same fresh start.
    expect(editor.dispatch({ op: 'deleteAtoms', atoms: ['a1', 'a2'] }).ok).toBe(true);
    expect(editor.getDiff().removed.atoms).toEqual(['a1', 'a2']);
    expect(editor.dispatch({ op: 'deleteAtoms', atoms: ['a3'] }).ok).toBe(true);
    expect(editor.getDiff()).toEqual(empty);
  });
});
