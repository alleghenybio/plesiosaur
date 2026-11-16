// S2's Node check, now against the real renderer: every atom RDKit draws at a shared bond end must
// be within 0.25 px of where the renderer says it is.

import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor, FIXTURES } from './helpers.js';
import { depict } from '../src/render/depict.js';
import { bondPaths, translation } from '../src/render/mapping.js';
import { styleOptions, DEFAULT_STYLE, mergeLook } from '../src/theme/style.js';

const look = styleOptions(DEFAULT_STYLE);

/** Do two line segments cross? @param {number[][]} p @param {number[][]} q */
function crosses([a, b], [c, e]) {
  const side = (/** @type {number[]} */ u, /** @type {number[]} */ v, /** @type {number[]} */ w) => (w[0] - u[0]) * (v[1] - u[1]) - (w[1] - u[1]) * (v[0] - u[0]);
  return side(a, b, c) * side(a, b, e) < 0 && side(c, e, a) * side(c, e, b) < 0;
}

/** Atom index → points where 2+ straight bond lines of that atom meet. @param {string} svg */
function drawnAnchors(svg) {
  /** @type {Map<string, Set<number>>} */
  const atomsAt = new Map();
  /** @type {Map<string, Set<number>>} */
  const bondsAt = new Map();
  for (const p of bondPaths(svg).filter((q) => q.pts.length === 2)) {
    for (const pt of p.pts) {
      const key = pt.join(',');
      if (!atomsAt.has(key)) {
        atomsAt.set(key, new Set(p.atoms));
        bondsAt.set(key, new Set());
      }
      const common = /** @type {Set<number>} */ (atomsAt.get(key));
      for (const a of [...common]) if (!p.atoms.includes(a)) common.delete(a);
      /** @type {Set<number>} */ (bondsAt.get(key)).add(p.bond);
    }
  }
  return [...atomsAt].filter(([key, set]) => set.size === 1 && /** @type {Set<number>} */ (bondsAt.get(key)).size >= 2)
    .map(([key, set]) => ({ atom: [...set][0], pt: key.split(',').map(Number) }));
}

describe.each(BUILDS)('renderer on %s', (pkg) => {
  it.each([15, 30, 60])('places atoms within 0.25 px of RDKit’s drawing at %i px per unit', async (s) => {
    const { editor, bridge, live } = await makeEditor(pkg);
    let checks = 0;
    let worst = 0;
    for (const fx of FIXTURES) {
      editor.load(fx.smiles);
      const model = editor.peek();
      if (model.atoms.size < 5) continue;
      const d = /** @type {import('../src/render/depict.js').Depiction} */ (depict(bridge, model, { s, look }));
      const ids = [...model.atoms.keys()].sort((p, q) => Number(p.slice(1)) - Number(q.slice(1)));
      for (const { atom, pt } of drawnAnchors(d.svg)) {
        const p = /** @type {{ x: number, y: number }} */ (d.positions.get(ids[atom]));
        worst = Math.max(worst, Math.hypot(p.x - pt[0], p.y - pt[1]));
        checks++;
      }
    }
    expect(checks).toBeGreaterThan(500);
    expect(worst).toBeLessThan(0.25);
    expect(live()).toBe(0);
  });

  it('places lone atoms and tiny molecules on their labels or lines', async () => {
    const { editor, bridge } = await makeEditor(pkg);
    for (const smiles of ['C', 'O', '[Na+]', 'CC', 'C#N', 'CC=CC', 'N=[N+]=[N-]']) {
      editor.load(smiles);
      const d = depict(bridge, editor.peek(), { s: 30, look });
      expect(d).not.toBeNull();
      for (const p of /** @type {any} */ (d).positions.values()) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(/** @type {any} */ (d).width);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(/** @type {any} */ (d).height);
      }
    }
  });

  it('draws unknown E/Z as a wavy neighbour, not a crossed bond, with atoms where they were', async () => {
    const { editor, bridge } = await makeEditor(pkg);
    for (const smiles of ['CC=CC', 'CC(C)=CCCC(C)=CC=O', 'CCC=CCC1CCCCC1', 'OC(=O)C=Cc1ccccc1']) {
      editor.load(smiles);
      const model = editor.peek();
      expect([...model.bonds.values()].some((b) => b.order === 2 && b.stereo === 'either')).toBe(true);
      const d = /** @type {any} */ (depict(bridge, model, { s: 30, look }));
      // Some bond is drawn as a curve (the wavy one); no double bond's two lines cross.
      expect(bondPaths(d.svg).some((p) => p.pts.length > 4)).toBe(true);
      const byBond = new Map();
      for (const p of bondPaths(d.svg).filter((q) => q.pts.length === 2)) byBond.set(p.bond, [...(byBond.get(p.bond) ?? []), p.pts]);
      for (const lines of byBond.values()) if (lines.length === 2) expect(crosses(lines[0], lines[1])).toBe(false);
      // Same atom positions as RDKit's crossed drawing on the same canvas: wavy bonds change no geometry.
      const atoms = [...model.atoms.values()];
      const bonds = [...model.bonds.values()];
      const plain = bridge.svg(model, { ...look, width: d.width, height: d.height, fixedBondLength: 30, backgroundColour: [1, 1, 1, 0], addChiralHs: false });
      const index = new Map(atoms.map((a, i) => [a.id, i]));
      const skip = new Set(bonds.filter((b) => b.order === 1 && b.stereo !== 'none').flatMap((b) => [index.get(b.a), index.get(b.b)]));
      const t = translation(/** @type {string} */ (plain), atoms.map((a) => [a.x, a.y]), bonds.map((b) => b.order), skip, 30);
      for (const a of atoms) {
        const p = d.positions.get(a.id);
        expect(Math.hypot(p.x - (t.s * a.x + t.tx), p.y - (-t.s * a.y + t.ty))).toBeLessThan(0.25);
      }
    }
  });

  it('draws the wedge, hash or wavy bond the model holds, on that bond', async () => {
    const { editor, bridge } = await makeEditor(pkg);
    editor.load('CC(N)C(=O)O');
    const drawnAs = () => {
      const d = /** @type {any} */ (depict(bridge, editor.peek(), { s: 30, look }));
      return bondPaths(d.svg).filter((p) => p.bond === 0);
    };
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'either' }).ok).toBe(true);
    expect(drawnAs().some((p) => p.pts.length > 4)).toBe(true); // a curve: wavy
    // Only that bond: the acid's C=O can't be E/Z, so it gets no wavy neighbour.
    const all = bondPaths(/** @type {any} */ (depict(bridge, editor.peek(), { s: 30, look })).svg);
    expect(new Set(all.filter((p) => p.pts.length > 4).map((p) => p.bond))).toEqual(new Set([0]));
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b1', stereo: 'none' }).ok).toBe(true);
    expect(drawnAs().every((p) => p.pts.length === 2)).toBe(true); // a plain line
    // A wedge on the C–N bond stays on C–N: RDKit doesn't move it to the methyl.
    expect(editor.dispatch({ op: 'setBondStereo', bond: 'b2', stereo: 'wedge' }).ok).toBe(true);
    const d = /** @type {any} */ (depict(bridge, editor.peek(), { s: 30, look }));
    expect(d.svg).toMatch(/class='bond-1 [^']*'[^>]*style='fill:#[0-9A-F]{6};fill-rule:evenodd;fill-opacity:1;stroke:#[0-9A-F]{6}/i);
    expect(bondPaths(d.svg).filter((p) => p.bond === 0).every((p) => p.pts.length === 2)).toBe(true);
  });

  it('draws no unknown E/Z on double bonds that cannot be E or Z', async () => {
    const { editor, bridge } = await makeEditor(pkg);
    for (const smiles of ['CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O', 'CC(=O)OC1=CC=CC=C1C(=O)O', 'C=CC(=O)N']) {
      editor.load(smiles);
      const d = /** @type {any} */ (depict(bridge, editor.peek(), { s: 30, look }));
      expect(bondPaths(d.svg).some((p) => p.pts.length > 4)).toBe(false);
      const byBond = new Map();
      for (const p of bondPaths(d.svg).filter((q) => q.pts.length === 2)) byBond.set(p.bond, [...(byBond.get(p.bond) ?? []), p.pts]);
      for (const lines of byBond.values()) if (lines.length === 2) expect(crosses(lines[0], lines[1])).toBe(false);
    }
  });

  it('draws highlights by ID and never adds chiral H labels', async () => {
    const { editor, bridge } = await makeEditor(pkg);
    editor.load('CN1CC[C@]23[C@@H]4[C@H]1CC5=C2C(=C(C=C5)O)O[C@H]3[C@H](C=C4)O');
    const plain = /** @type {any} */ (depict(bridge, editor.peek(), { s: 30, look }));
    const lit = /** @type {any} */ (depict(bridge, editor.peek(), { s: 30, look, highlight: { atoms: new Map([['a1', [1, 0, 0]]]) } }));
    expect(lit.svg).not.toBe(plain.svg);
    expect(lit.svg).toContain('#FF0000');
    expect(plain.svg).not.toMatch(/class='atom-\d+' [^>]*>[^<]*H<\/text>/);
  });
});

describe('drawOptions merge', () => {
  it('keeps the host look, ignores editor-owned keys, and merges palettes', () => {
    const merged = mergeLook(look, {
      bondLineWidth: 1.2,
      width: 9999,
      fixedBondLength: 1,
      addChiralHs: true,
      wavyBonds: false,
      useMolBlockWedging: false,
      highlightColour: [1, 0, 0],
      atomColourPalette: { 7: [0, 0, 1] },
    });
    expect(merged.bondLineWidth).toBe(1.2);
    expect(merged.width).toBeUndefined();
    expect(merged.fixedBondLength).toBeUndefined();
    expect(merged.addChiralHs).toBeUndefined();
    expect(merged.wavyBonds).toBeUndefined();
    expect(merged.useMolBlockWedging).toBeUndefined();
    expect(merged.highlightColour).toBeUndefined();
    expect(merged.atomColourPalette[7]).toEqual([0, 0, 1]);
    expect(merged.atomColourPalette['-1']).toEqual(look.atomColourPalette['-1']);
  });
});
