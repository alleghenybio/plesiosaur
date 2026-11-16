// Shared test setup: both RDKit.js builds, with a counter of live molecules (memory hygiene).

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createBridge } from '../src/rdkit/bridge.js';
import { createCore } from '../src/core.js';

const require = createRequire(import.meta.url);

/** Oldest supported and newest RDKit.js builds. */
export const BUILDS = ['@rdkit/rdkit', 'rdkit-latest'];

/** @type {Map<string, Promise<any>>} */
const modules = new Map();

/** @param {string} pkg */
function rdkitModule(pkg) {
  if (!modules.has(pkg)) {
    modules.set(
      pkg,
      require(pkg)().then((/** @type {any} */ RDKit) => {
        RDKit.disable_logging();
        return RDKit;
      }),
    );
  }
  return /** @type {Promise<any>} */ (modules.get(pkg));
}

/**
 * An RDKit facade that counts molecules still alive. Pass it wherever an RDKit instance goes.
 * @param {string} pkg
 */
export async function countedRDKit(pkg) {
  const RDKit = await rdkitModule(pkg);
  let live = 0;
  const facade = {
    /** @param {...any} args */
    get_mol(...args) {
      const mol = RDKit.get_mol(...args);
      if (!mol) return mol;
      live++;
      const free = mol.delete.bind(mol);
      mol.delete = () => {
        live--;
        free();
      };
      return mol;
    },
    /** @param {string} tag */
    set_log_capture: (tag) => RDKit.set_log_capture(tag),
    version: () => RDKit.version(),
  };
  return { RDKit: facade, raw: RDKit, live: () => live };
}

/** A fresh editor core on the given build. @param {string} pkg */
export async function makeEditor(pkg) {
  const counted = await countedRDKit(pkg);
  const bridge = createBridge(counted.RDKit);
  return { editor: createCore(bridge), bridge, ...counted };
}

/** Canonical SMILES straight from RDKit, for comparisons. @param {any} RDKit @param {string} input */
export function canonical(RDKit, input) {
  const mol = RDKit.get_mol(input);
  try {
    return mol.get_smiles();
  } finally {
    mol.delete();
  }
}

/** @type {Array<{ name: string, smiles: string }>} */
export const FIXTURES = JSON.parse(readFileSync(new URL('./fixtures/molecules.json', import.meta.url), 'utf8'));
