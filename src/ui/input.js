// Pointer, wheel and keyboard handling for <flippase-editor>. Keys are handled on the element only,
// never on window or document, and only keys the editor consumes are stopped.

import { zoom } from './view.js';

const DRAG_THRESHOLD = 4; // px before a press becomes a drag

/**
 * Pasted text to import, or null if it's blank. Not trimmed: a molfile's first line (its title)
 * may be empty, as in every molfile RDKit writes. RDKit ignores space around a SMILES.
 * @param {string | null | undefined} text
 */
export function pastedInput(text) {
  return text && text.trim() ? text : null;
}

/** @param {import('../element.js').FlippaseEditor} el */
export function attachInput(el) {
  const root = /** @type {ShadowRoot} */ (el.shadowRoot);
  const viewport = /** @type {HTMLElement} */ (root.querySelector('.viewport'));
  const overlay = /** @type {SVGSVGElement} */ (root.querySelector('.overlay'));
  /** @type {{ id: number, start: { x: number, y: number }, hit: any, mode: 'none' | 'tool' | 'pan', moved: boolean, view: any } | null} */
  let press = null;

  const local = (/** @type {PointerEvent | WheelEvent} */ e) => {
    const box = viewport.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  // Buttons anywhere in the shadow tree carry data-action.
  root.addEventListener('click', (e) => {
    const target = /** @type {HTMLElement} */ (e.target).closest?.('[data-action]');
    if (!target) return;
    const action = /** @type {string} */ (target.getAttribute('data-action'));
    el.action(action);
    // The ⋯ menu closes after one action, like the popover; zoom steps keep it open for the next step.
    if (target.closest('.more-menu') && action !== 'zoom:in' && action !== 'zoom:out' && root.querySelector('.layer .more-menu')) el.closeLayer();
  });

  overlay.addEventListener('pointerdown', (e) => {
    if (!el.core || e.button > 0) return;
    el.focus({ preventScroll: true });
    if (el.popoverAtom || root.querySelector('.layer .dialog, .layer .menu')) el.closeLayer();
    const p = local(e);
    press = { id: e.pointerId, start: p, hit: el.hitAt(p, e.pointerType === 'touch'), mode: 'none', moved: false, view: el.view };
    overlay.setPointerCapture(e.pointerId);
  });

  // Delete on a hovered atom needs keyboard focus. Take it when the pointer comes in, but only if
  // nothing else on the page has it, so the editor never steals focus from a host's text field.
  overlay.addEventListener('pointerenter', () => {
    const active = document.activeElement;
    if (!active || active === document.body || active === document.documentElement) el.focus({ preventScroll: true });
  });

  overlay.addEventListener('pointermove', (e) => {
    if (!el.core) return;
    const p = local(e);
    if (!press) {
      const hit = el.hitAt(p, e.pointerType === 'touch');
      const changed = JSON.stringify(hit) !== JSON.stringify(el.hover);
      el.hover = hit;
      if (el.tool.hover && el.editable()) el.tool.hover(el.ctx, hit, el.modelPoint(p));
      else if (changed) el.drawOverlay();
      return;
    }
    if (e.pointerId !== press.id) return;
    if (!press.moved && Math.hypot(p.x - press.start.x, p.y - press.start.y) < DRAG_THRESHOLD) return;
    if (!press.moved) {
      press.moved = true;
      el.hover = null;
      const takes = el.editable() && el.tool.dragStart?.(el.ctx, press.hit, el.modelPoint(press.start), e);
      press.mode = takes ? 'tool' : press.hit ? 'none' : 'pan';
      if (press.mode === 'pan') viewport.classList.add('panning');
    }
    if (press.mode === 'tool') el.tool.dragMove?.(el.ctx, el.modelPoint(p), e);
    else if (press.mode === 'pan') {
      const v = press.view;
      el.view = { ...el.view, cx: v.cx - (p.x - press.start.x) / v.s, cy: v.cy + (p.y - press.start.y) / v.s };
      el.place();
    }
  });

  const finish = (/** @type {PointerEvent} */ e, /** @type {boolean} */ cancelled) => {
    if (!press || e.pointerId !== press.id) return;
    const p = local(e);
    const done = press;
    press = null;
    viewport.classList.remove('panning');
    if (cancelled) {
      el.ctx.setGhost(null);
      return;
    }
    if (done.mode === 'tool') el.tool.dragEnd?.(el.ctx, el.modelPoint(p), e);
    else if (!done.moved && el.editable()) el.tool.click?.(el.ctx, done.hit, el.modelPoint(p), e);
  };
  overlay.addEventListener('pointerup', (e) => finish(e, false));
  overlay.addEventListener('pointercancel', (e) => finish(e, true));
  overlay.addEventListener('pointerleave', () => {
    if (press) return;
    el.hover = null;
    if (el.ghost && !el.ghost.lasso) el.ghost = null;
    el.drawOverlay();
  });

  // The popover moves by its grip, kept inside the canvas: only the user knows which part
  // of the molecule they still want to see.
  const layer = /** @type {HTMLElement} */ (root.querySelector('.layer'));
  layer.addEventListener('pointerdown', (e) => {
    const grip = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest?.('.grip') ?? null);
    const pop = /** @type {HTMLElement | null} */ (grip?.closest('.popover') ?? null);
    if (!grip || !pop || e.button > 0) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, left: pop.offsetLeft, top: pop.offsetTop };
    grip.setPointerCapture(e.pointerId);
    const move = (/** @type {PointerEvent} */ m) => {
      const left = Math.min(Math.max(0, start.left + m.clientX - start.x), Math.max(0, viewport.clientWidth - pop.offsetWidth));
      const top = Math.min(Math.max(0, start.top + m.clientY - start.y), Math.max(0, viewport.clientHeight - pop.offsetHeight));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    };
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  });

  // Ctrl/Cmd + wheel (and trackpad pinch) zooms around the pointer; a plain wheel pans.
  viewport.addEventListener(
    'wheel',
    (e) => {
      if (!el.core) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        el.view = zoom(el.view, Math.exp(-e.deltaY / 300), local(e));
        el.render();
      } else {
        el.view = { ...el.view, cx: el.view.cx + e.deltaX / el.view.s, cy: el.view.cy - e.deltaY / el.view.s };
        el.place();
      }
    },
    { passive: false },
  );

  el.addEventListener('keydown', (e) => {
    if (keydown(el, e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  // Typing in the SMILES line makes it the user's text until Apply or Cancel.
  const smilesField = /** @type {HTMLInputElement} */ (root.querySelector('.smiles input'));
  smilesField.addEventListener('input', () => {
    el.smilesEdited = smilesField.value.trim() !== (el.getSmiles() ?? '');
    el.renderSmiles();
  });

  // Paste a SMILES or molfile onto the canvas: an undoable import.
  el.addEventListener('paste', (e) => {
    if (!el.core || el.hasAttribute('readonly') || root.querySelector('.layer .dialog')) return;
    if (e.composedPath()[0] instanceof HTMLInputElement) return; // into the SMILES line: plain text, applied on Enter
    const text = pastedInput(e.clipboardData?.getData('text'));
    if (!text) return;
    e.preventDefault();
    e.stopPropagation();
    if (el.edit({ op: 'import', input: text })) el.fitView();
  });
}

/**
 * Handle one key. Returns true if the editor consumed it.
 * @param {import('../element.js').FlippaseEditor} el
 * @param {KeyboardEvent} e
 */
function keydown(el, e) {
  if (!el.core) return false;
  const root = /** @type {ShadowRoot} */ (el.shadowRoot);
  const inField = e.composedPath()[0] instanceof HTMLTextAreaElement || e.composedPath()[0] instanceof HTMLInputElement;
  const mod = e.metaKey || e.ctrlKey;
  // The SMILES line: Enter applies; Escape drops typed text, and is only consumed if there was some.
  if (e.composedPath()[0] === root.querySelector('.smiles input')) {
    if (e.key === 'Enter') {
      el.applySmiles();
      return true;
    }
    if (e.key === 'Escape' && el.smilesEdited) {
      el.cancelSmiles();
      return true;
    }
  }
  if (e.key === 'Escape') {
    if (!root.querySelector('.layer')?.childElementCount && el.core.peekProposal()) return el.reject();
    const open = root.querySelector('.layer')?.childElementCount || el.ghost || el.selection.size;
    if (!open) return false;
    el.closeLayer();
    el.ctx.setGhost(null);
    if (el.selection.size && !root.querySelector('.layer')?.childElementCount) el.ctx.select([]);
    el.focus();
    return true;
  }
  if (inField) {
    if (e.key === 'Enter' && mod) {
      const dialog = root.querySelector('.layer .dialog [data-action^="dialog:"]');
      if (dialog) el.action(/** @type {string} */ (dialog.getAttribute('data-action')));
      return true;
    }
    return false;
  }
  if (mod && e.key.toLowerCase() === 'z') {
    if (e.shiftKey) el.redo();
    else el.undo();
    return true;
  }
  if (mod && e.key.toLowerCase() === 'y') {
    el.redo();
    return true;
  }
  if (mod && e.key.toLowerCase() === 'c') {
    el.copySmiles();
    return true;
  }
  if (mod || e.altKey || el.hasAttribute('readonly')) return false;
  // Edits come from clicks, tools and the popover, not hover + key. Delete is the exception.
  const hover = el.hover;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (hover?.type === 'atom') el.edit({ op: 'deleteAtoms', atoms: [hover.id] });
    else if (hover?.type === 'bond') el.edit({ op: 'deleteBonds', bonds: [hover.id] });
    else if (el.selection.size) el.edit({ op: 'deleteAtoms', atoms: [...el.selection] });
    else return false;
    el.hover = null;
    return true;
  }
  return false;
}
