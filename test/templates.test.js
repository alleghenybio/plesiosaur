import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor, canonical } from './helpers.js';
import { TEMPLATES, QUICK_GROUPS, findTemplate } from '../src/templates.js';
import { ringIcon } from '../src/ui/icons.js';

describe('template table', () => {
  it('has unique keys and the quick-edit groups exist', () => {
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length);
    for (const key of QUICK_GROUPS) expect(findTemplate(key)).toBeDefined();
  });
});

describe.each(BUILDS)('every template on %s', (pkg) => {
  it.each(TEMPLATES.filter((t) => t.category === 'group'))('group $key attaches to ethane and RDKit agrees', async (t) => {
    const { editor, raw, live } = await makeEditor(pkg);
    editor.load('CC');
    const r = editor.dispatch({ op: 'placeTemplate', template: t.key, at: { atom: 'a2' } });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, t.smiles.replace('*', 'CC')));
    expect(live()).toBe(0);
  });

  it.each(TEMPLATES.filter((t) => t.category === 'group'))('group $key on a blank canvas starts on a new carbon', async (t) => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('');
    const r = editor.dispatch({ op: 'placeTemplate', template: t.key, at: { x: 0, y: 0 } });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, t.smiles.replace('*', 'C')));
    expect(editor.getState().atoms[0]).toMatchObject({ id: 'a1', element: 'C', x: 0, y: 0 });
  });

  it('once anything is drawn, a group needs an atom: on empty space or a bond it is refused', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    const r = editor.dispatch({ op: 'placeTemplate', template: 'OH', at: { x: 5, y: 5 } });
    expect(r.ok).toBe(false);
    expect(r.error?.code).toBe('bad-args');
    expect(editor.dispatch({ op: 'placeTemplate', template: 'Me', at: { bond: 'b1' } }).ok).toBe(false);
    expect(editor.getSmiles()).toBe('CC');
    expect(editor.canUndo()).toBe(false);
    // Any atom will do, even a lone one: a carbon, then a hydroxyl on it, is methanol.
    editor.load('');
    expect(editor.dispatch({ op: 'addAtom', element: 'C', x: 0, y: 0 }).ok).toBe(true);
    expect(editor.dispatch({ op: 'placeTemplate', template: 'OH', at: { atom: 'a1' } }).ok).toBe(true);
    expect(editor.getSmiles()).toBe('CO');
  });

  it.each(TEMPLATES.filter((t) => t.category === 'ring'))('ring $key: on a point, on an atom and fused onto a bond', async (t) => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('');
    expect(editor.dispatch({ op: 'placeTemplate', template: t.key, at: { x: 0, y: 0 } }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, t.smiles));
    editor.load('CC');
    expect(editor.dispatch({ op: 'placeTemplate', template: t.key, at: { atom: 'a2' } }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, `CC${t.smiles}`)); // the ring's first atom bonds to a2
    editor.load('C1CCCCC1');
    expect(editor.dispatch({ op: 'placeTemplate', template: t.key, at: { bond: 'b1' } }).ok).toBe(true);
  });

  // Fused onto a bond, a ring shares its first C–C bond, so heterocycles keep their heteroatoms.
  it.each([
    ['pyridine', 'c1ccc2cnccc2c1', 'c1cc2c(cn1)CCCC2'],
    ['pyrimidine', 'c1ccc2ncncc2c1', 'c1ncc2c(n1)CCCC2'],
    ['pyrazine', 'c1ccc2nccnc2c1', 'c1cnc2c(n1)CCCC2'],
    ['thiophene', 'c1ccc2sccc2c1', 'c1cc2c(s1)CCCC2'],
    ['furan', 'c1ccc2occc2c1', 'c1cc2c(o1)CCCC2'],
    ['pyrazole', 'c1ccc2[nH]ncc2c1', 'c1n[nH]c2c1CCCC2'],
    ['imidazole', 'c1ccc2[nH]cnc2c1', 'c1nc2c([nH]1)CCCC2'],
    ['thiazole', 'c1ccc2scnc2c1', 'c1nc2c(s1)CCCC2'],
    ['pyrrolidine', 'c1ccc2c(c1)CCN2', 'C1CCC2NCCC2C1'],
    ['piperidine', 'c1ccc2c(c1)CCCN2', 'C1CCC2NCCCC2C1'],
    ['piperazine', 'c1ccc2c(c1)NCCN2', 'C1CCC2NCCNC2C1'],
    ['morpholine', 'c1ccc2c(c1)NCCO2', 'C1CCC2OCCNC2C1'],
  ])('%s fuses onto benzene and cyclohexane keeping its heteroatoms', async (key, onBenzene, onCyclohexane) => {
    const { editor, raw } = await makeEditor(pkg);
    editor.load('c1ccccc1');
    expect(editor.dispatch({ op: 'placeTemplate', template: key, at: { bond: 'b1' } }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, onBenzene));
    editor.load('C1CCCCC1');
    expect(editor.dispatch({ op: 'placeTemplate', template: key, at: { bond: 'b1' } }).ok).toBe(true);
    expect(editor.getSmiles()).toBe(canonical(raw, onCyclohexane));
  });

  it('every ring button gets a drawing, with its heteroatoms labelled', async () => {
    const { bridge } = await makeEditor(pkg);
    for (const t of TEMPLATES.filter((x) => x.category === 'ring')) {
      const data = bridge.template(t.smiles);
      const icon = ringIcon(`${pkg}:${t.key}`, data);
      expect(icon, t.key).not.toBeNull();
      const hetero = data.atoms.filter((/** @type {any} */ a) => a.element !== 'C').map((/** @type {any} */ a) => a.element);
      expect(icon?.hetero).toBe(hetero.length > 0);
      expect([...(icon?.svg ?? '').matchAll(/<text[^>]*>(\w+)<\/text>/g)].map((m) => m[1]).sort()).toEqual(hetero.sort());
      expect((icon?.svg.match(/<line /g) ?? []).length).toBe(data.bonds.length + data.bonds.filter((/** @type {any} */ b) => b.order === 2).length);
    }
  });

  it('`at.angle` aims a group or ring from the atom', async () => {
    const { editor } = await makeEditor(pkg);
    for (const [key, angle] of /** @type {const} */ ([['Me', 90], ['Et', -150], ['cyclopropane', 30], ['morpholine', 180]])) {
      editor.load('C');
      const a1 = /** @type {any} */ (editor.peek().atoms.get('a1')); // a lone atom: every direction is free
      const r = editor.dispatch({ op: 'placeTemplate', template: key, at: { atom: 'a1', angle } });
      expect(r.ok, key).toBe(true);
      const first = /** @type {any} */ (editor.peek().atoms.get('a2')); // the atom bonded to a1
      const rad = (angle * Math.PI) / 180;
      const d = Math.hypot(first.x - a1.x, first.y - a1.y);
      expect((first.x - a1.x) / d, key).toBeCloseTo(Math.cos(rad), 6);
      expect((first.y - a1.y) / d, key).toBeCloseTo(Math.sin(rad), 6);
    }
    expect(editor.dispatch({ op: 'placeTemplate', template: 'Me', at: { atom: 'a1', angle: 'up' } }).error?.code).toBe('bad-args');
  });

  it('new atoms land one bond length away and never on top of existing atoms', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(C)C');
    editor.dispatch({ op: 'placeTemplate', template: 'tBu', at: { atom: 'a1' } });
    editor.dispatch({ op: 'placeTemplate', template: 'Ph', at: { atom: 'a3' } });
    const atoms = editor.getState().atoms;
    let closest = Infinity;
    for (let i = 0; i < atoms.length; i++) {
      for (let j = i + 1; j < atoms.length; j++) closest = Math.min(closest, Math.hypot(atoms[i].x - atoms[j].x, atoms[i].y - atoms[j].y));
    }
    expect(closest).toBeGreaterThan(0.5);
  });

  it('fusing benzene onto an aromatic ring keeps the existing double bonds where it can', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('c1ccccc1');
    const before = new Map(editor.getState().bonds.map((b) => [b.id, b.order]));
    editor.dispatch({ op: 'placeTemplate', template: 'benzene', at: { bond: 'b2' } });
    const changed = editor.getState().bonds.filter((b) => before.has(b.id) && before.get(b.id) !== b.order);
    expect(changed).toEqual([]);
  });

  it('refuses unknown templates and groups placed on a bond', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    expect(editor.dispatch({ op: 'placeTemplate', template: 'nope', at: { atom: 'a1' } }).error?.code).toBe('bad-args');
    expect(editor.dispatch({ op: 'placeTemplate', template: 'Me', at: { bond: 'b1' } }).error?.code).toBe('bad-args');
  });
});
