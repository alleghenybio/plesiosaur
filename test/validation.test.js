import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor, canonical } from './helpers.js';

describe.each(BUILDS)('refusals and fixes on %s', (pkg) => {
  it('refuses a fifth bond on carbon, names the atom, and changes nothing', async () => {
    const { editor, live } = await makeEditor(pkg);
    editor.load('CC(C)(C)C');
    const before = editor.getState();
    const r = editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' });
    expect(r.ok).toBe(false);
    expect(r.error).toMatchObject({ code: 'invalid', reason: 'valence', atom: 'a2' });
    expect(editor.getState()).toEqual(before);
    for (const fix of r.fixes ?? []) expect(fix.command.op).toBe('batch');
    expect(live()).toBe(0);
  });

  it('path A: methyl on a tertiary amine is refused with an N⁺ fix that lands as one undo step', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CN(C)C');
    const r = editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' });
    expect(r.ok).toBe(false);
    const fix = r.fixes?.find((f) => f.label === 'Make it N⁺');
    expect(fix).toBeDefined();
    expect(r.fixes?.[0].label).toBe('Make it N⁺');
    expect(editor.dispatch(/** @type {any} */ (fix).command).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, 'C[N+](C)(C)C'));
    editor.undo();
    expect(editor.getSmiles()).toBe(canonical(raw, 'CN(C)C'));
  });

  it('path B: N⁺ first, then the methyl, needs no fix', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CN(C)C');
    expect(editor.dispatch({ op: 'setCharge', atom: 'a2', charge: 1 }).ok).toBe(true);
    expect(editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, 'C[N+](C)(C)C'));
  });

  it('O on a pyridine N offers the N-oxide (N⁺ and O⁻ together)', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('c1ccncc1');
    const r = editor.dispatch({ op: 'attachAtom', to: 'a4', element: 'O' });
    expect(r.ok).toBe(false);
    const fix = r.fixes?.find((f) => f.label === 'Make it N⁺ and O⁻');
    expect(fix).toBeDefined();
    editor.dispatch(/** @type {any} */ (fix).command);
    expect(editor.getSmiles()).toBe(canonical(raw, '[O-][n+]1ccccc1'));
  });

  it('a negative O comes first (N-oxides); a negative carbon (an ylide) does not', async () => {
    const { editor } = await makeEditor(pkg);
    /** @param {string} smiles @param {string} element what to attach to the N */
    const labels = (smiles, element) => {
      editor.load(smiles);
      const n = editor.getState().atoms.find((/** @type {any} */ a) => a.element === 'N').id;
      const r = editor.dispatch({ op: 'attachAtom', to: n, element });
      expect(r.ok).toBe(false);
      return (r.fixes ?? []).map((f) => f.label);
    };
    expect(labels('c1ccncc1', 'O')[0]).toBe('Make it N⁺ and O⁻');
    expect(labels('CN(C)C', 'O')[0]).toBe('Make it N⁺ and O⁻');
    expect(labels('CN(C)C', 'C')).toEqual(['Make it N⁺', 'Make it N⁺ and C⁻']);
    expect(labels('c1ccncc1', 'C')[0]).toBe('Make it N⁺');
  });

  it('every offered fix is accepted when dispatched', async () => {
    const { editor, live } = await makeEditor(pkg);
    const cases = [
      ['c1ccc2ccccc2c1', { op: 'setElement', atom: 'a4', element: 'N' }],
      ['c1ccc2[nH]ccc2c1', { op: 'setElement', atom: 'a4', element: 'N' }],
      ['CC(=O)C', { op: 'attachAtom', to: 'a3', element: 'C' }],
      ['C#CC', { op: 'attachAtom', to: 'a2', element: 'C' }],
    ];
    for (const [smiles, cmd] of cases) {
      editor.load(/** @type {string} */ (smiles));
      const r = editor.dispatch(cmd);
      expect(r.ok).toBe(false);
      expect(r.fixes?.length).toBeGreaterThan(0);
      for (const fix of r.fixes ?? []) {
        editor.load(/** @type {string} */ (smiles));
        expect(editor.dispatch(fix.command).ok, fix.label).toBe(true);
      }
    }
    expect(live()).toBe(0);
  });

  it('O on a fully substituted aromatic carbon has no charge fix', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('c1ccc2ccccc2c1');
    const r = editor.dispatch({ op: 'setElement', atom: 'a4', element: 'O' });
    expect(r.ok).toBe(false);
    expect((r.fixes ?? []).some((f) => f.label.startsWith('Make it O'))).toBe(false);
  });

  it('allows what RDKit accepts, even when unusual (no chemistry rules of our own)', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C1=CC=CC=C1');
    expect(editor.dispatch({ op: 'setBondOrder', bond: 'b2', order: 2 }).ok).toBe(true);
  });

  it('a batch is checked once, at the end', async () => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('CN(C)C');
    const r = editor.dispatch({
      op: 'batch',
      commands: [
        { op: 'attachAtom', to: 'a2', element: 'C' },
        { op: 'setCharge', atom: 'a2', charge: 1 },
      ],
    });
    expect(r.ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, 'C[N+](C)(C)C'));
  });

  it('refuses an import RDKit cannot read, without repeating it', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    const r = editor.dispatch({ op: 'import', input: 'C1CC(SECRET' });
    expect(r.ok).toBe(false);
    expect(r.error?.code).toBe('parse');
    expect(JSON.stringify(r)).not.toContain('SECRET');
  });
});
