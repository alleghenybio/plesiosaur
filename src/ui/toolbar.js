// Toolbar and template palette markup. Buttons carry data-action; the element handles clicks.

import { TEMPLATES, templateName } from '../templates.js';
import { MAIN_ELEMENTS, symbolName } from '../model/elements.js';

/** @param {string} action @param {string} label @param {string} title @param {string} [cls] */
const button = (action, label, title, cls = '') =>
  `<button type="button" data-action="${action}" title="${title}" aria-label="${title}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;

const SEP = '<span class="sep" role="separator"></span>';
const WEDGE = '<svg class="wedge-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 13.5 L14.5 3 L15 5.2 Z" fill="currentColor"/></svg>';
const LINE = '<svg class="wedge-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 10.5 H14" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>';
const BIN = '<svg class="wedge-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 5.5 H13 M6.5 5.5 V4 H9.5 V5.5 M4.5 5.5 L5.2 14 H10.8 L11.5 5.5 M7 8 V11.8 M9 8 V11.8" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// A block eraser rubs out one thing; the bin empties the canvas.
const ERASER = '<svg class="wedge-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6.2 13 L2.6 9.4 L9.4 2.6 L13.9 7.1 L8 13 Z M5.5 6.5 L10 11 M4 13.6 H14" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const GAP = '<span class="sep gap" role="separator"></span>'; // stays a short divider in the ⋯ menu
// A group wraps onto the next row as a whole, so a narrow toolbar never strands one button.
/** @param {string} html */
const group = (html) => `<span class="group">${html}</span>`;

/** @param {{ compact: boolean, done: boolean }} opts */
export function toolbarHTML(opts) {
  const tools = [
    button('tool:select', 'Select', 'Select, move, quick edit (click an atom)'),
    button('tool:bond:1', LINE, 'Single bond'),
    button('tool:bond:2', '=', 'Double bond'),
    button('tool:bond:3', '≡', 'Triple bond'),
    opts.compact ? '' : button('tool:chain', '⌇', 'Chain: drag from an atom'),
    // One stereo tool, as in JSME. The icon is a solid wedge.
    button('tool:stereo', WEDGE, 'Stereo: click a bond for wedge → hash → wavy → plain; an atom to invert it; a double bond to flip E/Z'),
    // Drawn as on structures, so they don't read as zoom buttons.
    button('tool:charge:1', '⊕', 'Raise charge: click an atom'),
    button('tool:charge:-1', '⊖', 'Lower charge: click an atom'),
    button('tool:eraser', ERASER, 'Eraser: click an atom or bond to delete it'),
  ];
  const history = [
    button('undo', '↶', 'Undo (Ctrl/Cmd+Z)'),
    button('redo', '↷', 'Redo (Shift+Ctrl/Cmd+Z)'),
    // An icon, not the word: "Clear" beside "Clean" is easy to misread.
    button('clear', BIN, 'Clear all: empty the canvas'),
  ];
  const arrange = opts.compact
    ? [button('clean', 'Clean', 'Clean up the layout')]
    : [
        button('clean', 'Clean', 'Clean up the layout'),
        button('rotate:15', '↺', 'Rotate 15° counter-clockwise (selection or all)'),
        button('rotate:-15', '↻', 'Rotate 15° clockwise (selection or all)'),
        button('flip:horizontal', '⇋', 'Flip left–right (keeps stereo)'),
        button('flip:vertical', '⇅', 'Flip top–bottom (keeps stereo)'),
      ];
  const view = [
    button('toggle:diff', 'Diff', 'Show changes since the molecule was loaded'),
    opts.compact ? '' : button('toggle:labels', 'R/S', 'Show R/S and E/Z labels'),
    button('toggle:smiles', 'SMILES', 'Show or hide the SMILES line (copy and paste live there)'),
  ];
  // Zoom steps are one control; Fit is a different action and stands apart.
  const zoom = [
    `<span class="zoom" role="group" aria-label="Zoom">${button('zoom:out', '−', 'Zoom out')}<span class="zoom-label" aria-hidden="true">Zoom</span>${button('zoom:in', '+', 'Zoom in')}</span>`,
    button('zoom:fit', 'Fit', 'Show the whole molecule'),
  ];
  const done = opts.done ? ['<span class="spacer"></span>', button('cancel', 'Cancel', 'Cancel'), button('done', 'Done', 'Done', 'primary')] : [];
  // In a narrow editor the drawing tools stay in one scrolling row and the rest moves behind ⋯
  // (styles.js); in a wide one .row and .overflow lay out as if they weren't there.
  // Copy and Paste sit on the SMILES line.
  const overflow = [arrange.join(''), view.join(''), zoom.join(GAP)].map(group).join(SEP);
  const more = `<button type="button" class="more" data-action="menu:more" title="More tools" aria-label="More tools" aria-haspopup="menu">⋯</button>`;
  return `<div class="toolbar" role="toolbar" aria-label="Molecule editor tools"><div class="row">${[
    tools.join(''), history.join(''),
  ].map(group).join(SEP)}<span class="overflow">${SEP}${overflow}</span></div>${more}${done.join('')}</div>`;
}

/**
 * @param {'atoms' | 'groups' | 'rings'} tab
 * @param {(key: string) => { svg: string, hetero: boolean } | null} ring a ring button's drawing (null before RDKit is set up)
 */
export function paletteHTML(tab, ring) {
  const tabs = /** @type {const} */ ([['atoms', 'Atoms'], ['groups', 'Groups'], ['rings', 'Rings']])
    .map(([key, label]) => `<button type="button" class="tab" role="tab" data-action="tab:${key}" aria-selected="${tab === key}">${label}</button>`)
    .join('');
  let items = '';
  if (tab === 'atoms') {
    items = MAIN_ELEMENTS.map((el) => button(`tool:atom:${el}`, `<span class="el-${el}">${el}</span>`, symbolName(el))).join('');
  } else if (tab === 'groups') {
    items = TEMPLATES.filter((t) => t.category === 'group')
      .map((t) => button(`tool:template:${t.key}`, t.label, templateName(t)))
      .join('');
  } else {
    // Ring buttons are drawings, named on hover; heterocycles follow the carbocycles.
    let hetero = false;
    items = TEMPLATES.filter((t) => t.category === 'ring')
      .map((t) => {
        const icon = ring(t.key);
        const sep = icon && icon.hetero && !hetero ? SEP : '';
        hetero ||= Boolean(icon?.hetero);
        return sep + button(`tool:template:${t.key}`, icon?.svg ?? t.label, t.label, icon ? 'ring' : '');
      })
      .join('');
  }
  return `<div class="palette" role="tablist" aria-label="Templates">${tabs}<span class="sep"></span>${items}</div>`;
}
