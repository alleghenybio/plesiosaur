// The RDKit.js surface Plesiosaur uses. `useRDKit()` checks it once and names anything missing.

/** Functions on the RDKit module. */
export const REQUIRED_MODULE = ['get_mol', 'set_log_capture', 'version'];

/** Methods on a molecule returned by `get_mol`. */
export const REQUIRED_MOL = [
  'get_json',
  'get_molblock',
  'get_smiles',
  'has_coords',
  'set_new_coords',
  'get_svg_with_highlights',
  'get_descriptors',
  'delete',
];

export const REQUIRED_RDKIT = [...REQUIRED_MODULE, ...REQUIRED_MOL.map((m) => `mol.${m}`)];

/**
 * @param {any} RDKit
 * @returns {string[]} names of missing functions; empty when everything is there
 */
export function missingRDKit(RDKit) {
  if (!RDKit || typeof RDKit !== 'object') return ['RDKit'];
  const missing = REQUIRED_MODULE.filter((name) => typeof RDKit[name] !== 'function');
  if (missing.includes('get_mol')) return missing;
  const mol = RDKit.get_mol('C');
  if (!mol) return [...missing, 'get_mol'];
  try {
    for (const name of REQUIRED_MOL) if (typeof mol[name] !== 'function') missing.push(`mol.${name}`);
  } finally {
    mol.delete();
  }
  return missing;
}
