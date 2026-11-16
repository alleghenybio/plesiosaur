// Quick-edit popover beside an atom: swap the element, add a substituent,
// change the charge, delete. One action, then it closes. It opens where it hides the fewest atoms
// and moves by its grip. Rare elements sit in a side panel, not the main row.

import { findTemplate, QUICK_GROUPS } from '../templates.js';
import { MAIN_ELEMENTS, RARE_ELEMENTS, symbolName } from '../model/elements.js';

/** Substituents: halogens are single atoms; the rest are groups. */
const ADDS = ['Me', 'Et', 'F', 'Cl', 'Br', 'OH', 'OMe', 'NH2', 'CF3', 'CN'];

/** @param {string} symbol */
const swapButton = (symbol) =>
  `<button type="button" data-action="pop:element:${symbol}" title="Change to ${symbolName(symbol)}"><span class="el-${symbol}">${symbol}</span></button>`;

/** @param {string} atomId @param {string} symbol the atom's button symbol (D for H-2) */
export function popoverHTML(atomId, symbol) {
  const swap = MAIN_ELEMENTS.filter((el) => el !== symbol).map(swapButton).join('');
  const rare = RARE_ELEMENTS.filter((el) => el !== symbol).map(swapButton).join('');
  const add = ADDS.map((key) => {
    if (QUICK_GROUPS.includes(key)) {
      const t = findTemplate(key);
      return `<button type="button" data-action="pop:group:${key}" title="Add ${t?.label}">${t?.label}</button>`;
    }
    return `<button type="button" data-action="pop:attach:${key}" title="Add ${key}"><span class="el-${key}">${key}</span></button>`;
  }).join('');
  return `<div class="popover" role="dialog" aria-label="Edit atom ${atomId}">
  <div class="grip" title="Drag to move"><span aria-hidden="true"></span></div>
  <div class="row"><span class="label">Change to</span><span class="items">${swap}<button type="button" data-action="pop:more" aria-expanded="false" title="More elements">More ▸</button></span></div>
  <div class="row"><span class="label">Add</span><span class="items">${add}</span></div>
  <div class="row"><span class="label">Charge</span><span class="items"><button type="button" data-action="pop:charge:1" title="Raise charge">⊕</button><button type="button" data-action="pop:charge:-1" title="Lower charge">⊖</button>
  <span class="spacer"></span><button type="button" data-action="pop:delete" title="Delete atom">Delete</button></span></div>
  <div class="side" role="group" aria-label="More elements" hidden>${rare}</div>
</div>`;
}
