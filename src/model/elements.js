// Element symbols by atomic number. The model stores symbols; RDKit decides what they mean.

export const SYMBOLS = (
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W ' +
  'Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn ' +
  'Nh Fl Mc Lv Ts Og'
).split(' ');

const KNOWN = new Set(SYMBOLS);

/** @param {unknown} symbol */
export function isElement(symbol) {
  return typeof symbol === 'string' && KNOWN.has(symbol);
}

/**
 * The element buttons: the main row, and rarer elements for the side menu. Drug discovery,
 * not materials chemistry; molecules with other elements still load, display and export.
 */
export const MAIN_ELEMENTS = ['C', 'N', 'O', 'S', 'P', 'H', 'F', 'Cl', 'Br', 'I', 'B', 'Si', 'Se'];
export const RARE_ELEMENTS = ['Na', 'K', 'D', 'Li', 'Ca', 'Mg', 'Zn', 'Pt'];

/**
 * Command fields for a button symbol. D is hydrogen with mass 2; every other symbol is its element.
 * The isotope is always given, so picking H on a D (or C on a ¹³C) makes it plain.
 * @param {string} symbol
 */
export function atomSpec(symbol) {
  return symbol === 'D' ? { element: 'H', isotope: 2 } : { element: symbol, isotope: 0 };
}

/** A button symbol in words, for tooltips: D isn't an element symbol, so it is spelled out. @param {string} symbol */
export function symbolName(symbol) {
  return symbol === 'D' ? 'D (deuterium, hydrogen-2)' : symbol;
}

/** The button symbol for a model atom. @param {{ element: string, isotope: number }} atom */
export function buttonSymbol(atom) {
  return atom.element === 'H' && atom.isotope === 2 ? 'D' : atom.element;
}

/** @param {number} z atomic number */
export function symbolOf(z) {
  return SYMBOLS[z - 1];
}
