// Template table for placeTemplate.
// Groups attach through `*`; the bond to `*` keeps its order, so `=O` makes a C=O.
// Every SMILES is read by RDKit, never by Plesiosaur.

/**
 * `label` is the button text; `name` is the tooltip where the label is an abbreviation.
 * @typedef {{ key: string, label: string, name?: string, smiles: string, category: 'group' | 'ring' }} Template
 */

/** @type {Template[]} */
export const TEMPLATES = [
  // Carbon
  { key: 'Me', label: 'Me', name: 'Methyl', smiles: '*C', category: 'group' },
  { key: 'Et', label: 'Et', name: 'Ethyl', smiles: '*CC', category: 'group' },
  { key: 'iPr', label: 'iPr', name: 'Isopropyl', smiles: '*C(C)C', category: 'group' },
  { key: 'tBu', label: 'tBu', name: 'tert-Butyl', smiles: '*C(C)(C)C', category: 'group' },
  { key: 'cPr', label: 'cPr', name: 'Cyclopropyl', smiles: '*C1CC1', category: 'group' },
  { key: 'CF3', label: 'CF₃', name: 'Trifluoromethyl', smiles: '*C(F)(F)F', category: 'group' },
  { key: 'CN', label: 'CN', name: 'Nitrile', smiles: '*C#N', category: 'group' },
  { key: 'Ph', label: 'Ph', name: 'Phenyl', smiles: '*c1ccccc1', category: 'group' },
  // Oxygen
  { key: 'OH', label: 'OH', name: 'Hydroxyl', smiles: '*O', category: 'group' },
  { key: 'OMe', label: 'OMe', name: 'Methoxy', smiles: '*OC', category: 'group' },
  { key: 'oxo', label: '=O', name: 'Carbonyl', smiles: '*=O', category: 'group' },
  { key: 'CHO', label: 'CHO', name: 'Aldehyde', smiles: '*C=O', category: 'group' },
  { key: 'Ac', label: 'Ac', name: 'Acetyl', smiles: '*C(C)=O', category: 'group' },
  { key: 'COOH', label: 'COOH', name: 'Carboxylic acid', smiles: '*C(=O)O', category: 'group' },
  { key: 'CO2Me', label: 'CO₂Me', name: 'Methyl ester', smiles: '*C(=O)OC', category: 'group' },
  // Nitrogen
  { key: 'NH2', label: 'NH₂', name: 'Amine', smiles: '*N', category: 'group' },
  { key: 'NHMe', label: 'NHMe', name: 'Methylamino', smiles: '*NC', category: 'group' },
  { key: 'NMe2', label: 'NMe₂', name: 'Dimethylamino', smiles: '*N(C)C', category: 'group' },
  { key: 'NHAc', label: 'NHAc', name: 'Acetamido', smiles: '*NC(C)=O', category: 'group' },
  { key: 'CONH2', label: 'CONH₂', name: 'Primary amide', smiles: '*C(N)=O', category: 'group' },
  { key: 'NO2', label: 'NO₂', name: 'Nitro', smiles: '*[N+](=O)[O-]', category: 'group' },
  // Sulfur and phosphorus
  { key: 'SH', label: 'SH', name: 'Thiol', smiles: '*S', category: 'group' },
  { key: 'SMe', label: 'SMe', name: 'Methylthio', smiles: '*SC', category: 'group' },
  { key: 'SO2Me', label: 'SO₂Me', name: 'Methylsulfonyl', smiles: '*S(C)(=O)=O', category: 'group' },
  { key: 'SO2NH2', label: 'SO₂NH₂', name: 'Sulfonamide', smiles: '*S(N)(=O)=O', category: 'group' },
  { key: 'OPO3H2', label: 'OPO₃H₂', name: 'Phosphate', smiles: '*OP(=O)(O)O', category: 'group' },
  // Rings. Buttons are drawings; the label is the name shown on hover. On an atom, the ring's
  // first atom bonds to it, so the saturated amines start at N (N-linked, as in most drugs). Fused
  // onto a bond, the ring shares its first C–C bond, so the SMILES order picks the usual fusion:
  // tetrahydroquinoline, benzo[b]thiophene, 1H-indazole, benzimidazole, quinazoline …
  // Carbocycles and benzene
  { key: 'cyclopropane', label: 'Cyclopropane', smiles: 'C1CC1', category: 'ring' },
  { key: 'cyclobutane', label: 'Cyclobutane', smiles: 'C1CCC1', category: 'ring' },
  { key: 'cyclopentane', label: 'Cyclopentane', smiles: 'C1CCCC1', category: 'ring' },
  { key: 'cyclohexane', label: 'Cyclohexane', smiles: 'C1CCCCC1', category: 'ring' },
  { key: 'cycloheptane', label: 'Cycloheptane', smiles: 'C1CCCCCC1', category: 'ring' },
  { key: 'cyclooctane', label: 'Cyclooctane', smiles: 'C1CCCCCCC1', category: 'ring' },
  { key: 'benzene', label: 'Benzene', smiles: 'c1ccccc1', category: 'ring' },
  // A short list of common heterocycles; the full set and scaffolds come in v0.2
  { key: 'pyridine', label: 'Pyridine', smiles: 'c1ccncc1', category: 'ring' },
  { key: 'pyrimidine', label: 'Pyrimidine', smiles: 'c1cncnc1', category: 'ring' },
  { key: 'pyrazine', label: 'Pyrazine', smiles: 'c1cnccn1', category: 'ring' },
  { key: 'thiophene', label: 'Thiophene', smiles: 'c1cccs1', category: 'ring' },
  { key: 'furan', label: 'Furan', smiles: 'c1ccco1', category: 'ring' },
  { key: 'pyrazole', label: 'Pyrazole', smiles: 'c1c[nH]nc1', category: 'ring' },
  { key: 'imidazole', label: 'Imidazole', smiles: 'c1c[nH]cn1', category: 'ring' },
  { key: 'thiazole', label: 'Thiazole', smiles: 'c1cscn1', category: 'ring' },
  { key: 'pyrrolidine', label: 'Pyrrolidine', smiles: 'N1CCCC1', category: 'ring' },
  { key: 'piperidine', label: 'Piperidine', smiles: 'N1CCCCC1', category: 'ring' },
  { key: 'piperazine', label: 'Piperazine', smiles: 'N1CCNCC1', category: 'ring' },
  { key: 'morpholine', label: 'Morpholine', smiles: 'N1CCOCC1', category: 'ring' },
];

/** The quick-edit popover's short list; F, Cl and Br are element swaps there. */
export const QUICK_GROUPS = ['Me', 'Et', 'OH', 'OMe', 'NH2', 'CF3', 'CN'];

const BY_KEY = new Map(TEMPLATES.map((t) => [t.key, t]));

/** The name shown on hover. @param {Template} t */
export const templateName = (t) => t.name ?? t.label;

/** @param {unknown} key @returns {Template | undefined} */
export function findTemplate(key) {
  return typeof key === 'string' ? BY_KEY.get(key) : undefined;
}
