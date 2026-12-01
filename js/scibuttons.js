// Science dialog data: the buttons of /science (Chemistry, Physics, Units) and where a click puts its text.
// No DOM, so node tests can check that every button gives valid LaTeX (editor-src/test-scivoice.mjs).

// kind: 'ce' = mhchem text (wrapped in \ce{...} unless the cursor is already inside one), 'pu' = units (wrapped in
// \pu{...} unless inside one), 'math' = LaTeX as it is. caret: where the cursor goes in frag (default: the end).
export const CHEM_BUTTONS = [
  { group: 'Start', items: [
    { disp: '\\ce{ }', title: 'Start a chemistry formula or equation (mhchem \\ce{...})', kind: 'ce', frag: '' },
    { disp: '+', title: 'Plus between reactants or products', kind: 'ce', frag: ' + ' },
    { disp: '→', title: 'Reaction arrow (yields)', kind: 'ce', frag: ' -> ' },
    { disp: '⇌', title: 'Equilibrium arrows', kind: 'ce', frag: ' <=> ' },
    { disp: '→Δ', title: 'Arrow with heat above it', kind: 'ce', frag: ' ->[\\Delta] ' },
    { disp: '→Pt', title: 'Arrow with a catalyst above it', kind: 'ce', frag: ' ->[Pt] ', caret: 6 },
    { disp: '→ ⁄', title: 'Arrow with a condition above and below', kind: 'ce', frag: ' ->[{above}][{below}] ' },
  ] },
  { group: 'States', items: [
    { disp: '(s)', title: 'Solid', kind: 'ce', frag: '(s)' },
    { disp: '(l)', title: 'Liquid', kind: 'ce', frag: '(l)' },
    { disp: '(g)', title: 'Gas', kind: 'ce', frag: '(g)' },
    { disp: '(aq)', title: 'Aqueous (dissolved in water)', kind: 'ce', frag: '(aq)' },
    { disp: '↓', title: 'Precipitate forms (v)', kind: 'ce', frag: ' v' },
    { disp: '↑', title: 'Gas given off (^)', kind: 'ce', frag: ' ^' },
  ] },
  { group: 'Ions and charges', items: [
    { disp: 'X⁺', title: 'Charge 1+ (for example Na+)', kind: 'ce', frag: '^+' },
    { disp: 'X⁻', title: 'Charge 1− (for example Cl-)', kind: 'ce', frag: '^-' },
    { disp: 'X²⁺', title: 'Charge 2+', kind: 'ce', frag: '^2+' },
    { disp: 'X²⁻', title: 'Charge 2−', kind: 'ce', frag: '^2-' },
    { disp: 'X³⁺', title: 'Charge 3+', kind: 'ce', frag: '^3+' },
    { disp: 'e⁻', title: 'Electron', kind: 'ce', frag: 'e-' },
    { disp: 'SO₄²⁻', title: 'Sulphate ion', kind: 'ce', frag: 'SO4^2-' },
    { disp: 'NO₃⁻', title: 'Nitrate ion', kind: 'ce', frag: 'NO3-' },
    { disp: 'CO₃²⁻', title: 'Carbonate ion', kind: 'ce', frag: 'CO3^2-' },
    { disp: 'OH⁻', title: 'Hydroxide ion', kind: 'ce', frag: 'OH-' },
    { disp: 'NH₄⁺', title: 'Ammonium ion', kind: 'ce', frag: 'NH4+' },
    { disp: 'H₃O⁺', title: 'Hydronium ion', kind: 'ce', frag: 'H3O+' },
    { disp: 'PO₄³⁻', title: 'Phosphate ion', kind: 'ce', frag: 'PO4^3-' },
  ] },
  { group: 'Isotopes, hydrates, oxidation numbers', items: [
    { disp: '¹⁴₆C', title: 'Isotope: mass number and atomic number', kind: 'ce', frag: '^{14}_{6}C' },
    { disp: '²³⁵₉₂U', title: 'Uranium-235', kind: 'ce', frag: '^{235}_{92}U' },
    { disp: '⁴₂He', title: 'Alpha particle (helium nucleus)', kind: 'ce', frag: '^{4}_{2}He' },
    { disp: '·5H₂O', title: 'Hydrate (water of crystallisation)', kind: 'ce', frag: 'CuSO4*5H2O' },
    { disp: 'Fe^III', title: 'Oxidation number as a Roman numeral', kind: 'ce', frag: 'Fe^{III}' },
    { disp: '⁺³Fe', title: 'Oxidation number above the symbol', kind: 'math', frag: '\\overset{+3}{\\ce{Fe}}' },
  ] },
  { group: 'Reactions (starters)', wide: true, items: [
    { disp: '2H₂ + O₂ → 2H₂O', title: 'Formation of water', kind: 'ce', frag: '2H2 + O2 -> 2H2O' },
    { disp: 'CH₄ + 2O₂ → CO₂ + 2H₂O', title: 'Combustion of methane', kind: 'ce', frag: 'CH4 + 2O2 -> CO2 + 2H2O' },
    { disp: 'N₂ + 3H₂ ⇌ 2NH₃', title: 'Haber process', kind: 'ce', frag: 'N2 + 3H2 <=> 2NH3' },
    { disp: 'HCl + NaOH → NaCl + H₂O', title: 'Neutralisation', kind: 'ce', frag: 'HCl + NaOH -> NaCl + H2O' },
    { disp: 'Ag⁺ + Cl⁻ → AgCl↓', title: 'Precipitation', kind: 'ce', frag: 'Ag+ + Cl- -> AgCl v' },
    { disp: 'Cu²⁺ + 2e⁻ → Cu', title: 'Reduction half-reaction', kind: 'ce', frag: 'Cu^2+ + 2e- -> Cu' },
    { disp: 'CaCO₃ →Δ CaO + CO₂', title: 'Thermal decomposition', kind: 'ce', frag: 'CaCO3 ->[\\Delta] CaO + CO2' },
    { disp: '2SO₂ + O₂ ⇌ 2SO₃', title: 'Contact process', kind: 'ce', frag: '2SO2 + O2 <=>[V2O5] 2SO3' },
    { disp: 'ΔH < 0', title: 'Exothermic: heat of reaction', kind: 'math', frag: '\\Delta H = \\pu{-286 kJ.mol^-1}' },
  ] },
];

export const PHYS_BUTTONS = [
  { group: 'Symbols', items: [
    { disp: 'F⃗', title: 'Vector', kind: 'math', frag: '\\vec{F}', caret: 6 },
    { disp: 'Δ', title: 'Change in (Delta)', kind: 'math', frag: '\\Delta ' },
    { disp: 'F_net', title: 'Subscript', kind: 'math', frag: 'F_{net}', caret: 6 },
    { disp: 'v_i', title: 'Initial velocity', kind: 'math', frag: 'v_i' },
    { disp: 'v_f', title: 'Final velocity', kind: 'math', frag: 'v_f' },
    { disp: 'θ', title: 'Theta', kind: 'math', frag: '\\theta' },
    { disp: 'λ', title: 'Lambda (wavelength)', kind: 'math', frag: '\\lambda' },
    { disp: 'μ', title: 'Mu (coefficient of friction)', kind: 'math', frag: '\\mu' },
    { disp: 'Ω', title: 'Ohm', kind: 'math', frag: '\\Omega' },
    { disp: 'ε', title: 'Emf', kind: 'math', frag: '\\varepsilon' },
    { disp: '×10ⁿ', title: 'Scientific notation', kind: 'math', frag: '\\times 10^{}', caret: 11 },
    { disp: 'a/b', title: 'Fraction', kind: 'math', frag: '\\frac{}{}', caret: 6 },
    { disp: '√', title: 'Square root', kind: 'math', frag: '\\sqrt{}', caret: 6 },
    { disp: 'x²', title: 'Squared', kind: 'math', frag: '^{2}' },
    { disp: 'cos θ', title: 'Cosine theta', kind: 'math', frag: '\\cos\\theta' },
    { disp: '°', title: 'Degrees', kind: 'math', frag: '^{\\circ}' },
  ] },
  { group: 'Formulas (CAPS data sheet)', wide: true, items: [
    { disp: 'v = u + at', title: 'Velocity (v_f = v_i + aΔt)', kind: 'math', frag: 'v_f = v_i + a\\Delta t' },
    { disp: 'Δx = v_iΔt + ½aΔt²', title: 'Displacement', kind: 'math', frag: '\\Delta x = v_i\\Delta t + \\frac{1}{2}a\\Delta t^2' },
    { disp: 'v_f² = v_i² + 2aΔx', title: 'Velocity and displacement', kind: 'math', frag: 'v_f^2 = v_i^2 + 2a\\Delta x' },
    { disp: 'F = ma', title: "Newton's second law", kind: 'math', frag: 'F_{net} = ma' },
    { disp: 'w = mg', title: 'Weight', kind: 'math', frag: 'w = mg' },
    { disp: 'F = Gm₁m₂/r²', title: "Newton's law of universal gravitation", kind: 'math', frag: 'F = \\frac{Gm_1m_2}{r^2}' },
    { disp: 'p = mv', title: 'Momentum', kind: 'math', frag: 'p = mv' },
    { disp: 'F_netΔt = Δp', title: 'Impulse', kind: 'math', frag: 'F_{net}\\Delta t = \\Delta p = mv_f - mv_i' },
    { disp: 'W = FΔx cos θ', title: 'Work', kind: 'math', frag: 'W = F\\Delta x\\cos\\theta' },
    { disp: 'E_k = ½mv²', title: 'Kinetic energy', kind: 'math', frag: 'E_k = \\frac{1}{2}mv^2' },
    { disp: 'E_p = mgh', title: 'Gravitational potential energy', kind: 'math', frag: 'E_p = mgh' },
    { disp: 'P = W/Δt', title: 'Power', kind: 'math', frag: 'P = \\frac{W}{\\Delta t}' },
    { disp: 'v = fλ', title: 'Wave equation', kind: 'math', frag: 'v = f\\lambda' },
    { disp: 'E = hf', title: 'Energy of a photon', kind: 'math', frag: 'E = hf = \\frac{hc}{\\lambda}' },
    { disp: 'E = W₀ + E_k', title: 'Photoelectric effect', kind: 'math', frag: 'E = W_0 + E_{k(max)}' },
    { disp: 'f_L = (v ± v_L)/(v ± v_s) f_s', title: 'Doppler effect', kind: 'math', frag: 'f_L = \\frac{v \\pm v_L}{v \\pm v_s}f_s' },
    { disp: 'F = kQ₁Q₂/r²', title: "Coulomb's law", kind: 'math', frag: 'F = \\frac{kQ_1Q_2}{r^2}' },
    { disp: 'E = F/q', title: 'Electric field', kind: 'math', frag: 'E = \\frac{F}{q}' },
    { disp: 'R = V/I', title: "Ohm's law", kind: 'math', frag: 'R = \\frac{V}{I}' },
    { disp: 'emf = I(R + r)', title: 'Emf and internal resistance', kind: 'math', frag: '\\varepsilon = I(R + r)' },
    { disp: 'P = VI', title: 'Electrical power', kind: 'math', frag: 'P = VI = I^2R = \\frac{V^2}{R}' },
    { disp: 'Q = IΔt', title: 'Charge', kind: 'math', frag: 'Q = I\\Delta t' },
    { disp: 'n = m/M', title: 'Amount of substance', kind: 'math', frag: 'n = \\frac{m}{M}' },
    { disp: 'c = n/V', title: 'Concentration', kind: 'math', frag: 'c = \\frac{n}{V}' },
    { disp: 'n = V/V_m', title: 'Molar gas volume', kind: 'math', frag: 'n = \\frac{V}{V_m}' },
    { disp: 'pH = −log[H₃O⁺]', title: 'pH', kind: 'math', frag: '\\text{pH} = -\\log[\\ce{H3O+}]' },
  ] },
  { group: 'Constants (CAPS data sheet)', wide: true, items: [
    { disp: 'g = 9,8 m·s⁻²', title: 'Acceleration due to gravity', kind: 'math', frag: 'g = \\pu{9,8 m.s^-2}' },
    { disp: 'G = 6,67 × 10⁻¹¹', title: 'Universal gravitational constant', kind: 'math', frag: 'G = \\pu{6,67e-11 N.m^2.kg^-2}' },
    { disp: 'c = 3,0 × 10⁸ m·s⁻¹', title: 'Speed of light in a vacuum', kind: 'math', frag: 'c = \\pu{3,0e8 m.s^-1}' },
    { disp: 'h = 6,63 × 10⁻³⁴ J·s', title: "Planck's constant", kind: 'math', frag: 'h = \\pu{6,63e-34 J.s}' },
    { disp: 'k = 9,0 × 10⁹', title: "Coulomb's constant", kind: 'math', frag: 'k = \\pu{9,0e9 N.m^2.C^-2}' },
    { disp: 'e = −1,6 × 10⁻¹⁹ C', title: 'Charge on an electron', kind: 'math', frag: 'e = \\pu{-1,6e-19 C}' },
    { disp: 'm_e = 9,11 × 10⁻³¹ kg', title: 'Electron mass', kind: 'math', frag: 'm_e = \\pu{9,11e-31 kg}' },
    { disp: 'R_E = 6,38 × 10⁶ m', title: 'Radius of the Earth', kind: 'math', frag: 'R_E = \\pu{6,38e6 m}' },
    { disp: 'M_E = 5,98 × 10²⁴ kg', title: 'Mass of the Earth', kind: 'math', frag: 'M_E = \\pu{5,98e24 kg}' },
    { disp: 'N_A = 6,02 × 10²³', title: "Avogadro's constant", kind: 'math', frag: 'N_A = \\pu{6,02e23 mol^-1}' },
    { disp: 'V_m = 22,4 dm³·mol⁻¹', title: 'Molar gas volume at STP', kind: 'math', frag: 'V_m = \\pu{22,4 dm^3.mol^-1}' },
    { disp: 'p° = 1,013 × 10⁵ Pa', title: 'Standard pressure', kind: 'math', frag: 'p^{\\theta} = \\pu{1,013e5 Pa}' },
    { disp: 'T° = 273 K', title: 'Standard temperature', kind: 'math', frag: 'T^{\\theta} = \\pu{273 K}' },
  ] },
];

const UNIT_LIST = [
  ['m·s⁻¹', 'm.s^-1', 'Velocity'], ['m·s⁻²', 'm.s^-2', 'Acceleration'], ['N', 'N', 'Newton (force)'], ['J', 'J', 'Joule (energy)'],
  ['W', 'W', 'Watt (power)'], ['kg·m·s⁻¹', 'kg.m.s^-1', 'Momentum'], ['N·s', 'N.s', 'Impulse'], ['Pa', 'Pa', 'Pascal (pressure)'],
  ['kPa', 'kPa', 'Kilopascal'], ['V', 'V', 'Volt'], ['A', 'A', 'Ampere'], ['Ω', '\\Omega', 'Ohm'], ['C', 'C', 'Coulomb'],
  ['N·C⁻¹', 'N.C^-1', 'Electric field'], ['Hz', 'Hz', 'Hertz'], ['nm', 'nm', 'Nanometre'], ['eV', 'eV', 'Electronvolt'],
  ['kg', 'kg', 'Kilogram'], ['g', 'g', 'Gram'], ['mol', 'mol', 'Mole'], ['g·mol⁻¹', 'g.mol^-1', 'Molar mass'],
  ['mol·dm⁻³', 'mol.dm^-3', 'Concentration'], ['dm³', 'dm^3', 'Cubic decimetre'], ['cm³', 'cm^3', 'Cubic centimetre'],
  ['kJ·mol⁻¹', 'kJ.mol^-1', 'Heat of reaction'], ['°C', '°C', 'Degrees Celsius'], ['K', 'K', 'Kelvin'], ['J·s', 'J.s', "Planck's constant"],
];
export const UNIT_BUTTONS = [
  { group: 'Units (click for \\pu{number unit}; inside \\pu the unit only)', items: UNIT_LIST.map(([disp, u, title]) => ({ disp, title: `${title}: ${u}`, kind: 'pu', frag: ' ' + u, caret: 0 })) },
  { group: 'Quantities (starters)', wide: true, items: [
    { disp: '9,8 m·s⁻²', title: 'A quantity with a unit', kind: 'pu', frag: '9,8 m.s^-2' },
    { disp: '6,02 × 10²³ mol⁻¹', title: 'Scientific notation (e = × 10)', kind: 'pu', frag: '6,02e23 mol^-1' },
    { disp: '−286 kJ·mol⁻¹', title: 'Negative quantity', kind: 'pu', frag: '-286 kJ.mol^-1' },
    { disp: '0,1 mol·dm⁻³', title: 'Concentration', kind: 'pu', frag: '0,1 mol.dm^-3' },
    { disp: '25 °C', title: 'Temperature', kind: 'pu', frag: '25 °C' },
    { disp: '5 Ω', title: 'Resistance', kind: 'pu', frag: '5 \\Omega' },
  ] },
];

/** Is the cursor (pos) inside an unclosed \name{ ... } in text? */
export function insideCommand(text, pos, name) {
  const before = text.slice(0, pos);
  const re = new RegExp('\\\\' + name + '\\s*\\{', 'g');
  let m, last = -1;
  while ((m = re.exec(before))) last = m.index + m[0].length;
  if (last < 0) return false;
  let depth = 1;
  for (let i = last; i < before.length; i++) {
    if (before[i] === '{') depth++;
    else if (before[i] === '}') { depth--; if (depth === 0) return false; }
  }
  return true;
}

/**
 * What a button puts into the formula box at the cursor: { text, caret } (caret = offset in text).
 * A chemistry piece goes inside \ce{...} (a new one when the cursor is not in one); a unit inside \pu{...}.
 * An element: its symbol inside \ce{...}; elsewhere the symbol upright as plain text (\mathrm{Na}).
 */
export function pieceFor(item, value, pos) {
  const frag = item.frag ?? '';
  const caret = item.caret ?? frag.length;
  if (item.kind === 'element') {
    return insideCommand(value, pos, 'ce') ? { text: frag, caret: frag.length } : { text: `\\mathrm{${frag}}`, caret: frag.length + 9 };
  }
  if (item.kind === 'ce' || item.kind === 'pu') {
    const name = item.kind;
    if (insideCommand(value, pos, name)) return { text: frag, caret: name === 'pu' ? frag.length : caret };
    const head = `\\${name}{`;
    return { text: head + frag + '}', caret: head.length + caret };
  }
  return { text: frag, caret };
}
