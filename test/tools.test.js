import { describe, it, expect } from 'vitest';
import { BUILDS, makeEditor } from './helpers.js';
import { bondFrom, CONNECT_REACH } from '../src/tools/draw.js';
import { bondLength } from '../src/geometry/placement.js';
import { template } from '../src/tools/template.js';
import { chain } from '../src/tools/chain.js';

/** A tool context over a bare core: just what bondFrom reads. @param {any} editor */
function context(editor) {
  const ctx = {
    model: () => editor.peek(),
    preview: (/** @type {object} */ cmd) => editor.preview(cmd),
    bondLength: () => bondLength(editor.peek()),
    /** @param {{ x: number, y: number }} pt @param {number} radius */
    atomNear: (pt, radius) => {
      /** @type {any} */
      let best = null;
      for (const a of editor.peek().atoms.values()) {
        const d = Math.hypot(a.x - pt.x, a.y - pt.y);
        if (d <= radius && (!best || d < best.d)) best = { id: a.id, d };
      }
      return best?.id ?? null;
    },
  };
  return /** @type {any} */ (ctx);
}

describe.each(BUILDS)('closing a ring by drawing on %s', (pkg) => {
  /** Cyclohexane with one ring bond removed: a1 and a6 are the free ends. @param {any} editor */
  function openRing(editor) {
    editor.load('C1CCCCC1');
    const bond = editor.getState().bonds.find((/** @type {any} */ b) => [b.a, b.b].includes('a1') && [b.a, b.b].includes('a6'));
    editor.dispatch({ op: 'deleteBonds', bonds: [bond.id] });
  }

  it('bonds to an atom the snapped end lands on, even with the pointer past it', async () => {
    const { editor } = await makeEditor(pkg);
    openRing(editor);
    const atoms = editor.peek().atoms;
    const [a1, a6] = [atoms.get('a1'), atoms.get('a6')];
    const beyond = { x: a1.x + 1.8 * (a6.x - a1.x), y: a1.y + 1.8 * (a6.y - a1.y) };
    const { cmd, ghost } = bondFrom(context(editor), 'a1', beyond, { element: 'C', order: 1, free: false });
    expect(cmd).toEqual({ op: 'addBond', a: 'a1', b: 'a6', order: 1 });
    expect(ghost.halo).toBeDefined();
    expect(editor.dispatch(cmd).ok).toBe(true);
    expect(editor.getSmiles()).toBe('C1CCCCC1');
  });

  it('stops a chain at an existing atom and bonds to it', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    const ctx = {
      ...context(editor),
      nextAtomId: () => `a${editor.peek().nextAtom}`,
      setGhost: () => {},
      dispatch: (/** @type {any} */ c) => editor.dispatch(c),
    };
    const a2 = editor.peek().atoms.get('a2');
    const end = { x: a2.x + 6 * bondLength(editor.peek()), y: a2.y };
    chain.dragStart(ctx, { type: 'atom', id: 'a2' });
    chain.dragEnd(ctx, end, { shiftKey: false });
    const drawn = editor.getState().atoms.filter((a) => !['a1', 'a2'].includes(a.id));
    expect(drawn.length).toBeGreaterThan(2);
    const stopAt = drawn[1];
    editor.load('CC');
    editor.dispatch({ op: 'addAtom', element: 'O', x: stopAt.x, y: stopAt.y });
    const before = editor.getState().atoms.length;
    chain.dragStart(ctx, { type: 'atom', id: 'a2' });
    chain.dragEnd(ctx, end, { shiftKey: false });
    const state = editor.getState();
    expect(state.atoms.length).toBe(before + 1);
    const oxygen = /** @type {any} */ (state.atoms.find((a) => a.element === 'O'));
    expect(state.bonds.some((b) => b.a === oxygen.id || b.b === oxygen.id)).toBe(true);
  });
});

describe.each(BUILDS)('drawing a bond on %s', (pkg) => {
  it(`joins an atom within ${CONNECT_REACH} bond lengths, and draws an ordinary bond toward a farther one`, async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CCCCCCC');
    const ctx = context(editor);
    const atoms = editor.peek().atoms;
    const length = bondLength(editor.peek());
    const a1 = atoms.get('a1');
    const dist = (/** @type {string} */ id) => Math.hypot(atoms.get(id).x - a1.x, atoms.get(id).y - a1.y);
    expect(dist('a3')).toBeLessThan(CONNECT_REACH * length);
    expect(dist('a7')).toBeGreaterThan(CONNECT_REACH * length);
    const opts = { element: 'C', order: /** @type {1} */ (1), free: false };
    const near = bondFrom(ctx, 'a1', atoms.get('a3'), opts);
    expect(near.cmd).toEqual({ op: 'addBond', a: 'a1', b: 'a3', order: 1 });
    expect(near.ghost.halo).toBeDefined();
    const far = bondFrom(ctx, 'a1', atoms.get('a7'), opts);
    expect(far.cmd.op).toBe('attachAtom');
    expect(far.ghost.halo).toBeUndefined();
    const placed = /** @type {any} */ (far.cmd);
    expect(Math.hypot(placed.x - a1.x, placed.y - a1.y)).toBeCloseTo(length);
  });

  it('draws D as hydrogen with mass 2', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C');
    const a1 = editor.peek().atoms.get('a1');
    const r = bondFrom(context(editor), 'a1', { x: a1.x + 3, y: a1.y }, { element: 'D', order: 1, free: false });
    expect(r.cmd).toMatchObject({ op: 'attachAtom', element: 'H', isotope: 2 });
    expect(editor.dispatch(r.cmd).ok).toBe(true);
    expect(editor.getSmiles()).toBe('[2H]C');
  });
});

describe.each(BUILDS)('aiming a group by dragging on %s', (pkg) => {
  it('snaps to 30° from the atom\'s bond, Shift for a free angle, and commits what the ghost showed', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    const atoms = editor.peek().atoms;
    const a1 = atoms.get('a1');
    const a2 = atoms.get('a2');
    const base = Math.atan2(a1.y - a2.y, a1.x - a2.x); // a2's existing bond
    /** @type {any[]} */
    const sent = [];
    /** @type {any} */
    let ghost = null;
    const ctx = { ...context(editor), options: { template: 'Me' }, setGhost: (/** @type {any} */ g) => (ghost = g), dispatch: (/** @type {any} */ c) => sent.push(c) };
    const toward = (/** @type {number} */ angle) => ({ x: a2.x + 3 * Math.cos(angle), y: a2.y + 3 * Math.sin(angle) });
    const raw = base + (100 * Math.PI) / 180; // between the 90° and 120° steps, nearer 90°
    expect(template.dragStart?.(ctx, { type: 'atom', id: 'a2' }, toward(raw), /** @type {any} */ ({}))).toBe(true);
    template.dragMove?.(ctx, toward(raw), /** @type {any} */ ({ shiftKey: false }));
    expect(ghost?.model?.atoms.size).toBe(3);
    template.dragEnd?.(ctx, toward(raw), /** @type {any} */ ({ shiftKey: false }));
    const snapped = (sent[0].at.angle * Math.PI) / 180;
    expect(Math.cos(snapped - base - Math.PI / 2)).toBeCloseTo(1, 6);
    template.dragStart?.(ctx, { type: 'atom', id: 'a2' }, toward(raw), /** @type {any} */ ({}));
    template.dragEnd?.(ctx, toward(raw), /** @type {any} */ ({ shiftKey: true }));
    expect(Math.cos((sent[1].at.angle * Math.PI) / 180 - raw)).toBeCloseTo(1, 6);
    expect(editor.dispatch(sent[0]).ok).toBe(true);
    expect(editor.getSmiles()).toBe('CCC');
  });

  it('a methyl aimed at an existing carbon closes the ring; a group that would stack is not placed', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('C1CCCCC1');
    const bond = editor.getState().bonds.find((/** @type {any} */ b) => [b.a, b.b].includes('a1') && [b.a, b.b].includes('a6'));
    editor.dispatch({ op: 'deleteBonds', bonds: [bond.id] });
    /** @type {any[]} */
    const sent = [];
    /** @type {any} */
    let ghost = null;
    const ctx = { ...context(editor), options: { template: 'Me' }, setGhost: (/** @type {any} */ g) => (ghost = g), dispatch: (/** @type {any} */ c) => sent.push(c) };
    const a6 = editor.peek().atoms.get('a6');
    const drag = () => {
      template.dragStart?.(ctx, { type: 'atom', id: 'a1' }, a6, /** @type {any} */ ({}));
      template.dragMove?.(ctx, a6, /** @type {any} */ ({ shiftKey: false }));
      template.dragEnd?.(ctx, a6, /** @type {any} */ ({ shiftKey: false }));
    };
    drag();
    expect(sent).toEqual([{ op: 'addBond', a: 'a1', b: 'a6', order: 1 }]);
    expect(editor.dispatch(sent[0]).ok).toBe(true);
    expect(editor.getSmiles()).toBe('C1CCCCC1');
    expect(editor.getState().atoms.length).toBe(6);
    // The pointer on a carbon within reach joins it too, though the snapped end would miss it.
    editor.undo();
    const a5 = editor.peek().atoms.get('a5');
    sent.length = 0;
    template.dragStart?.(ctx, { type: 'atom', id: 'a1' }, a5, /** @type {any} */ ({}));
    template.dragMove?.(ctx, a5, /** @type {any} */ ({ shiftKey: false }));
    expect(ghost?.halo).toEqual({ x: a5.x, y: a5.y });
    template.dragEnd?.(ctx, a5, /** @type {any} */ ({ shiftKey: false }));
    expect(sent).toEqual([{ op: 'addBond', a: 'a1', b: 'a5', order: 1 }]);
    // An atom beyond the reach is not joined: an ordinary methyl is placed toward it.
    editor.load('CCCCCCC');
    sent.length = 0;
    const far = editor.peek().atoms.get('a7');
    template.dragStart?.(ctx, { type: 'atom', id: 'a1' }, far, /** @type {any} */ ({}));
    template.dragEnd?.(ctx, far, /** @type {any} */ ({ shiftKey: false }));
    expect(sent[0].op).toBe('placeTemplate');
    editor.load('C1CCCCC1');
    editor.dispatch({ op: 'deleteBonds', bonds: [bond.id] });
    // A hydroxyl aimed at that carbon, or an ethyl whose first atom lands on it, has nowhere to go.
    for (const key of ['OH', 'Et']) {
      ctx.options.template = key;
      sent.length = 0;
      ghost = 'unset';
      template.dragStart?.(ctx, { type: 'atom', id: 'a1' }, a6, /** @type {any} */ ({}));
      template.dragMove?.(ctx, a6, /** @type {any} */ ({ shiftKey: false }));
      expect(ghost).toBeNull();
      template.dragEnd?.(ctx, a6, /** @type {any} */ ({ shiftKey: false }));
      expect(sent).toEqual([]);
    }
  });

  it('a group on a blank canvas starts on a new carbon; beside a drawing it is refused with a reason', async () => {
    const { editor } = await makeEditor(pkg);
    editor.load('CC');
    let ghost = /** @type {any} */ ('unset');
    /** @type {any[]} */
    const results = [];
    const ctx = {
      ...context(editor),
      options: { template: 'OH' },
      setGhost: (/** @type {any} */ g) => (ghost = g),
      dispatch: (/** @type {any} */ c) => results.push(editor.dispatch(c)),
    };
    const empty = { x: 40, y: 40 };
    template.hover?.(ctx, null, empty);
    expect(ghost).toBeNull();
    template.click?.(ctx, null, empty, /** @type {any} */ ({}));
    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(false);
    expect(results[0].error.message).toMatch(/attaches to an atom/);
    expect(editor.getSmiles()).toBe('CC');
    // A ring still goes on empty canvas.
    ctx.options.template = 'benzene';
    template.click?.(ctx, null, empty, /** @type {any} */ ({}));
    expect(results[1].ok).toBe(true);
    expect(editor.getSmiles()).toBe('CC.c1ccccc1');
    // On a blank canvas the click places the group on a new carbon.
    editor.load('');
    ctx.options.template = 'OH';
    template.click?.(ctx, null, empty, /** @type {any} */ ({}));
    expect(results[2].ok).toBe(true);
    expect(editor.getSmiles()).toBe('CO');
  });

  it('a drag from empty canvas is not taken (it pans)', () => {
    expect(template.dragStart?.(/** @type {any} */ ({ options: { template: 'Me' } }), null, { x: 0, y: 0 }, /** @type {any} */ ({}))).toBe(false);
  });

  it('a ring is not aimed: a drag from an atom is not taken', () => {
    const ctx = /** @type {any} */ ({ options: { template: 'benzene' } });
    expect(template.dragStart?.(ctx, { type: 'atom', id: 'a1' }, { x: 0, y: 0 }, /** @type {any} */ ({}))).toBe(false);
  });
});

describe.each(BUILDS)('stereo tool on %s', (pkg) => {
  it('cycles a bond wedge → hash → wavy → plain, inverts an atom, and flips or fixes a double bond', async () => {
    const { stereoCommand } = await import('../src/tools/stereo.js');
    const { editor } = await makeEditor(pkg);
    editor.load('CC(N)C(=O)O');
    const ctx = context(editor);
    const a1 = editor.peek().atoms.get('a1');
    const click = (/** @type {any} */ hit, pt = a1) => {
      const cmd = stereoCommand(ctx, hit, pt);
      return cmd && editor.dispatch(cmd);
    };
    const seen = [];
    for (let i = 0; i < 4; i++) {
      expect(click({ type: 'bond', id: 'b1' })?.ok).toBe(true);
      const b1 = editor.peek().bonds.get('b1');
      seen.push(b1.stereo);
      if (b1.stereo !== 'none') expect(b1.a).toBe('a2'); // narrow end on the stereocentre, though the click was at a1
    }
    expect(seen).toEqual(['wedge', 'hash', 'either', 'none']);
    click({ type: 'bond', id: 'b1' });
    const smiles = editor.getSmiles();
    expect(click({ type: 'atom', id: 'a2' })?.ok).toBe(true);
    expect(editor.getSmiles()).not.toBe(smiles);
    editor.load('CC=CC'); // E/Z unknown: the first click fixes it as drawn, the next flips it
    expect(click({ type: 'bond', id: 'b2' })?.ok).toBe(true);
    const drawn = editor.getSmiles();
    expect(click({ type: 'bond', id: 'b2' })?.ok).toBe(true);
    expect(editor.getSmiles()).not.toBe(drawn);
    expect(stereoCommand(ctx, null, a1)).toBeNull();
  });
});
