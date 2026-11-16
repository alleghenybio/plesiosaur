// rotateAtoms { atoms[], angle, cx?, cy? }: turn atoms by `angle` degrees, counter-clockwise, about
// (cx, cy) or their centroid. An empty list means the whole molecule. Rotation never
// changes stereo, so wedges stay as they are.

import { atomList } from '../model/model.js';
import { centroid } from '../geometry/placement.js';
import { atomListArg, numberArg } from './args.js';

/** @param {import('../model/model.js').Model} model @param {any} cmd */
export function apply(model, cmd) {
  const listed = atomListArg(model, cmd.atoms);
  const atoms = listed.length ? listed : atomList(model);
  const angle = (numberArg(cmd.angle, 'angle') * Math.PI) / 180;
  const mid = centroid(atoms);
  const cx = cmd.cx === undefined ? mid.x : numberArg(cmd.cx, 'cx');
  const cy = cmd.cy === undefined ? mid.y : numberArg(cmd.cy, 'cy');
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  for (const a of atoms) {
    const dx = a.x - cx;
    const dy = a.y - cy;
    a.x = cx + cos * dx - sin * dy;
    a.y = cy + sin * dx + cos * dy;
  }
}
