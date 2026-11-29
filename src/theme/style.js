// The built-in light style and how a host's drawOptions merge into it.
// A named style is just another object like DEFAULT_STYLE, which keeps style presets open.

/** @typedef {{ fg: string, stroke: number, atoms: Record<number, string> }} Style */

/** @type {Style} */
export const DEFAULT_STYLE = {
  fg: '#454a57', // carbon, bonds, H and every element not listed
  stroke: 2.0,
  atoms: { 7: '#4a7bcf', 8: '#d65b4c', 9: '#3cb18f', 15: '#df8434', 16: '#cca236', 17: '#68b04a', 35: '#b16d3a', 53: '#8b59c5' },
};

/** `#rrggbb` → RDKit's [r, g, b] in 0–1. @param {string} hex */
export function hexToRgb(hex) {
  return [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
}

/**
 * RDKit drawing options for a style. `fg` overrides the carbon colour (from `--plesiosaur-fg`).
 * Elements missing from the palette get the carbon colour, never RDKit's black.
 * @param {Style} style
 * @param {number[]} [fg] [r, g, b]
 */
export function styleOptions(style, fg) {
  const carbon = fg ?? hexToRgb(style.fg);
  /** @type {Record<string, number[]>} */
  const palette = { '-1': carbon, 1: carbon, 6: carbon };
  for (const [z, hex] of Object.entries(style.atoms)) palette[z] = hexToRgb(hex);
  return { atomColourPalette: palette, bondLineWidth: style.stroke };
}

/** Keys the editor owns: geometry and state. A host's values for these are ignored. */
const EDITOR_KEYS = new Set([
  'width', 'height', 'fixedBondLength', 'scalingFactor', 'offsetx', 'offsety', 'addChiralHs',
  'addStereoAnnotation', 'atoms', 'bonds', 'backgroundColour', 'wavyBonds', 'useMolBlockWedging', 'wedgeBonds',
]);

/**
 * Merge a host's look over the editor's. The host owns look (palette, stroke, font); everything
 * geometric or stateful stays the editor's. Palettes merge, so a host palette that lacks an element
 * still falls back to the carbon colour.
 * @param {Record<string, any>} base
 * @param {unknown} host
 */
export function mergeLook(base, host) {
  if (!host || typeof host !== 'object') return base;
  /** @type {Record<string, any>} */
  const out = { ...base };
  for (const [key, value] of Object.entries(host)) {
    if (EDITOR_KEYS.has(key) || key.startsWith('highlight')) continue;
    out[key] = key === 'atomColourPalette' && value && typeof value === 'object' ? { ...base.atomColourPalette, ...value } : value;
  }
  return out;
}
