import { describe, it, expect } from 'vitest';
import { snapAngle, chainPoints } from '../src/geometry/snap.js';
import { toScreen, toModel, zoom, fit, hitTest, popoverSpot, overlaySVG, hatch, onResize, rotateHandle } from '../src/ui/view.js';
import { createModel, addAtomTo, addBondTo } from '../src/model/model.js';
import { fitTransform, removedParts } from '../src/geometry/ghosts.js';
import { BUILDS, makeEditor } from './helpers.js';

const deg = (/** @type {number} */ d) => (d * Math.PI) / 180;

describe('snapping', () => {
  it('snaps to 30° steps measured from the existing bond', () => {
    expect(snapAngle(deg(47), [])).toBeCloseTo(deg(60));
    expect(snapAngle(deg(47), [deg(10)])).toBeCloseTo(deg(40));
  });

  it('draws a zig-zag chain with 120° bond angles, its length following the drag', () => {
    const pts = chainPoints({ x: 0, y: 0 }, 0, 4 * Math.cos(Math.PI / 6), 1);
    expect(pts).toHaveLength(4);
    const all = [{ x: 0, y: 0 }, ...pts];
    for (let i = 1; i + 1 < all.length; i++) {
      const a = Math.atan2(all[i - 1].y - all[i].y, all[i - 1].x - all[i].x);
      const b = Math.atan2(all[i + 1].y - all[i].y, all[i + 1].x - all[i].x);
      expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))).toBeCloseTo(deg(120));
    }
  });
});

describe('viewport', () => {
  const model = createModel();
  const a = addAtomTo(model, { element: 'C', x: 0, y: 0 });
  const b = addAtomTo(model, { element: 'C', x: 1.5, y: 0 });
  addBondTo(model, a.id, b.id, 1);
  const v = { s: 20, cx: 0, cy: 0, w: 400, h: 300 };

  it('converts model ↔ screen both ways, y pointing up in the model', () => {
    const p = toScreen(v, { x: 1, y: 2 });
    expect(p).toEqual({ x: 220, y: 110 });
    expect(toModel(v, p)).toEqual({ x: 1, y: 2 });
  });

  it('zooms around the pointer, keeping the point under it still', () => {
    const at = { x: 300, y: 50 };
    const before = toModel(v, at);
    const after = toModel(zoom(v, 2, at), at);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('waits while hidden and redraws a drawing that went stale meanwhile', () => {
    const shown = { w: 400, h: 300, needsFit: false, drawn: true, stale: false };
    expect(onResize({ ...shown, w: 0, h: 0, stale: true })).toBe('wait');
    expect(onResize({ ...shown, h: 0 })).toBe('wait');
    // Theme changed or molecule edited while hidden: draw again, not just reposition the old SVG.
    expect(onResize({ ...shown, stale: true })).toBe('render');
    expect(onResize(shown)).toBe('place');
    expect(onResize({ ...shown, drawn: false })).toBe('render');
    expect(onResize({ ...shown, needsFit: true, stale: true })).toBe('fit');
  });

  it('fits the molecule and centres it', () => {
    const f = fit(v, model);
    expect(f.cx).toBeCloseTo(0.75);
    expect(f.s).toBeCloseTo(36 / 1.5);
  });

  it('shrinks a molecule too big for the canvas, but not below 24 px bonds', () => {
    const long = createModel();
    let prev = addAtomTo(long, { element: 'C', x: 0, y: 0 });
    for (let i = 1; i <= 8; i++) {
      const next = addAtomTo(long, { element: 'C', x: 1.5 * i, y: 0 });
      addBondTo(long, prev.id, next.id, 1);
      prev = next;
    }
    // 12 units + 3 margin across 400 px: 26.7 px per unit, so bonds shrink to 40 → capped at 36.
    expect(fit(v, long).s * 1.5).toBeCloseTo(36);
    // Same chain in a 200 px canvas would need ~20 px bonds: held at 24 and centred instead.
    const narrow = fit({ ...v, w: 200 }, long);
    expect(narrow.s * 1.5).toBeCloseTo(24);
    expect(narrow.cx).toBeCloseTo(6);
    // Manual zoom-out can still go below the Fit floor.
    expect(zoom(narrow, 0.5).s * 1.5).toBeLessThan(24);
  });

  it('outlines selected atoms on the overlay when asked, and only then', () => {
    const ringed = overlaySVG(v, model, { hover: null, ghost: null, selected: [a.id, 'a99'] });
    expect(ringed.match(/class="selected"/g)).toHaveLength(1);
    expect(overlaySVG(v, model, { hover: null, ghost: null })).not.toContain('class="selected"');
  });

  it("keeps the rotate handle's line clear of labels and bonds", () => {
    const m = createModel();
    const p = addAtomTo(m, { element: 'C', x: 0, y: 0 });
    const q = addAtomTo(m, { element: 'C', x: 1.5, y: 0 });
    addBondTo(m, p.id, q.id, 1);
    const selection = new Set([p.id, q.id]);
    const handleOf = () => /** @type {NonNullable<ReturnType<typeof rotateHandle>>} */ (rotateHandle(v, m, selection));
    expect(handleOf().runs).toHaveLength(1); // nothing above: one line down to the selection
    // An O just above the selection with a bond running straight up from it, both under the line.
    const o = addAtomTo(m, { element: 'O', x: 0.75, y: 1 });
    const c = addAtomTo(m, { element: 'C', x: 0.75, y: 2.5 });
    addBondTo(m, o.id, c.id, 1);
    const handle = handleOf();
    const [cy, oy] = [toScreen(v, c).y, toScreen(v, o).y]; // c above o: cy < oy
    const ys = handle.runs.flatMap(([top, bottom]) => [top, (top + bottom) / 2, bottom]);
    expect(ys.length).toBeGreaterThan(0);
    // 10 px round C, the bond, and 20 px above and below the O's label (room for an H)
    for (const y of ys) expect(y <= cy - 10 || y >= oy + 20).toBe(true);
    const svg = overlaySVG(v, m, { hover: null, ghost: null, handle });
    expect(svg.match(/class="handle-stem"/g)).toHaveLength(handle.runs.length);
  });

  it('hits atoms before bonds', () => {
    expect(hitTest(v, model, toScreen(v, { x: 0.05, y: 0 }), false)).toEqual({ type: 'atom', id: a.id });
    expect(hitTest(v, model, toScreen(v, { x: 0.75, y: 0.05 }), false)).toEqual({ type: 'bond', id: 'b1' });
    expect(hitTest(v, model, toScreen(v, { x: 0.75, y: 3 }), false)).toBeNull();
  });
});

describe('popover placement', () => {
  const v = { s: 40, cx: 0, cy: 0, w: 600, h: 400 };
  const w = 200;
  const h = 120;
  /** @param {Array<[number, number]>} points */
  const molecule = (points) => {
    const model = createModel();
    for (const [x, y] of points) addAtomTo(model, { element: 'C', x, y });
    return model;
  };
  const covers = (/** @type {{ x: number, y: number }} */ spot, /** @type {{ x: number, y: number }} */ p) =>
    p.x >= spot.x && p.x <= spot.x + w && p.y >= spot.y && p.y <= spot.y + h;

  it('opens below right when that hides nothing', () => {
    const spot = popoverSpot(v, molecule([[0, 0], [-1.5, 0]]), 'a1', w, h);
    expect(spot).toEqual({ x: 316, y: 216 });
  });

  it('moves to the side with fewer atoms, never covers the atom, and stays inside the viewport', () => {
    // Atoms below and right of a1; the popover should go above or left of it.
    const model = molecule([[0, 0], [1.5, -1], [3, -1.5], [4.5, -1], [1.5, -2.5], [3, -3]]);
    const spot = popoverSpot(v, model, 'a1', w, h);
    for (const a of model.atoms.values()) expect(covers(spot, toScreen(v, a))).toBe(false);
    expect(spot.x).toBeGreaterThanOrEqual(8);
    expect(spot.y).toBeGreaterThanOrEqual(8);
    expect(spot.x + w).toBeLessThanOrEqual(v.w - 8);
    expect(spot.y + h).toBeLessThanOrEqual(v.h - 8);
  });
});

describe('removed-atom ghosts', () => {
  const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1.5, y: 0.8 }, { x: -0.4, y: 1.1 }];
  const turn = (/** @type {{ x: number, y: number }} */ p, /** @type {number} */ deg, mirror = 1) => {
    const t = (deg * Math.PI) / 180;
    const y = mirror * p.y;
    return { x: Math.cos(t) * p.x - Math.sin(t) * y + 3, y: Math.sin(t) * p.x + Math.cos(t) * y - 2 };
  };

  it.each([[0, 1], [73, 1], [-140, 1], [25, -1]])('fits a rotation of %i° (mirror %i) and a shift', (deg, mirror) => {
    const place = fitTransform(pts.slice(0, 3).map((p) => ({ from: p, to: turn(p, deg, mirror) })));
    const got = place(pts[3]);
    const want = turn(pts[3], deg, mirror);
    expect(got.x).toBeCloseTo(want.x, 9);
    expect(got.y).toBeCloseTo(want.y, 9);
  });

  it.each(BUILDS)('places a removed atom where it would be after a rotation (%s)', async (pkg) => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC(C)O');
    const parent = editor.getState();
    editor.dispatch({ op: 'rotateAtoms', atoms: [], angle: 90 });
    const rotated = editor.getState().atoms.find((a) => a.id === 'a4');
    editor.dispatch({ op: 'deleteAtoms', atoms: ['a4'] });
    const removed = removedParts(parent, editor.peek());
    expect(removed.atoms.map((a) => a.id)).toEqual(['a4']);
    expect(removed.atoms[0].x).toBeCloseTo(/** @type {any} */ (rotated).x, 6);
    expect(removed.atoms[0].y).toBeCloseTo(/** @type {any} */ (rotated).y, 6);
    expect(removed.bonds).toHaveLength(1);
    expect(removed.bonds[0].p).toEqual(editor.peek().atoms.get('a2'));
  });
});

describe('hatched halo on removed parts', () => {
  it('clips 45° stripes to the shape, one grid for every shape', () => {
    const square = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }];
    const lines = hatch(square, 5);
    expect(lines.length).toBe(7); // x + y = 5, 10, …, 35 (0 and 40 touch only a corner)
    for (const [a, b] of lines) {
      for (const p of [a, b]) {
        expect(p.x).toBeGreaterThanOrEqual(-1e-9);
        expect(p.x).toBeLessThanOrEqual(20 + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(-1e-9);
        expect(p.y).toBeLessThanOrEqual(20 + 1e-9);
      }
      expect((a.x + a.y) % 5).toBeCloseTo(0, 9);
      expect(a.x + a.y).toBeCloseTo(b.x + b.y, 9);
    }
  });

  it.each(BUILDS)('draws the halo under the dashed ghost of a removed atom (%s)', async (pkg) => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCO');
    const parent = editor.getState();
    editor.dispatch({ op: 'deleteAtoms', atoms: ['a3'] });
    const removed = removedParts(parent, editor.peek());
    const v = { s: 30, cx: 0, cy: 0, w: 400, h: 300 };
    const svg = overlaySVG(v, editor.peek(), { hover: null, ghost: null, removed });
    const halo = /** @type {string} */ (svg.match(/<g class="removed-halo">(.*?)<\/g>/)?.[1]);
    expect(halo.split('<line').length - 1).toBeGreaterThan(3);
    expect(svg.indexOf('removed-halo')).toBeLessThan(svg.indexOf('class="removed-atom"'));
    expect(overlaySVG(v, editor.peek(), { hover: null, ghost: null })).not.toContain('removed-halo');
  });
});

describe.each(BUILDS)('clean-up keeps the orientation on %s', (pkg) => {
  it('tidies a nudged drawing in place: same bond length, nearly the same positions, even after a turn', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1'); // imatinib
    expect(editor.dispatch({ op: 'rotateAtoms', atoms: [], angle: 70 }).ok).toBe(true);
    const before = editor.getState();
    expect(editor.dispatch({ op: 'moveAtoms', atoms: ['a3'], dx: 0.4, dy: -0.3 }).ok).toBe(true);
    expect(editor.dispatch({ op: 'cleanUp' }).ok).toBe(true);
    const after = editor.getState();
    const pos = (/** @type {any} */ s) => new Map(s.atoms.map((/** @type {any} */ a) => [a.id, a]));
    const p = pos(before);
    const q = pos(after);
    const lengths = (/** @type {any} */ s, /** @type {Map<string, any>} */ m) =>
      s.bonds.map((/** @type {any} */ b) => Math.hypot(m.get(b.a).x - m.get(b.b).x, m.get(b.a).y - m.get(b.b).y)).sort((x, y) => x - y);
    const median = (/** @type {number[]} */ v) => v[v.length >> 1];
    const L = median(lengths(before, p));
    expect(median(lengths(after, q))).toBeCloseTo(L, 3);
    // Root-mean-square shift well under a bond length: the drawing stayed where it was, turn included.
    const rms = Math.sqrt([...p.keys()].reduce((t, id) => t + (p.get(id).x - q.get(id).x) ** 2 + (p.get(id).y - q.get(id).y) ** 2, 0) / p.size);
    expect(rms).toBeLessThan(0.6 * L);
  });
});
