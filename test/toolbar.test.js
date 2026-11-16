// Toolbar markup: every action appears once, and a narrow editor keeps the drawing tools in its
// one row while the rest goes behind ⋯.

import { describe, it, expect } from 'vitest';
import { toolbarHTML } from '../src/ui/toolbar.js';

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
});
