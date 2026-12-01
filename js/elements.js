// The periodic table for the Science dialog, the chemistry reader and chemistry dictation.
// Facts only, typed in for Kalamo Bhala (no outside data set copied): atomic number, symbol, name (South African
// English spelling, as in CAPS) and relative atomic mass rounded as on the CAPS Physical Sciences data sheet (whole
// numbers, except Cl 35,5 and Cu 63,5). Elements without a standard atomic weight show the mass number of their
// longest-lived isotope in square brackets, as periodic tables do.

const DATA = `1 H Hydrogen 1|2 He Helium 4|3 Li Lithium 7|4 Be Beryllium 9|5 B Boron 11|6 C Carbon 12|7 N Nitrogen 14|8 O Oxygen 16|
9 F Fluorine 19|10 Ne Neon 20|11 Na Sodium 23|12 Mg Magnesium 24|13 Al Aluminium 27|14 Si Silicon 28|15 P Phosphorus 31|
16 S Sulphur 32|17 Cl Chlorine 35.5|18 Ar Argon 40|19 K Potassium 39|20 Ca Calcium 40|21 Sc Scandium 45|22 Ti Titanium 48|
23 V Vanadium 51|24 Cr Chromium 52|25 Mn Manganese 55|26 Fe Iron 56|27 Co Cobalt 59|28 Ni Nickel 59|29 Cu Copper 63.5|
30 Zn Zinc 65|31 Ga Gallium 70|32 Ge Germanium 73|33 As Arsenic 75|34 Se Selenium 79|35 Br Bromine 80|36 Kr Krypton 84|
37 Rb Rubidium 86|38 Sr Strontium 88|39 Y Yttrium 89|40 Zr Zirconium 91|41 Nb Niobium 93|42 Mo Molybdenum 96|
43 Tc Technetium [98]|44 Ru Ruthenium 101|45 Rh Rhodium 103|46 Pd Palladium 106|47 Ag Silver 108|48 Cd Cadmium 112|
49 In Indium 115|50 Sn Tin 119|51 Sb Antimony 122|52 Te Tellurium 128|53 I Iodine 127|54 Xe Xenon 131|55 Cs Caesium 133|
56 Ba Barium 137|57 La Lanthanum 139|58 Ce Cerium 140|59 Pr Praseodymium 141|60 Nd Neodymium 144|61 Pm Promethium [145]|
62 Sm Samarium 150|63 Eu Europium 152|64 Gd Gadolinium 157|65 Tb Terbium 159|66 Dy Dysprosium 163|67 Ho Holmium 165|
68 Er Erbium 167|69 Tm Thulium 169|70 Yb Ytterbium 173|71 Lu Lutetium 175|72 Hf Hafnium 178|73 Ta Tantalum 181|
74 W Tungsten 184|75 Re Rhenium 186|76 Os Osmium 190|77 Ir Iridium 192|78 Pt Platinum 195|79 Au Gold 197|80 Hg Mercury 201|
81 Tl Thallium 204|82 Pb Lead 207|83 Bi Bismuth 209|84 Po Polonium [209]|85 At Astatine [210]|86 Rn Radon [222]|
87 Fr Francium [223]|88 Ra Radium 226|89 Ac Actinium [227]|90 Th Thorium 232|91 Pa Protactinium 231|92 U Uranium 238|
93 Np Neptunium [237]|94 Pu Plutonium [244]|95 Am Americium [243]|96 Cm Curium [247]|97 Bk Berkelium [247]|
98 Cf Californium [251]|99 Es Einsteinium [252]|100 Fm Fermium [257]|101 Md Mendelevium [258]|102 No Nobelium [259]|
103 Lr Lawrencium [266]|104 Rf Rutherfordium [267]|105 Db Dubnium [268]|106 Sg Seaborgium [269]|107 Bh Bohrium [270]|
108 Hs Hassium [269]|109 Mt Meitnerium [278]|110 Ds Darmstadtium [281]|111 Rg Roentgenium [282]|112 Cn Copernicium [285]|
113 Nh Nihonium [286]|114 Fl Flerovium [289]|115 Mc Moscovium [290]|116 Lv Livermorium [293]|117 Ts Tennessine [294]|
118 Og Oganesson [294]`;

/** Where an element sits in the 18-column table: { row: 1-7 (8 and 9 = the two f-block rows below), col: 1-18 }. */
export function place(z) {
  const starts = [1, 3, 11, 19, 37, 55, 87, 119];
  let p = 0;
  while (z >= starts[p + 1]) p++;
  const period = p + 1, o = z - starts[p];
  if (period === 1) return { row: 1, col: z === 1 ? 1 : 18 };
  if (period <= 3) return { row: period, col: o < 2 ? o + 1 : o + 11 };
  if (period <= 5) return { row: period, col: o + 1 };
  if (o <= 2) return { row: period, col: o + 1 };               // s-block and La / Ac in group 3
  if (o <= 16) return { row: period + 2, col: o + 1 };          // Ce–Lu and Th–Lr: the f-block rows
  return { row: period, col: o - 13 };
}

/** [{ z, symbol, name, mass ("35.5", "[98]"), row, col }] for all 118 elements. */
export const ELEMENTS = DATA.split('|').map((s) => {
  const [z, symbol, name, mass] = s.trim().split(/\s+/);
  return { z: Number(z), symbol, name, mass, ...place(Number(z)) };
});

export const BY_SYMBOL = Object.fromEntries(ELEMENTS.map((e) => [e.symbol, e]));

/** Spoken element names (lower case) -> symbol, with the other spellings people use. */
export const NAME_TO_SYMBOL = Object.fromEntries([
  ...ELEMENTS.map((e) => [e.name.toLowerCase(), e.symbol]),
  ['sulfur', 'S'], ['aluminum', 'Al'], ['cesium', 'Cs'],
]);

export const isElement = (sym) => Object.prototype.hasOwnProperty.call(BY_SYMBOL, sym);

/** The mass as written on a CAPS data sheet (decimal comma), e.g. "35,5" or "[98]". */
export const capsMass = (e) => String(e.mass).replace('.', ',');
