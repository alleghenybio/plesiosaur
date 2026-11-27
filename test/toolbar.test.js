// Toolbar markup: every action appears once, and a narrow editor keeps the drawing tools in its
// one row while the rest goes behind ⋯.

import { describe, it, expect } from 'vitest';
import { toolbarHTML, paletteHTML } from '../src/ui/toolbar.js';
import { popoverHTML } from '../src/ui/popover.js';

/** @param {string} html */
const actions = (html) => [...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);

describe('toolbar', () => {
  for (const compact of [false, true]) {
    for (const done of [false, true]) {
      it(`lists each action once (compact ${compact}, done ${done})`, () => {
        const all = actions(toolbarHTML({ compact, done }));
        expect(new Set(all).size).toBe(all.length);
        expect(all.includes('done')).toBe(done);
      });
    }
  }

  it('keeps drawing tools and undo in the row and the rest behind ⋯', () => {
    const html = toolbarHTML({ compact: false, done: true });
    const [row, after] = html.split('<span class="overflow">');
    const [overflow, outside] = after.split('</div>');
    expect(actions(row)).toEqual([
      'tool:select', 'tool:bond:1', 'tool:bond:2', 'tool:bond:3', 'tool:chain', 'tool:stereo',
      'tool:charge:1', 'tool:charge:-1', 'tool:eraser', 'undo', 'redo', 'clear',
    ]);
    expect(actions(overflow)).toEqual([
      'clean', 'rotate:15', 'rotate:-15', 'flip:horizontal', 'flip:vertical',
      'toggle:diff', 'toggle:labels', 'toggle:smiles', 'zoom:out', 'zoom:in', 'zoom:fit',
    ]);
    expect(actions(outside)).toEqual(['menu:more', 'cancel', 'done']);
  });

  it('has Clear all in every toolbar, beside undo and redo', () => {
    for (const compact of [false, true]) {
      expect(toolbarHTML({ compact, done: false })).toMatch(/data-action="redo"[^>]*>[^<]*<\/button><button[^>]*data-action="clear"[^>]*title="Clear all[^"]*"[^>]*><svg/);
    }
  });

  it('groups the zoom steps and sets Fit apart', () => {
    const html = toolbarHTML({ compact: false, done: false });
    expect(html).toMatch(/<span class="zoom" role="group" aria-label="Zoom">.*zoom:out.*Zoom<\/span>.*zoom:in.*<\/span><span class="sep gap"[^>]*><\/span><button[^>]*zoom:fit/);
  });

  it('wraps whole groups, never a lone button', () => {
    /** @param {string} html each group span's actions, in order */
    const groups = (html) => html.split('<span class="group">').slice(1).map((part) => {
      let depth = 1;
      for (const m of part.matchAll(/<span\b|<\/span>/g)) {
        depth += m[0] === '</span>' ? -1 : 1;
        if (depth === 0) return actions(part.slice(0, m.index));
      }
      throw new Error('unclosed group');
    });
    for (const compact of [false, true]) {
      const html = toolbarHTML({ compact, done: true });
      const grouped = groups(html);
      expect(grouped.at(-1)).toEqual(['zoom:out', 'zoom:in', 'zoom:fit']);
      expect(grouped.flat()).toEqual(actions(html).filter((a) => !['menu:more', 'cancel', 'done'].includes(a)));
    }
  });

  it('offers the drug-discovery elements and deuterium, and no metals or counter-ions', () => {
    const expected = ['C', 'N', 'O', 'S', 'P', 'H', 'D', 'F', 'Cl', 'Br', 'I', 'B', 'Si', 'Se'];
    const palette = actions(paletteHTML('atoms', () => null)).filter((a) => a.startsWith('tool:atom:'));
    expect(palette).toEqual(expected.map((el) => `tool:atom:${el}`));
    expect(actions(paletteHTML('atoms', () => null)).some((a) => a.startsWith('menu:'))).toBe(false);
    // The popover leaves out the atom's own element.
    const swaps = actions(popoverHTML('a1', 'C')).filter((a) => a.startsWith('pop:element:'));
    expect(swaps).toEqual(expected.filter((el) => el !== 'C').map((el) => `pop:element:${el}`));
    expect(actions(popoverHTML('a1', 'C'))).not.toContain('pop:more');
  });

  it('names atoms, groups and rings in full on hover', () => {
    /** @param {string} html @param {string} action */
    const title = (html, action) => html.match(new RegExp(`data-action="${action}" title="([^"]*)"`))?.[1];
    const atoms = paletteHTML('atoms', () => null);
    expect(title(atoms, 'tool:atom:O')).toBe('Oxygen');
    expect(title(atoms, 'tool:atom:D')).toBe('Deuterium');
    expect(title(atoms, 'tool:atom:Cl')).toBe('Chlorine');
    const groups = paletteHTML('groups', () => null);
    expect(title(groups, 'tool:template:Me')).toBe('Methyl');
    expect(title(groups, 'tool:template:CF3')).toBe('Trifluoromethyl');
    // Group names, not names of whole molecules (methylamine is CH3NH2); the two amides
    // are told apart by which end attaches.
    expect(title(groups, 'tool:template:NHMe')).toBe('Methylamino');
    expect(title(groups, 'tool:template:NMe2')).toBe('Dimethylamino');
    expect(title(groups, 'tool:template:NHAc')).toBe('Acetamido');
    expect(title(groups, 'tool:template:CONH2')).toBe('Primary amide');
    expect(title(groups, 'tool:template:oxo')).toBe('Carbonyl');
    expect(title(paletteHTML('rings', () => null), 'tool:template:thiazole')).toBe('Thiazole');
    const pop = popoverHTML('a1', 'C');
    expect(title(pop, 'pop:element:N')).toBe('Change to nitrogen');
    expect(title(pop, 'pop:group:OMe')).toBe('Add methoxy');
    expect(title(pop, 'pop:attach:F')).toBe('Add fluorine');
    // No button falls back to a bare symbol or abbreviation.
    for (const html of [atoms, groups]) {
      for (const [, label, name] of html.matchAll(/data-action="tool:[^"]+" title="([^"]*)" aria-label="([^"]*)"/g)) {
        expect(label).toBe(name);
        expect(label.length).toBeGreaterThan(3);
      }
    }
  });
});
