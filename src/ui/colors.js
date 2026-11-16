// CSS colours → RDKit's [r, g, b] (0–1). Painting into a 1×1 canvas handles every CSS colour syntax,
// oklch() from design-token systems included.

/** @type {CanvasRenderingContext2D | null} */
let context = null;

/** @param {string} css @returns {number[] | null} */
export function cssToRgb(css) {
  const value = css.trim();
  if (!value) return null;
  if (!context) {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    context = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (!context) return null;
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = '#000';
  context.fillStyle = value; // ignored if the value isn't a colour
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

/** Blend `rgb` toward white by `t` (0 = unchanged, 1 = white): a highlight tint. */
export function tint(/** @type {number[]} */ rgb, /** @type {number} */ t) {
  return rgb.map((c) => c + (1 - c) * t);
}
