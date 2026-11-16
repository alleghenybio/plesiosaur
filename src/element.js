// <flippase-editor>: the only host-facing code. Shadow DOM, attributes,
// methods and lifecycle events. Edits go through the core's dispatch; RDKit comes from useRDKit().

import { createBridge } from './rdkit/bridge.js';
import { missingRDKit } from './rdkit/required.js';
import { createCore } from './core.js';
import { depict } from './render/depict.js';
import { DEFAULT_STYLE, styleOptions, mergeLook } from './theme/style.js';
import { STYLES } from './ui/styles.js';
import { toolbarHTML, paletteHTML } from './ui/toolbar.js';
import { popoverHTML } from './ui/popover.js';
import { cssToRgb, tint } from './ui/colors.js';
import { toModel, fit, zoom, hitTest, overlaySVG, rotateHandle, popoverSpot, DEFAULT_SCALE } from './ui/view.js';
import { bondLength } from './geometry/placement.js';
import { atomSpec, buttonSymbol, RARE_ELEMENTS, symbolName } from './model/elements.js';
import { ringIcon } from './ui/icons.js';
import { removedParts } from './geometry/ghosts.js';
import { findTemplate } from './templates.js';
import { TOOLS } from './tools/index.js';
import { attachInput } from './ui/input.js';

/** @type {ReturnType<typeof createBridge> | null} */
let bridge = null;
/** @type {Set<FlippaseEditor>} */
const waiting = new Set();

export const Flippase = {
  /**
   * Hand flippase an initialized RDKit.js module. Checks every function flippase needs.
   * @param {any} RDKit
   * @returns {{ ok: boolean, missing?: string[] }}
   */
  useRDKit(RDKit) {
    const missing = missingRDKit(RDKit);
    if (missing.length) {
      for (const el of waiting) el.fail('rdkit-missing', `RDKit.js lacks functions flippase needs: ${missing.join(', ')}.`);
      return { ok: false, missing };
    }
    bridge = createBridge(RDKit);
    for (const el of waiting) el.start();
    waiting.clear();
    return { ok: true };
  },
};

const NO_RDKIT = 'RDKit.js has not been set up: call Flippase.useRDKit(RDKit) first.';

export class FlippaseEditor extends HTMLElement {
  static get observedAttributes() {
    return ['toolbar', 'readonly', 'show-done', 'hide-smiles'];
  }

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLES}</style>
<div class="frame">
  <div class="bar"></div>
  <div class="smiles" hidden>
    <label><span>SMILES</span><input type="text" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="SMILES" placeholder="Type or paste a SMILES, then press Enter"></label>
    <button type="button" class="primary" data-action="smiles:apply" title="Replace the drawing with this SMILES (undoable)" hidden>Apply</button>
    <button type="button" data-action="smiles:cancel" title="Back to the drawing's SMILES" hidden>Cancel</button>
    <button type="button" data-action="smiles:copy" title="Copy SMILES (Ctrl/Cmd+C on the canvas)">Copy</button>
    <button type="button" data-action="import" title="Paste a SMILES or molfile (Ctrl/Cmd+V on the canvas)">Paste</button>
    <button type="button" class="hide" data-action="toggle:smiles" title="Hide the SMILES line (the toolbar's SMILES button brings it back)" aria-label="Hide the SMILES line">✕</button>
  </div>
  <div class="viewport">
    <div class="depiction"></div>
    <div class="empty" hidden></div>
    <svg class="overlay" xmlns="http://www.w3.org/2000/svg"></svg>
    <div class="layer"></div>
    <div class="proposal" role="group" aria-label="Proposed change" hidden></div>
  </div>
  <div class="footer" aria-live="polite"></div>
</div>`;
    /** @type {(() => Record<string, unknown>) | null} host hook for the depiction's look */
    this.drawOptions = null;
    this.$ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (root.querySelector(sel));
    /** @type {ReturnType<typeof createCore> | null} */
    this.core = null;
    this.view = { s: DEFAULT_SCALE, cx: 0, cy: 0, w: 0, h: 0 };
    this.needsFit = true;
    /** @type {import('./render/depict.js').Depiction | null} */
    this.depiction = null;
    this.toolKey = 'select';
    /** @type {import('./tools/context.js').ToolContext['options']} */
    this.options = { element: 'C', order: 1, template: 'benzene', charge: 1 };
    /** @type {Set<string>} */
    this.selection = new Set();
    /** @type {import('./tools/context.js').Hit} */
    this.hover = null;
    /** @type {import('./tools/context.js').Ghost | null} */
    this.ghost = null;
    /** @type {'atoms' | 'groups' | 'rings'} */
    this.tab = 'atoms';
    this.showDiff = false;
    this.stereoLabels = false;
    // The SMILES line: live from the drawing; typed text waits for Apply.
    this.showSmiles = !this.hasAttribute('hide-smiles');
    this.smilesEdited = false;
    /** @type {{ atom: string, timer: number } | null} */
    this.flash = null;
    /** @type {any[]} */
    this.fixes = [];
    /** @type {{ accent: number[], add: number[], change: number[], error: number[], fg: number[] | null }} */
    // Added blue, changed orange: apart for every common colour-vision type.
    this.theme = { accent: [0.15, 0.39, 0.92], add: [0.15, 0.39, 0.92], change: [0.85, 0.47, 0.02], error: [0.86, 0.15, 0.15], fg: null };
    this.ctx = this.toolContext();
    this.renderBar();
    attachInput(this);
  }

  connectedCallback() {
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this.resizer = new ResizeObserver(() => this.resized());
    this.resizer.observe(this.$('.viewport'));
    // Any attribute change on <html> (data-theme, class …) may change the host's tokens.
    this.themeWatch = new MutationObserver(() => this.refreshTheme());
    this.themeWatch.observe(document.documentElement, { attributes: true });
    if (bridge) this.start();
    else {
      waiting.add(this);
      queueMicrotask(() => {
        if (!bridge && this.isConnected) this.fail('no-rdkit', NO_RDKIT);
      });
    }
  }

  disconnectedCallback() {
    this.resizer?.disconnect();
    this.themeWatch?.disconnect();
    waiting.delete(this);
    if (this.flash) clearTimeout(this.flash.timer);
    this.flash = null;
  }

  attributeChangedCallback(/** @type {string} */ name) {
    if (name === 'hide-smiles') this.showSmiles = !this.hasAttribute('hide-smiles');
    this.renderBar();
    this.renderSmiles();
  }

  /** @internal Called once RDKit is available. */
  start() {
    if (!this.core && bridge) {
      this.core = createCore(bridge);
      this.$('.footer').textContent = '';
      this.renderBar(); // ring buttons are drawn from RDKit's reading of each template
      this.refreshTheme();
      this.emit('flippase-ready', {});
    }
  }

  /** @internal @param {string} code @param {string} message */
  fail(code, message) {
    const footer = this.$('.footer');
    footer.innerHTML = '';
    const p = document.createElement('span');
    p.className = 'message';
    p.textContent = message;
    footer.append(p);
    this.emit('flippase-error', { code, message });
  }

  // ---------- public API ----------

  /** @param {string} input SMILES or molfile @param {{ format?: 'auto' | 'smiles' | 'molblock' }} [_opts] */
  load(input, _opts) {
    if (!this.core) return { ok: false, error: { code: 'no-rdkit', message: NO_RDKIT } };
    this.dropProposal();
    const result = this.core.load(input);
    if (!result.ok) {
      this.emit('flippase-error', /** @type {any} */ (result.error));
      return result;
    }
    this.selection.clear();
    this.closeLayer();
    this.smilesEdited = false;
    this.needsFit = true;
    this.fitView();
    return result;
  }

  getSmiles() {
    return this.core?.getSmiles() ?? null;
  }

  /** @param {{ atomMaps?: boolean }} [opts] `atomMaps`: each atom's ID number as its atom-map number */
  getMolblock(opts) {
    return this.core?.getMolblock(opts) ?? null;
  }

  isValid() {
    return this.core?.isValid() ?? { valid: false, message: NO_RDKIT };
  }

  /** @param {object} cmd */
  dispatch(cmd) {
    if (!this.core) return { ok: false, error: { code: 'no-rdkit', message: NO_RDKIT } };
    this.dropProposal();
    const result = this.core.dispatch(cmd);
    if (result.ok) this.afterChange();
    return result;
  }

  /** With a proposal open, undo rejects it and goes no further. */
  undo() {
    if (this.core?.peekProposal()) return this.reject();
    const done = this.core?.undo() ?? false;
    if (done) this.afterChange();
    return done;
  }

  redo() {
    this.dropProposal();
    const done = this.core?.redo() ?? false;
    if (done) this.afterChange();
    return done;
  }

  canUndo() {
    return this.core?.canUndo() ?? false;
  }

  canRedo() {
    return this.core?.canRedo() ?? false;
  }

  getState() {
    return this.core?.getState() ?? { atoms: [], bonds: [] };
  }

  getDiff() {
    return this.core?.getDiff() ?? { added: { atoms: [], bonds: [] }, removed: { atoms: [], bonds: [] }, changed: [] };
  }

  clear() {
    if (!this.core) return { ok: false, error: { code: 'no-rdkit', message: NO_RDKIT } };
    this.dropProposal();
    const result = this.core.clear();
    if (result.ok) this.afterChange();
    return result;
  }

  /**
   * Show commands as a proposed change, with Accept and Reject. Nothing is applied until it
   * is accepted; any edit, undo or load rejects it. Refused if a command is malformed or RDKit
   * rejects the result.
   * @param {object[]} commands
   * @param {{ label?: string }} [opts]
   */
  propose(commands, opts) {
    return this.openProposal((core) => core.propose(commands, opts));
  }

  /**
   * Show a whole molecule from a host as a proposed change: a molfile whose atom-map numbers
   * are this editor's atom IDs (as written by `getMolblock({ atomMaps: true })`). Unmapped atoms are
   * additions; atoms it leaves out are removals. Refused if the result can't be reproduced exactly.
   * @param {string} molblock
   * @param {{ label?: string }} [opts]
   */
  proposeStructure(molblock, opts) {
    return this.openProposal((core) => core.proposeStructure(molblock, opts));
  }

  /** @internal Open a proposal made by `make`, replacing (and announcing the rejection of) any open one. */
  openProposal(/** @type {(core: any) => any} */ make) {
    if (!this.core) return { ok: false, error: { code: 'no-rdkit', message: NO_RDKIT } };
    if (this.hasAttribute('readonly')) return { ok: false, error: { code: 'readonly', message: 'The editor is read-only' } };
    const open = this.core.getProposal();
    const result = make(this.core);
    if (!result.ok) return result;
    if (open) this.emit('flippase-proposal', { outcome: 'rejected', label: open.label });
    this.closeLayer();
    this.selection.clear();
    this.hover = null;
    this.ghost = null;
    this.render();
    return result;
  }

  /** Apply the open proposal as one undo step. */
  accept() {
    const open = this.core?.getProposal();
    if (!this.core || !open) return { ok: false, error: { code: 'no-proposal', message: 'There is no open proposal' } };
    const result = this.core.accept();
    this.emit('flippase-proposal', { outcome: result.ok ? 'accepted' : 'rejected', label: open.label });
    this.afterChange();
    return result;
  }

  /** Discard the open proposal. True if there was one. */
  reject() {
    const open = this.core?.getProposal();
    if (!this.core || !open) return false;
    this.core.reject();
    this.emit('flippase-proposal', { outcome: 'rejected', label: open.label });
    this.render();
    return true;
  }

  /** @internal Starting an edit rejects an open proposal. */
  dropProposal() {
    const open = this.core?.getProposal();
    if (!open) return;
    /** @type {any} */ (this.core).reject();
    this.emit('flippase-proposal', { outcome: 'rejected', label: open.label });
  }

  /** @internal False while read-only or while a proposal is shown: the canvas only pans and zooms. */
  editable() {
    return !this.hasAttribute('readonly') && !this.core?.peekProposal();
  }

  /** @internal The model on screen: the open proposal's, else the molecule's. */
  shown() {
    const core = /** @type {ReturnType<typeof createCore>} */ (this.core);
    return core.peekProposal() ?? core.peek();
  }

  /** Re-read the --flippase-* properties and drawOptions, then redraw. */
  refreshTheme() {
    const cs = getComputedStyle(this);
    const read = (/** @type {string} */ name, /** @type {number[]} */ fallback) => cssToRgb(cs.getPropertyValue(name)) ?? fallback;
    this.theme = {
      accent: read('--flippase-accent', this.theme.accent),
      add: read('--flippase-diff-add', this.theme.add),
      change: read('--flippase-diff-change', this.theme.change),
      error: read('--flippase-error', this.theme.error),
      fg: cssToRgb(cs.getPropertyValue('--flippase-fg')),
    };
    this.render();
  }

  // ---------- drawing ----------

  /** @internal */
  afterChange() {
    const model = this.core?.peek();
    if (model) for (const id of [...this.selection]) if (!model.atoms.has(id)) this.selection.delete(id);
    if (this.depiction === null) this.needsFit = true;
    if (this.needsFit) this.fitView();
    else this.render();
  }

  /** @internal */
  fitView() {
    if (!this.core || this.view.w === 0) return;
    this.view = fit(this.view, this.shown());
    this.needsFit = this.shown().atoms.size === 0;
    this.render();
  }

  /** @internal Re-render the depiction (RDKit) and everything around it. */
  render() {
    if (!this.core || this.view.w === 0) return;
    const model = this.shown();
    const empty = this.$('.empty');
    if (model.atoms.size === 0) {
      this.depiction = null;
      this.$('.depiction').innerHTML = '';
      empty.hidden = false;
      empty.textContent = this.hasAttribute('readonly') ? '' : 'Click to draw, or paste a SMILES (Ctrl/Cmd+V)';
    } else {
      empty.hidden = true;
      const look = mergeLook(styleOptions(DEFAULT_STYLE, this.theme.fg ?? undefined), safeCall(this.drawOptions));
      this.depiction = depict(/** @type {any} */ (bridge), model, {
        s: this.view.s,
        look,
        stereoLabels: this.stereoLabels,
        highlight: this.highlights(),
      });
      if (this.depiction && Math.abs(this.depiction.s - this.view.s) > 1e-6) this.view = { ...this.view, s: this.depiction.s };
      this.$('.depiction').innerHTML = this.depiction?.svg ?? '';
    }
    this.place();
    this.renderFooter();
    this.renderProposal();
    this.renderSmiles();
    this.renderBarState();
  }

  /** @internal Move the depiction so model point (cx, cy) is at the centre; redraw the overlay. */
  place() {
    const d = this.depiction;
    const { w, h, cx, cy } = this.view;
    if (d) {
      const ox = w / 2 - d.s * cx - d.tx;
      const oy = h / 2 + d.s * cy - d.ty;
      this.$('.depiction').style.transform = `translate(${ox}px, ${oy}px)`;
    }
    this.drawOverlay();
  }

  /** @internal */
  drawOverlay() {
    if (!this.core) return;
    const proposed = this.core.peekProposal();
    const handle = this.toolKey === 'select' && this.editable() ? rotateHandle(this.view, this.core.peek(), this.selection) : null;
    // Removed atoms as dashed ghosts: against the current molecule for a proposal, against
    // the molecule as loaded in Diff view.
    const removed = proposed ? removedParts(this.core.getState(), proposed)
      : this.showDiff ? removedParts(this.core.peekParent(), this.core.peek()) : null;
    // In Diff view the selection is outlined, not filled, so it never reads as "added".
    const selected = !proposed && this.showDiff ? [...this.selection] : null;
    this.$('.overlay').innerHTML = overlaySVG(this.view, this.shown(), { hover: this.hover, ghost: this.ghost, handle, removed, selected });
  }

  /** @internal RDKit highlight colours by ID: selection, diff, and a refused atom. */
  highlights() {
    /** @type {Map<string, number[]>} */
    const atoms = new Map();
    /** @type {Map<string, number[]>} */
    const bonds = new Map();
    const proposal = this.core?.getProposal();
    // A proposal always shows what it would change, against the current molecule.
    if (proposal || (this.showDiff && this.core)) {
      const diff = proposal ? proposal.diff : /** @type {any} */ (this.core).getDiff();
      for (const id of diff.added.atoms) atoms.set(id, tint(this.theme.add, 0.6));
      for (const id of diff.added.bonds) bonds.set(id, tint(this.theme.add, 0.6));
      for (const c of diff.changed) {
        if (c.atom) atoms.set(/** @type {string} */ (c.atom), tint(this.theme.change, 0.55));
        if (c.bond) bonds.set(/** @type {string} */ (c.bond), tint(this.theme.change, 0.55));
      }
    }
    if (proposal) return { atoms, bonds };
    if (this.showDiff) {
      if (this.flash) atoms.set(this.flash.atom, tint(this.theme.error, 0.45));
      return { atoms, bonds }; // the selection is drawn as outlines on the overlay
    }
    const model = this.core?.peek();
    for (const id of this.selection) atoms.set(id, tint(this.theme.accent, 0.6));
    if (model) {
      for (const b of model.bonds.values()) if (this.selection.has(b.a) && this.selection.has(b.b)) bonds.set(b.id, tint(this.theme.accent, 0.6));
    }
    if (this.flash) atoms.set(this.flash.atom, tint(this.theme.error, 0.45));
    return { atoms, bonds };
  }

  /** @internal */
  renderFooter() {
    const footer = this.$('.footer');
    if (!this.core) return;
    const parts = [];
    const f = this.core.peek().atoms.size ? this.core.formula() : null;
    if (f) parts.push(`<span>${escapeText(f.formula)}</span><span>MW ${f.mw.toFixed(2)}</span><span>Valid per RDKit sanitization</span>`);
    if (this.showDiff) {
      // Only the counts that aren't zero; "No changes" when nothing differs from the molecule as loaded.
      const d = this.core.getDiff();
      const atoms = (/** @type {number} */ n) => `${n} atom${n === 1 ? '' : 's'}`;
      const counts = [];
      if (d.added.atoms.length) counts.push(`<span class="add">+${atoms(d.added.atoms.length)}</span>`);
      if (d.changed.length) counts.push(`<span class="change">${d.changed.length} changed</span>`);
      if (d.removed.atoms.length) counts.push(`<span class="removed">${atoms(d.removed.atoms.length)} removed</span>`);
      if (!counts.length) counts.push(d.added.bonds.length || d.removed.bonds.length ? '<span>bonds only</span>' : '<span>No changes</span>');
      parts.push(counts.join(''));
    }
    footer.innerHTML = parts.join('');
  }

  /** @internal The SMILES line follows the drawing, except while the user is typing in it. */
  renderSmiles() {
    const row = this.$('.smiles');
    const input = /** @type {HTMLInputElement} */ (row.querySelector('input'));
    row.hidden = !this.showSmiles || this.getAttribute('toolbar') === 'none';
    input.readOnly = this.hasAttribute('readonly');
    /** @type {HTMLElement} */ (row.querySelector('[data-action="import"]')).hidden = this.hasAttribute('readonly');
    if (!this.smilesEdited) input.value = this.getSmiles() ?? '';
    for (const b of row.querySelectorAll('[data-action="smiles:apply"], [data-action="smiles:cancel"]')) {
      /** @type {HTMLElement} */ (b).hidden = !this.smilesEdited;
    }
  }

  /** @internal Typed text replaces the drawing only on Apply or Enter: one undoable import. */
  applySmiles() {
    const input = /** @type {HTMLInputElement} */ (this.$('.smiles input'));
    const text = input.value.trim();
    if (!text || text === this.getSmiles()) return this.cancelSmiles();
    if (!this.edit({ op: 'import', input: text })) return undefined; // the refusal notice explains
    this.smilesEdited = false;
    this.fitView();
    return this.renderSmiles();
  }

  /** @internal */
  cancelSmiles() {
    this.smilesEdited = false;
    this.renderSmiles();
  }

  /** @internal The bar under an open proposal: its label, what it changes, Reject and Accept. */
  renderProposal() {
    const bar = this.$('.proposal');
    const p = this.core?.getProposal();
    bar.hidden = !p;
    if (!p) {
      bar.replaceChildren();
      return;
    }
    const n = (/** @type {number} */ k, /** @type {string} */ what) => `${k} ${what}${k === 1 ? '' : 's'}`;
    const parts = [];
    if (p.diff.added.atoms.length) parts.push(`<span class="add">+${n(p.diff.added.atoms.length, 'atom')}</span>`);
    if (p.diff.changed.length) parts.push(`<span class="change">${p.diff.changed.length} changed</span>`);
    if (p.diff.removed.atoms.length) parts.push(`<span class="removed">${n(p.diff.removed.atoms.length, 'atom')} removed</span>`);
    if (!parts.length) parts.push('<span>bonds only</span>');
    const before = this.core?.peek().atoms.size ? this.core.formula() : null;
    const after = this.core?.proposalFormula();
    if (before && after) parts.push(`<span>MW ${before.mw.toFixed(2)} → ${after.mw.toFixed(2)}</span>`);
    bar.innerHTML = `<span class="title"></span><span class="summary">${parts.join(' · ')}</span>` +
      '<button type="button" data-action="proposal:reject" title="Discard the proposal (Esc)">Reject</button>' +
      '<button type="button" class="primary" data-action="proposal:accept" title="Apply it as one undoable step">Accept</button>';
    /** @type {HTMLElement} */ (bar.querySelector('.title')).textContent = p.label || 'Proposed change';
  }

  // ---------- toolbar ----------

  /** @internal */
  renderBar() {
    const mode = this.getAttribute('toolbar') ?? 'full';
    const bar = this.$('.bar');
    if (mode === 'none' || this.hasAttribute('readonly')) {
      bar.innerHTML = '';
      return;
    }
    const compact = mode === 'compact';
    const icon = (/** @type {string} */ key) => {
      const t = findTemplate(key);
      return bridge && t ? ringIcon(key, bridge.template(t.smiles)) : null;
    };
    bar.innerHTML = toolbarHTML({ compact, done: this.hasAttribute('show-done') }) + paletteHTML(this.tab, icon);
    this.renderBarState();
  }

  /** @internal */
  renderBarState() {
    for (const b of this.shadowRoot?.querySelectorAll('.bar button[data-action]') ?? []) {
      const action = /** @type {string} */ (b.getAttribute('data-action'));
      if (action.startsWith('tool:')) b.setAttribute('aria-pressed', String(action === `tool:${this.toolKey}`));
      if (action === 'menu:rare') b.setAttribute('aria-pressed', String(RARE_ELEMENTS.some((el) => this.toolKey === `atom:${el}`)));
      if (action === 'toggle:diff') b.setAttribute('aria-pressed', String(this.showDiff));
      if (action === 'toggle:labels') b.setAttribute('aria-pressed', String(this.stereoLabels));
      if (action === 'toggle:smiles') b.setAttribute('aria-pressed', String(this.showSmiles));
      if (action === 'undo') /** @type {HTMLButtonElement} */ (b).disabled = !this.canUndo() && !this.core?.peekProposal();
      if (action === 'redo') /** @type {HTMLButtonElement} */ (b).disabled = !this.canRedo();
      if (action === 'clear') /** @type {HTMLButtonElement} */ (b).disabled = !this.core?.peek().atoms.size;
    }
  }

  /** @internal Activate a tool from its key: `select`, `bond:2`, `atom:N`, `template:benzene` … */
  setTool(/** @type {string} */ key) {
    const [name, arg] = key.split(':');
    if (name === 'bond') this.options.order = /** @type {1 | 2 | 3} */ (Number(arg));
    if (name === 'charge') this.options.charge = arg === '-1' ? -1 : 1;
    if (name === 'atom') this.options.element = arg;
    if (name === 'template') this.options.template = arg;
    this.toolKey = key;
    this.ghost = null;
    this.closeLayer();
    this.renderBarState();
    this.drawOverlay();
  }

  /** @internal */
  get tool() {
    return TOOLS[this.toolKey.split(':')[0]];
  }

  // ---------- edits from the UI ----------

  /** @internal Dispatch from a tool or button; a refusal shows its reason and fixes. */
  edit(/** @type {object} */ cmd) {
    if (!this.core || this.hasAttribute('readonly')) return false;
    this.dropProposal();
    const result = this.core.dispatch(cmd);
    if (result.ok) {
      this.closeLayer();
      this.afterChange();
      return true;
    }
    this.showRefusal(result);
    return false;
  }

  /** @internal */
  showRefusal(/** @type {any} */ result) {
    this.fixes = result.fixes ?? [];
    const layer = this.$('.layer');
    const notice = document.createElement('div');
    notice.className = 'notice';
    notice.setAttribute('role', 'alert');
    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = result.error?.code === 'invalid'
      ? `Not changed: ${result.error.message}${this.fixes.length ? ' Try:' : ''}`
      : `Not changed: ${result.error?.message ?? 'the edit was refused.'}`;
    notice.append(text);
    this.fixes.forEach((fix, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.action = `fix:${i}`;
      b.textContent = fix.label;
      notice.append(b);
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.dataset.action = 'close';
    close.textContent = 'Dismiss';
    close.setAttribute('aria-label', 'Dismiss');
    notice.append(close);
    layer.replaceChildren(notice);
    if (this.flash) clearTimeout(this.flash.timer);
    this.flash = null;
    if (result.error?.atom) {
      this.flash = { atom: result.error.atom, timer: window.setTimeout(() => { this.flash = null; this.render(); }, 1600) };
      this.render();
    }
  }

  /** @internal */
  closeLayer() {
    this.$('.layer').replaceChildren();
    this.popoverAtom = null;
  }

  /** @internal */
  openPopover(/** @type {string} */ atomId) {
    const atom = this.core?.peek().atoms.get(atomId);
    if (!atom || this.hasAttribute('readonly')) return;
    this.popoverAtom = atomId;
    const layer = this.$('.layer');
    layer.innerHTML = popoverHTML(atomId, buttonSymbol(atom));
    const pop = /** @type {HTMLElement} */ (layer.firstElementChild);
    const spot = popoverSpot(this.view, /** @type {any} */ (this.core).peek(), atomId, pop.offsetWidth, pop.offsetHeight);
    pop.style.left = `${spot.x}px`;
    pop.style.top = `${spot.y}px`;
  }

  /** @internal Show or hide the popover's rare-element panel, on whichever side has room. */
  togglePopoverSide() {
    const pop = this.$('.layer .popover');
    const side = /** @type {HTMLElement | null} */ (pop?.querySelector('.side') ?? null);
    if (!pop || !side) return;
    side.hidden = !side.hidden;
    pop.querySelector('[data-action="pop:more"]')?.setAttribute('aria-expanded', String(!side.hidden));
    side.classList.toggle('left', pop.offsetLeft + pop.offsetWidth + 4 + side.offsetWidth > this.view.w);
  }

  /** @internal The Atoms tab's menu of rarer elements, under its button. */
  toggleRareMenu() {
    const layer = this.$('.layer');
    if (layer.querySelector('.menu')) return this.closeLayer();
    const button = this.shadowRoot?.querySelector('[data-action="menu:rare"]');
    if (!button) return undefined;
    const box = button.getBoundingClientRect();
    const viewport = this.$('.viewport').getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'More elements');
    menu.innerHTML = RARE_ELEMENTS.map((el) =>
      `<button type="button" role="menuitem" data-action="tool:atom:${el}" title="Atom ${symbolName(el)}" aria-label="Atom ${symbolName(el)}"><span class="el-${el}">${el}</span></button>`,
    ).join('');
    layer.replaceChildren(menu);
    this.popoverAtom = null;
    menu.style.left = `${Math.min(Math.max(4, box.left - viewport.left), Math.max(4, viewport.width - menu.offsetWidth - 4))}px`;
    menu.style.top = '4px';
    return undefined;
  }

  /** @internal In a narrow editor, the toolbar buttons that don't fit its one row, behind ⋯. */
  toggleMoreMenu() {
    const layer = this.$('.layer');
    if (layer.querySelector('.more-menu')) return this.closeLayer();
    const overflow = this.shadowRoot?.querySelector('.toolbar .overflow');
    if (!overflow) return undefined;
    const menu = document.createElement('div');
    menu.className = 'menu more-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'More tools');
    // Copies of the toolbar's own buttons, current pressed state included; clicks go through action().
    menu.append(...[...overflow.children].map((n) => n.cloneNode(true)));
    menu.firstElementChild?.remove(); // the separator that leads the group in the toolbar
    layer.replaceChildren(menu);
    this.popoverAtom = null;
    return undefined;
  }

  /** @internal A small dialog to paste a structure. There is no free-text element box. */
  openDialog() {
    const layer = this.$('.layer');
    this.popoverAtom = null;
    layer.innerHTML = `<div class="dialog" role="dialog" aria-label="Paste a structure"><textarea aria-label="SMILES or molfile" placeholder="SMILES or molfile"></textarea>
<div class="row"><span class="hint">Replaces the drawing (undoable).</span><button type="button" data-action="close">Cancel</button><button type="button" class="primary" data-action="dialog:import">Use it</button></div></div>`;
    /** @type {HTMLElement} */ (layer.querySelector('textarea')).focus();
  }

  /** @internal Button and menu actions from the toolbar, palette, popover, notices and dialogs. */
  action(/** @type {string} */ action) {
    const [kind, arg, extra] = action.split(':');
    const model = this.core?.peek();
    const targets = [...this.selection];
    switch (kind) {
      case 'tool': return this.setTool(action.slice(5));
      case 'tab':
        this.tab = /** @type {any} */ (arg);
        return this.renderBar();
      case 'undo': return this.undo();
      case 'redo': return this.redo();
      case 'clear': return model?.atoms.size ? this.edit({ op: 'deleteAtoms', atoms: [...model.atoms.keys()] }) : undefined;
      case 'clean': return this.edit({ op: 'cleanUp' });
      case 'rotate': return this.edit({ op: 'rotateAtoms', atoms: targets, angle: Number(arg) });
      case 'flip': return this.edit({ op: 'flipAtoms', atoms: targets, axis: arg });
      case 'toggle':
        if (arg === 'smiles') {
          this.showSmiles = !this.showSmiles;
          this.renderBarState();
          return this.renderSmiles();
        }
        if (arg === 'diff') this.showDiff = !this.showDiff;
        else this.stereoLabels = !this.stereoLabels;
        return this.render();
      case 'zoom':
        if (arg === 'fit') return this.fitView();
        this.view = zoom(this.view, arg === 'in' ? 1.25 : 0.8);
        return this.render();
      case 'import': return this.openDialog();
      case 'menu': return arg === 'more' ? this.toggleMoreMenu() : this.toggleRareMenu();
      case 'smiles':
        if (arg === 'apply') return this.applySmiles();
        if (arg === 'cancel') return this.cancelSmiles();
        return this.copySmiles(action);
      case 'done':
        return this.emit('flippase-done', { smiles: this.getSmiles(), molblock: this.getMolblock(), diff: this.getDiff() });
      case 'cancel': return this.emit('flippase-cancel', {});
      case 'close':
        this.closeLayer();
        return this.focus();
      case 'fix': {
        const fix = this.fixes[Number(arg)];
        this.closeLayer();
        if (fix) this.edit(fix.command);
        return this.focus();
      }
      case 'dialog': return this.submitDialog(arg);
      case 'proposal': return arg === 'accept' ? this.accept() : this.reject();
      case 'pop': {
        const atom = this.popoverAtom;
        if (!atom || !model?.atoms.has(atom)) return this.closeLayer();
        if (arg === 'more') return this.togglePopoverSide();
        if (arg === 'element') return this.edit({ op: 'setElement', atom, ...atomSpec(extra) });
        if (arg === 'group') return this.edit({ op: 'placeTemplate', template: extra, at: { atom } });
        if (arg === 'attach') return this.edit({ op: 'attachAtom', to: atom, element: extra });
        if (arg === 'charge') return this.edit({ op: 'setCharge', atom, charge: /** @type {any} */ (model.atoms.get(atom)).charge + Number(extra) });
        if (arg === 'delete') return this.edit({ op: 'deleteAtoms', atoms: [atom] });
        return undefined;
      }
      default: return undefined;
    }
  }

  /** @internal */
  submitDialog(/** @type {string} */ kind) {
    const field = /** @type {HTMLTextAreaElement | null} */ (this.$('.layer').querySelector('textarea'));
    const value = field?.value.trim() ?? '';
    if (kind === 'import' && value && this.edit({ op: 'import', input: value })) this.fitView();
    this.focus();
  }

  /** @internal Copy the SMILES; the button that asked says "Copied" for a moment. */
  copySmiles(/** @type {string} */ from = '') {
    const smiles = this.getSmiles();
    if (smiles === null) return;
    const button = from ? this.shadowRoot?.querySelector(`.smiles [data-action="${from}"]`) : null;
    navigator.clipboard?.writeText(smiles).then(() => {
      if (!button) return;
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = 'Copy'; }, 1200);
    }).catch(() => {});
  }

  // ---------- tools ----------

  /** @internal What tools may see and do (tools/context.js). */
  toolContext() {
    /** @type {import('./tools/context.js').ToolContext} */
    const ctx = {
      model: () => /** @type {any} */ (this.core).peek(),
      dispatch: (cmd) => this.edit(cmd),
      preview: (cmd) => this.core?.preview(cmd) ?? null,
      bondLength: () => bondLength(/** @type {any} */ (this.core).peek()),
      atomNear: (pt, radius = 0.35 * ctx.bondLength()) => {
        /** @type {string | null} */
        let best = null;
        let bestD = radius;
        for (const a of ctx.model().atoms.values()) {
          const d = Math.hypot(a.x - pt.x, a.y - pt.y);
          if (d <= bestD) {
            best = a.id;
            bestD = d;
          }
        }
        return best;
      },
      setGhost: (ghost) => {
        this.ghost = ghost;
        this.drawOverlay();
      },
      selection: this.selection,
      select: (ids) => {
        this.selection.clear();
        for (const id of ids) this.selection.add(id);
        this.render();
      },
      openPopover: (atom) => this.openPopover(atom),
      nextAtomId: () => `a${/** @type {any} */ (this.core).peek().nextAtom}`,
      options: this.options,
    };
    return ctx;
  }

  /** @internal Viewport px → model, for input.js. */
  modelPoint(/** @type {{ x: number, y: number }} */ p) {
    return toModel(this.view, p);
  }

  /**
   * @internal
   * @returns {import('./tools/context.js').Hit}
   */
  hitAt(/** @type {{ x: number, y: number }} */ p, /** @type {boolean} */ touch) {
    if (!this.core || this.core.peekProposal()) return null;
    const handle = this.toolKey === 'select' && !this.hasAttribute('readonly') ? rotateHandle(this.view, this.core.peek(), this.selection) : null;
    if (handle && Math.hypot(p.x - handle.x, p.y - handle.y) <= (touch ? 22 : 10)) return { type: 'handle', id: 'rotate' };
    return hitTest(this.view, this.core.peek(), p, touch);
  }

  /** @internal */
  resized() {
    const box = this.$('.viewport').getBoundingClientRect();
    this.view = { ...this.view, w: box.width, h: box.height };
    if (box.width === 0 || box.height === 0) return; // not visible yet
    if (this.needsFit) this.fitView();
    else if (!this.depiction) this.render();
    else this.place();
  }

  /** @internal @param {string} type @param {object} detail */
  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }
}

/** Call a host hook; a broken hook must not break the editor. */
function safeCall(/** @type {(() => unknown) | null} */ fn) {
  if (typeof fn !== 'function') return undefined;
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/** @param {string} text */
function escapeText(text) {
  return text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
}
