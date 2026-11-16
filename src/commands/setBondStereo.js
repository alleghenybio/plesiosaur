// setBondStereo { bond, stereo, centre?, near? }.
// Single bond: 'wedge', 'hash', 'either' (wavy: configuration unknown) or 'none'. The narrow end goes
// on the stereocentre (IUPAC 2006 ST-0.3), which RDKit identifies (stereoProbe.js). `centre` names it
// outright and is refused if RDKit doesn't treat that atom as a stereocentre; `near` only breaks a tie
// when both ends are stereocentres. A bond with no stereocentre at either end is refused.
// Double bond: 'either' (E/Z unknown) or 'none' (E/Z as drawn); 'either' is refused where E/Z can't exist.

import { cloneModel } from '../model/model.js';
import { bondArg } from './args.js';
import { CommandError } from './errors.js';
import { isStereocentre, smilesOf } from './stereoProbe.js';

const SINGLE = new Set(['none', 'wedge', 'hash', 'either']);

/** @param {import('../model/model.js').Model} model @param {any} cmd @param {{ bridge: any }} ctx */
export function apply(model, cmd, ctx) {
  const bond = bondArg(model, cmd.bond);
  if (!SINGLE.has(cmd.stereo)) throw new CommandError('bad-args', "stereo must be 'none', 'wedge', 'hash' or 'either'");
  for (const key of ['centre', 'near']) {
    if (cmd[key] !== undefined && cmd[key] !== bond.a && cmd[key] !== bond.b) {
      throw new CommandError('bad-args', `${key} must be an atom of ${bond.id}`);
    }
  }
  if (bond.order === 3) throw new CommandError('bad-args', 'Stereo applies to single and double bonds');
  if (bond.order === 2) return setDouble(model, bond, cmd.stereo, ctx.bridge);
  if (cmd.stereo === 'none') {
    bond.stereo = 'none';
    return;
  }
  // Keep the current narrow end when there is one, so cycling wedge → hash → wavy stays put.
  const order = cmd.centre ? [cmd.centre] : [cmd.near, bond.stereo !== 'none' ? bond.a : undefined, bond.a, bond.b];
  const tried = new Set();
  for (const end of order) {
    if (!end || tried.has(end)) continue;
    tried.add(end);
    if (isStereocentre(model, end, bond.id, ctx.bridge)) {
      if (bond.a !== end) [bond.a, bond.b] = [bond.b, bond.a];
      bond.stereo = cmd.stereo;
      return;
    }
  }
  throw new CommandError('not-stereo', cmd.centre ? 'That atom is not a stereocentre.' : 'Neither end of this bond is a stereocentre.');
}

/**
 * @param {import('../model/model.js').Model} model
 * @param {import('../model/model.js').Bond} bond
 * @param {'none' | 'wedge' | 'hash' | 'either'} stereo
 * @param {any} bridge
 */
function setDouble(model, bond, stereo, bridge) {
  if (stereo !== 'none' && stereo !== 'either') throw new CommandError('bad-args', "A double bond takes 'none' or 'either'");
  if (bond.stereo === stereo) return;
  if (stereo === 'either') {
    const drawn = cloneModel(model);
    /** @type {import('../model/model.js').Bond} */ (drawn.bonds.get(bond.id)).stereo = 'none';
    const unknown = cloneModel(drawn);
    /** @type {import('../model/model.js').Bond} */ (unknown.bonds.get(bond.id)).stereo = 'either';
    if (smilesOf(drawn, bridge) === smilesOf(unknown, bridge)) throw new CommandError('not-stereo', 'This double bond has no E/Z.');
  }
  bond.stereo = stereo;
}
