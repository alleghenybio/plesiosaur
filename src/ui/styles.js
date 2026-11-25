// Shadow DOM styles. Every colour is a --molosaur-* custom property with a light default;
// a host sets them once from its own tokens.

export const STYLES = `
:host {
  --molosaur-bg: #ffffff;
  --molosaur-fg: #454a57;
  --molosaur-muted: #6b7280;
  --molosaur-accent: #2563eb;
  --molosaur-surface: #f7f8fa;
  --molosaur-border: #d9dde3;
  --molosaur-diff-add: #2563eb;
  --molosaur-diff-change: #d97706;
  --molosaur-error: #dc2626;
  --molosaur-font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  display: block;
  position: relative;
  height: 460px;
  min-height: 260px;
  font: 13px/1.35 var(--molosaur-font);
  color: var(--molosaur-fg);
  outline: none;
}
:host([hidden]), [hidden] { display: none !important; }
* { box-sizing: border-box; }
.frame {
  display: flex; flex-direction: column; height: 100%; container: molosaur / inline-size;
  border: 1px solid var(--molosaur-border); border-radius: 8px; overflow: hidden;
  background: var(--molosaur-bg);
}
:host(:focus-visible) .frame { border-color: var(--molosaur-accent); }
.toolbar, .palette {
  display: flex; flex-wrap: wrap; gap: 2px; align-items: center;
  padding: 4px; background: var(--molosaur-surface); border-bottom: 1px solid var(--molosaur-border);
}
.palette { padding-top: 2px; }
.sep { width: 1px; align-self: stretch; margin: 2px 4px; background: var(--molosaur-border); }
.spacer { flex: 1; }
.toolbar .row, .toolbar .overflow { display: contents; }
.toolbar .more { display: none; }
.smiles {
  display: flex; gap: 4px; align-items: center; padding: 4px 6px;
  background: var(--molosaur-surface); border-bottom: 1px solid var(--molosaur-border);
}
.smiles label { flex: 1; min-width: 0; display: flex; gap: 6px; align-items: center; }
.smiles label span { color: var(--molosaur-muted); font-size: 11px; font-weight: 600; letter-spacing: .04em; }
.smiles input {
  flex: 1; min-width: 0; height: 28px; padding: 0 8px; font: 12px ui-monospace, Menlo, monospace;
  color: var(--molosaur-fg); background: var(--molosaur-bg); border: 1px solid var(--molosaur-border); border-radius: 6px;
}
.smiles input:focus-visible { outline: 2px solid var(--molosaur-accent); outline-offset: -1px; }
.smiles button { border-color: var(--molosaur-border); background: var(--molosaur-bg); }
.smiles button.primary { background: var(--molosaur-accent); border-color: var(--molosaur-accent); }
.smiles button.hide { border-color: transparent; background: transparent; color: var(--molosaur-muted); min-width: 28px; padding: 0 4px; }
.toolbar .group, .more-menu .group, .zoom { display: inline-flex; align-items: center; gap: 2px; }
.more-menu .group { flex-wrap: wrap; }
.zoom-label { color: var(--molosaur-muted); font-size: 12px; padding: 0 2px; user-select: none; }
button {
  font: inherit; color: inherit; background: transparent; cursor: pointer;
  min-width: 30px; height: 30px; padding: 0 7px; border: 1px solid transparent; border-radius: 6px;
  white-space: nowrap;
}
button:hover { background: var(--molosaur-bg); border-color: var(--molosaur-border); }
button:focus-visible { outline: 2px solid var(--molosaur-accent); outline-offset: 1px; }
button[aria-pressed="true"] { border-color: var(--molosaur-accent); color: var(--molosaur-accent); background: var(--molosaur-bg); }
button:disabled { opacity: .4; cursor: default; background: transparent; border-color: transparent; }
button.primary { background: var(--molosaur-accent); color: #fff; }
.tab { font-weight: 600; color: var(--molosaur-muted); }
.tab[aria-selected="true"] { color: var(--molosaur-fg); border-bottom: 2px solid var(--molosaur-accent); border-radius: 6px 6px 0 0; }
.el-N { color: #4a7bcf; } .el-O { color: #d65b4c; } .el-S { color: #b08a20; } .el-P { color: #df8434; }
.el-F { color: #3cb18f; } .el-Cl { color: #68b04a; } .el-Br { color: #b16d3a; } .el-I { color: #8b59c5; }
button.ring { padding: 0 3px; }
.ring-icon { display: block; overflow: visible; }
.ring-icon .bonds { stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; }
.ring-icon .knock { fill: var(--molosaur-surface); }
button:hover .ring-icon .knock { fill: var(--molosaur-bg); }
.ring-icon text { fill: currentColor; font: 700 8px var(--molosaur-font); text-anchor: middle; dominant-baseline: central; }
.viewport {
  position: relative; flex: 1; min-height: 120px; overflow: hidden;
  touch-action: none; user-select: none; -webkit-user-select: none; cursor: crosshair;
}
.viewport.panning { cursor: grabbing; }
.depiction { position: absolute; left: 0; top: 0; pointer-events: none; }
.depiction svg { display: block; }
.overlay { position: absolute; inset: 0; width: 100%; height: 100%; }
.overlay .hover { fill: var(--molosaur-accent); fill-opacity: .14; stroke: var(--molosaur-accent); stroke-width: 2; }
.overlay .hover-bond { stroke: var(--molosaur-accent); stroke-opacity: .3; stroke-linecap: round; }
.overlay .ghost { stroke: var(--molosaur-accent); stroke-width: 2; stroke-dasharray: 4 3; fill: none; }
.overlay .ghost-atom { fill: var(--molosaur-bg); stroke: var(--molosaur-accent); stroke-width: 1.5; }
.overlay .ghost-label { fill: var(--molosaur-accent); font: 600 12px var(--molosaur-font); text-anchor: middle; dominant-baseline: central; }
.overlay .removed-halo { stroke: var(--molosaur-error); stroke-width: 1.4; stroke-opacity: .55; stroke-linecap: round; }
.overlay .removed { stroke: var(--molosaur-error); stroke-width: 1.5; stroke-dasharray: 4 3; stroke-opacity: .75; }
.overlay .removed-atom { fill: var(--molosaur-bg); stroke: var(--molosaur-error); stroke-width: 1.2; stroke-dasharray: 3 2; }
.overlay .removed-label { fill: var(--molosaur-error); font: 600 12px var(--molosaur-font); text-anchor: middle; dominant-baseline: central; }
.proposal {
  position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 2; display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center;
  padding: 6px 6px 6px 12px; background: var(--molosaur-surface); border: 1px solid var(--molosaur-border);
  border-left: 4px solid var(--molosaur-accent); border-radius: 8px; box-shadow: 0 6px 20px rgb(0 0 0 / .12);
}
.proposal .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.proposal .summary { color: var(--molosaur-muted); font-size: 12px; flex: 1 1 160px; font-variant-numeric: tabular-nums; }
.proposal .summary .add { color: var(--molosaur-diff-add); } .proposal .summary .change { color: var(--molosaur-diff-change); }
.proposal .summary .removed { color: var(--molosaur-error); }
.proposal button { border-color: var(--molosaur-border); background: var(--molosaur-bg); }
.proposal button.primary { background: var(--molosaur-accent); border-color: var(--molosaur-accent); }
.overlay .halo { fill: none; stroke: var(--molosaur-accent); stroke-width: 2.5; }
.overlay .selected { fill: none; stroke: var(--molosaur-accent); stroke-width: 2; }
.overlay .handle { cursor: grab; }
.overlay .handle circle { fill: var(--molosaur-accent); stroke: var(--molosaur-bg); stroke-width: 1.5; }
.overlay .handle path { fill: none; stroke: var(--molosaur-bg); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.overlay .handle-stem { stroke: var(--molosaur-accent); stroke-width: 1.2; stroke-dasharray: 2 3; }
.overlay .lasso { fill: var(--molosaur-accent); fill-opacity: .08; stroke: var(--molosaur-accent); stroke-dasharray: 4 3; }
.empty {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: var(--molosaur-muted); pointer-events: none; text-align: center; padding: 16px;
}
.popover, .notice, .dialog {
  position: absolute; z-index: 2; background: var(--molosaur-surface); color: var(--molosaur-fg);
  border: 1px solid var(--molosaur-border); border-radius: 8px; box-shadow: 0 6px 20px rgb(0 0 0 / .12);
  padding: 6px;
}
.popover { display: grid; gap: 4px; width: max-content; max-width: min(330px, calc(100% - 16px)); padding-top: 0; }
.popover .row { display: flex; gap: 4px; align-items: flex-start; }
.popover .label { color: var(--molosaur-muted); font-size: 11px; min-width: 52px; line-height: 30px; }
.popover .items { display: flex; flex-wrap: wrap; gap: 2px; align-items: center; flex: 1; }
.popover .grip { height: 12px; margin: 0 -6px; cursor: grab; touch-action: none; display: flex; justify-content: center; align-items: center; }
.popover .grip span { width: 28px; height: 4px; border-radius: 2px; background: var(--molosaur-border); }
.popover .grip:hover span { background: var(--molosaur-muted); }
.menu {
  position: absolute; z-index: 3; display: flex; flex-wrap: wrap; gap: 2px; padding: 6px;
  background: var(--molosaur-surface); border: 1px solid var(--molosaur-border); border-radius: 8px;
  box-shadow: 0 6px 20px rgb(0 0 0 / .12);
}
.menu.more-menu { width: 230px; right: 4px; top: 4px; }
.more-menu .sep { width: 100%; height: 1px; margin: 3px 0; }
.more-menu .sep.gap { width: 1px; height: auto; margin: 2px 6px; }
.notice { left: 8px; right: 8px; bottom: 8px; border-left: 4px solid var(--molosaur-error); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.notice .text { flex: 1 1 200px; }
.notice button { border-color: var(--molosaur-border); background: var(--molosaur-bg); }
.dialog { left: 8px; right: 8px; top: 8px; display: grid; gap: 6px; }
.dialog textarea { font: 12px ui-monospace, Menlo, monospace; width: 100%; min-height: 90px; resize: vertical;
  color: var(--molosaur-fg); background: var(--molosaur-bg); border: 1px solid var(--molosaur-border); border-radius: 6px; padding: 6px; }
.dialog .row { display: flex; gap: 6px; justify-content: flex-end; align-items: center; }
.dialog .hint { color: var(--molosaur-muted); font-size: 12px; flex: 1; }
.footer {
  display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 4px 8px; min-height: 26px; align-items: center;
  border-top: 1px solid var(--molosaur-border); background: var(--molosaur-surface);
  color: var(--molosaur-muted); font-size: 12px; font-variant-numeric: tabular-nums;
}
.footer .add { color: var(--molosaur-diff-add); } .footer .change { color: var(--molosaur-diff-change); }
.footer .removed { color: var(--molosaur-error); }
.message { padding: 12px; color: var(--molosaur-error); }
/* Narrow editor (not narrow page): one toolbar row, the rest behind ⋯; rows scroll sideways. */
@container molosaur (max-width: 480px) {
  .toolbar { flex-wrap: nowrap; }
  .toolbar .row {
    display: flex; gap: 2px; align-items: center; flex: 1; min-width: 0; overflow-x: auto; padding-right: 16px;
    mask-image: linear-gradient(to right, #000 calc(100% - 16px), transparent); /* hints that the row scrolls */
  }
  .toolbar .overflow { display: none; }
  .toolbar .more { display: inline-block; }
  .toolbar .spacer { display: none; }
  .palette { flex-wrap: nowrap; overflow-x: auto; }
  .toolbar > *, .toolbar .row > *, .palette > * { flex-shrink: 0; }
  .toolbar > .row { flex-shrink: 1; }
  button { min-width: 36px; height: 36px; }
}
`;
