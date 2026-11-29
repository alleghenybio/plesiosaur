import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor, canonical, FIXTURES, countedRDKit } from './helpers.js';
import { missingRDKit } from '../src/rdkit/required.js';
import { readWedges } from '../src/rdkit/wedges.js';
import { pastedInput } from '../src/ui/input.js';

describe.each(BUILDS)('RDKit bridge on %s', (pkg) => {
  it('round-trips every fixture: load → getSmiles() equals RDKit canonical SMILES, stereo included', async () => {
    const { editor, raw, live } = await makeEditor(pkg);
    const failures = [];
    for (const fx of FIXTURES) {
      const r = editor.load(fx.smiles);
      if (!r.ok) failures.push(`${fx.name}: ${r.error?.code}`);
      else if (editor.getSmiles() !== canonical(raw, fx.smiles)) failures.push(fx.name);
    }
    expect(failures).toEqual([]);
    expect(live()).toBe(0);
  });

  it('round-trips every fixture given as a molblock, keeping its coordinates', async () => {
    const { editor, raw, live } = await makeEditor(pkg);
    const failures = [];
    for (const fx of FIXTURES) {
      const seed = raw.get_mol(fx.smiles);
      seed.set_new_coords(false); // CoordGen gives H2 NaN coordinates
      const mb = seed.get_molblock();
      const coords = JSON.parse(seed.get_json()).molecules[0].conformers?.[0]?.coords ?? [];
      seed.delete();
      if (!editor.load(mb).ok) {
        failures.push(`${fx.name}: load`);
        continue;
      }
      if (editor.getSmiles() !== canonical(raw, mb)) failures.push(`${fx.name}: smiles`);
      const atoms = editor.getState().atoms;
      if (!atoms.every((a, i) => Math.abs(a.x - coords[i][0]) < 1e-3 && Math.abs(a.y - coords[i][1]) < 1e-3)) {
        failures.push(`${fx.name}: coords`);
      }
    }
    expect(failures).toEqual([]);
    expect(live()).toBe(0);
  });

  it('getMolblock() output loads back to the same molecule', async () => {
    const { editor, live } = await makeEditor(pkg);
    for (const fx of FIXTURES.slice(0, 30)) {
      editor.load(fx.smiles);
      const smiles = editor.getSmiles();
      const mb = /** @type {string} */ (editor.getMolblock());
      expect(editor.load(mb).ok).toBe(true);
      expect(editor.getSmiles()).toBe(smiles);
    }
    expect(live()).toBe(0);
  });

  it('a molfile with every H written out reads like the same SMILES: H atoms dropped, stereo and D kept', async () => {
    const { editor, raw, live } = await makeEditor(pkg);
    // Alanine with a CD3 group and every other hydrogen as an atom, laid out in 2D, as PubChem writes it.
    const smiles = '[H]OC(=O)[C@@]([H])(N([H])[H])C([2H])([2H])[2H]';
    const seed = raw.get_mol(smiles, JSON.stringify({ removeHs: false }));
    seed.set_new_coords(false);
    const mb = seed.get_molblock();
    const written = JSON.parse(seed.get_json()).molecules[0].atoms.length;
    seed.delete();
    expect(written).toBe(13);
    const hydrogens = () => editor.getState().atoms.filter((a) => a.element === 'H');
    for (const read of [() => editor.load(mb), () => editor.dispatch({ op: 'import', input: mb })]) {
      expect(read().ok).toBe(true);
      expect(editor.getSmiles()).toBe(canonical(raw, smiles));
      expect(hydrogens().map((a) => a.isotope)).toEqual([2, 2, 2]);
    }
    expect(live()).toBe(0);
  });

  it('pasted text is not trimmed, so a molfile whose title line is blank still reads', async () => {
    const { editor, raw, live } = await makeEditor(pkg);
    const seed = raw.get_mol('CC(=O)Oc1ccccc1C(=O)O');
    const mb = seed.get_molblock();
    seed.delete();
    expect(mb.startsWith('\n')).toBe(true); // RDKit leaves the title line empty
    expect(pastedInput(`${mb}\n`)).toBe(`${mb}\n`);
    expect(editor.dispatch({ op: 'import', input: `${mb}\n` }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, 'CC(=O)Oc1ccccc1C(=O)O'));
    expect(editor.dispatch({ op: 'import', input: '  CCO \n' }).ok).toBe(true);
    expect(pastedInput(' \n ')).toBeNull();
    expect(live()).toBe(0);
  });

  it('assigns IDs in RDKit atom order on load and resets them on the next load', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCO');
    expect(editor.getState().atoms.map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);
    expect(editor.getState().atoms.map((a) => a.element)).toEqual(['C', 'C', 'O']);
    editor.load('c1ccccc1');
    expect(editor.getState().atoms[0].id).toBe('a1');
    expect(editor.getState().bonds.map((b) => b.id)).toEqual(['b1', 'b2', 'b3', 'b4', 'b5', 'b6']);
  });

  it('refuses input RDKit rejects without repeating it', async () => {
    const { editor, live } = await makeEditor(pkg);
    const secret = 'CC(C)(C)SECRETSTRUCTURE';
    const r = editor.load(secret);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('SECRET');
    expect(editor.load('C1CC').ok).toBe(false);
    expect(live()).toBe(0);
  });

  it('loads an empty string as an empty molecule', async () => {
    const { editor } = await makeEditor(pkg);
    expect(editor.load('').ok).toBe(true);
    expect(editor.getSmiles()).toBe('');
  });

  it('names the atom when RDKit refuses a valence', async () => {
    const { bridge, editor } = await makeEditor(pkg);
    editor.load('C(F)(F)(F)F');
    const work = structuredClone(editor.peek());
    work.atoms.set('a9', { id: 'a9', element: 'F', charge: 0, isotope: 0, radicals: 0, x: 3, y: 3 });
    work.bonds.set('b9', { id: 'b9', a: 'a1', b: 'a9', order: 1, stereo: 'none' });
    const r = bridge.check(work);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: 'invalid', reason: 'valence', atom: 'a1' });
  });

  it('reports formula and molecular weight', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(=O)Oc1ccccc1C(=O)O');
    const f = /** @type {{ formula: string, mw: number }} */ (editor.formula());
    expect(f.formula).toBe('C9H8O4');
    expect(f.mw).toBeCloseTo(180.159, 2);
    editor.load('C[N+](C)(C)C.[Cl-]');
    expect(editor.formula()?.formula).toBe('C4H12ClN');
  });

  it('has every function Plesiosaur needs', async () => {
    const { raw } = await countedRDKit(pkg);
    expect(missingRDKit(raw)).toEqual([]);
    expect(missingRDKit({})).toContain('get_mol');
    expect(missingRDKit(null)).toEqual(['RDKit']);
  });
});

describe('wedge read guardrails', () => {
  it('refuses V3000 and mismatched bond blocks', () => {
    expect(readWedges('\n\n\n  0  0  0  0  0  0  0  0  0  0999 V3000\n', 0, [])).toEqual({ ok: false, reason: 'v3000' });
    const mb = ['', '', '', '  2  1  0  0  0  0  0  0  0  0999 V2000',
      '    0.0000    0.0000    0.0000 C   0  0', '    1.0000    0.0000    0.0000 C   0  0', '  1  2  1  1', 'M  END'].join('\n');
    expect(readWedges(mb, 2, [[0, 1]])).toEqual({ ok: true, lines: [{ a: 0, b: 1, code: 1 }] });
    expect(readWedges(mb, 3, [[0, 1]])).toEqual({ ok: false, reason: 'mismatch' });
    expect(readWedges(mb, 2, [[0, 2]])).toEqual({ ok: false, reason: 'mismatch' });
  });
});
