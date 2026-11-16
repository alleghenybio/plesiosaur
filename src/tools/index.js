// The toolbar's tools by name.

import { select } from './select.js';
import { atom } from './atom.js';
import { bond } from './bond.js';
import { chain } from './chain.js';
import { template } from './template.js';
import { charge } from './charge.js';
import { eraser } from './eraser.js';
import { stereo } from './stereo.js';

/** @type {Record<string, import('./context.js').Tool>} */
export const TOOLS = { select, atom, bond, chain, template, charge, eraser, stereo };
