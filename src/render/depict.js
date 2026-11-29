// The renderer behind one interface: render(model, view) → { svg, positions }.
// RDKit draws at a fixed scale on a canvas sized to fit the molecule; the editor places that
// canvas so model points stay put on screen, and draws its overlay in CSS pixels on top.

import { atomList, bondList } from '../model/model.js';
import { translation } from './mapping.js';

/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ svg: string, width: number, height: number, tx: number, ty: number, s: number,
 *   positions: Map<string, Point> }} Depiction  positions are in the depiction's SVG pixels
 */

/**
 * @param {ReturnType<typeof import('../rdkit/bridge.js').createBridge>} bridge
 * @param {import('../model/model.js').Model} model
 * @param {{ s: number, look: Record<string, unknown>, stereoLabels?: boolean,
 *   highlight?: { atoms?: Map<string, number[]>, bonds?: Map<string, number[]>, radius?: number } }} view
 * @returns {Depiction | null} null for an empty model, or if RDKit rejects it
 */
export function depict(bridge, model, view) {
  const atoms = atomList(model);
  if (atoms.length === 0) return null;
  const { s } = view;
  const xs = atoms.map((a) => a.x);
  const ys = atoms.map((a) => a.y);
  // Room for labels around the atoms; the 0.9 leaves RDKit's own 5% padding on each side.
  const pad = 1.5 * s + 20;
  const width = Math.ceil(((Math.max(...xs) - Math.min(...xs)) * s + 2 * pad) / 0.9);
  const height = Math.ceil(((Math.max(...ys) - Math.min(...ys)) * s + 2 * pad) / 0.9);
  const svg = bridge.svg(
    model,
    {
      ...view.look,
      width,
      height,
      fixedBondLength: s,
      backgroundColour: [1, 1, 1, 0], // transparent: the ground comes from --plesiosaur-bg
      addChiralHs: false, // no H labels at ring fusions: they clutter cage molecules
      wavyBonds: true, // unknown E/Z: a wavy neighbouring bond, not a crossed double bond
      useMolBlockWedging: true, // draw the model's own wedges, hashes and wavy bonds; RDKit doesn't re-pick them
      addStereoAnnotation: Boolean(view.stereoLabels),
    },
    view.highlight,
  );
  if (!svg) return null;
  const bonds = bondList(model);
  const index = new Map(atoms.map((a, i) => [a.id, i]));
  const skip = new Set(
    bonds.filter((b) => b.order === 1 && b.stereo !== 'none').flatMap((b) => [/** @type {number} */ (index.get(b.a)), /** @type {number} */ (index.get(b.b))]),
  );
  const coords = /** @type {[number, number][]} */ (atoms.map((a) => [a.x, a.y]));
  const t = translation(svg, coords, bonds.map((b) => b.order), skip, s);
  const positions = new Map(atoms.map((a) => [a.id, { x: t.s * a.x + t.tx, y: -t.s * a.y + t.ty }]));
  return { svg, width, height, tx: t.tx, ty: t.ty, s: t.s, positions };
}
