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
 * The element buttons. Drug discovery, not materials chemistry: metals and counter-ions have
 * no button, since a drawn Na or K is rarely what a salt needs. Molecules with other elements,
 * salts included, still load, paste, display and export.
 */
export const MAIN_ELEMENTS = ['C', 'N', 'O', 'S', 'P', 'H', 'D', 'F', 'Cl', 'Br', 'I', 'B', 'Si', 'Se'];

/**
 * Command fields for a button symbol. D is hydrogen with mass 2; every other symbol is its element.
 * The isotope is always given, so picking H on a D (or C on a ¹³C) makes it plain.
 * @param {string} symbol
 */
export function atomSpec(symbol) {
  return symbol === 'D' ? { element: 'H', isotope: 2 } : { element: symbol, isotope: 0 };
}

/** @type {Record<string, string>} */
const NAMES = {
  C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', S: 'Sulfur', P: 'Phosphorus', H: 'Hydrogen', D: 'Deuterium',
  F: 'Fluorine', Cl: 'Chlorine', Br: 'Bromine', I: 'Iodine', B: 'Boron', Si: 'Silicon', Se: 'Selenium',
};

/** A button symbol's name, for tooltips: people read "Oxygen", not "O". @param {string} symbol */
export function symbolName(symbol) {
  return NAMES[symbol] ?? symbol;
}

/** The button symbol for a model atom. @param {{ element: string, isotope: number }} atom */
export function buttonSymbol(atom) {
  return atom.element === 'H' && atom.isotope === 2 ? 'D' : atom.element;
}

/** @param {number} z atomic number */
export function symbolOf(z) {
  return SYMBOLS[z - 1];
}
