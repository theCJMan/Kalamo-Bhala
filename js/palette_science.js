// Declarative Science Domain Palette Catalog (Chemistry \ce{}, Physics \pu{}, SI Units, CAPS Data & Diagrams).
// Replicates the exact Reusable Domain Palette Schema from docs/PALETTE_BLUEPRINT.md (same engine as palette_math.js).
// Shared by Desktop (palette_bar.js) and Mobile/PWA (mobile/js/math_bar.js).

export const SCIENCE_BUILTINS = [
  { id: 'chem-water', name: 'Formation of Water', latex: '\\ce{2H2 + O2 -> 2H2O}' },
  { id: 'chem-haber', name: 'Haber Process (Equilibrium)', latex: '\\ce{N2 + 3H2 <=> 2NH3}' },
  { id: 'chem-neut', name: 'Neutralisation', latex: '\\ce{HCl + NaOH -> NaCl + H2O}' },
  { id: 'chem-precip', name: 'Precipitation (AgCl)', latex: '\\ce{Ag+(aq) + Cl-(aq) -> AgCl(s) v}' },
  { id: 'chem-ph', name: 'pH Formula', latex: '\\text{pH} = -\\log[\\ce{H3O+}]' },
  { id: 'phys-newton2', name: "Newton's Second Law", latex: 'F_{\\text{net}} = ma' },
  { id: 'phys-grav', name: 'Universal Gravitation', latex: 'F = \\frac{Gm_1 m_2}{r^2}' },
  { id: 'phys-kin', name: 'Displacement (Kinematics)', latex: '\\Delta x = v_i\\Delta t + \\frac{1}{2}a\\Delta t^2' },
  { id: 'phys-ek', name: 'Kinetic Energy', latex: 'E_k = \\frac{1}{2}mv^2' },
  { id: 'phys-coulomb', name: "Coulomb's Law", latex: 'F = \\frac{kQ_1 Q_2}{r^2}' },
  { id: 'phys-ohm', name: "Ohm's Law & Emf", latex: '\\varepsilon = I(R + r)' },
  { id: 'phys-photon', name: 'Photon Energy', latex: 'E = hf = \\frac{hc}{\\lambda}' },
];

export const SCIENCE_SYMBOL_CATEGORIES = [
  {
    id: 'quick',
    title: 'Quick Science',
    items: [
      ['→', '\\ce{->} ', 'Reaction yields'], ['⇌', '\\ce{<=>} ', 'Equilibrium'],
      ['(s)', '\\ce{(s)}', 'Solid state'], ['(l)', '\\ce{(l)}', 'Liquid state'],
      ['(g)', '\\ce{(g)}', 'Gas state'], ['(aq)', '\\ce{(aq)}', 'Aqueous state'],
      ['Δ', '\\Delta ', 'Change in (Delta)'], ['F⃗', '\\vec{$1}', 'Vector'],
      ['×10ⁿ', '\\times 10^{$1}', 'Scientific notation'], ['°C', '^{\\circ}\\text{C}', 'Degrees Celsius'],
      ['Ω', '\\Omega ', 'Ohm'], ['λ', '\\lambda ', 'Wavelength (lambda)'],
      ['μ', '\\mu ', 'Friction / micro'], ['ε', '\\varepsilon ', 'Emf'],
      ['↓', '\\ce{v}', 'Precipitate'], ['↑', '\\ce{^}', 'Gas evolved'],
    ],
  },
  {
    id: 'chem',
    title: 'Chemistry',
    items: [
      ['\\ce', '\\ce{$1}', 'Chemistry block \\ce{}'], ['→', ' -> ', 'Yields (inside \\ce)'],
      ['⇌', ' <=> ', 'Equilibrium (inside \\ce)'], ['→Δ', ' ->[\\Delta] ', 'Heat arrow'],
      ['(s)', '(s)', 'Solid'], ['(l)', '(l)', 'Liquid'], ['(g)', '(g)', 'Gas'], ['(aq)', '(aq)', 'Aqueous'],
      ['↓', ' v', 'Precipitate'], ['↑', ' ^', 'Gas evolved'],
      ['⁺', '^+', '1+ charge'], ['⁻', '^-', '1- charge'], ['²⁺', '^2+', '2+ charge'], ['²⁻', '^2-', '2- charge'],
      ['³⁺', '^3+', '3+ charge'], ['e⁻', 'e-', 'Electron'],
    ],
  },
  {
    id: 'phys',
    title: 'Physics',
    items: [
      ['F⃗', '\\vec{F}', 'Force vector'], ['v⃗', '\\vec{v}', 'Velocity vector'],
      ['a⃗', '\\vec{a}', 'Acceleration vector'], ['p⃗', '\\vec{p}', 'Momentum vector'],
      ['Δ', '\\Delta ', 'Delta'], ['vᵢ', 'v_i', 'Initial velocity'], ['v_f', 'v_f', 'Final velocity'],
      ['Fₙ', 'F_{\\text{net}}', 'Net force'], ['Eₖ', 'E_k', 'Kinetic energy'], ['Eₚ', 'E_p', 'Potential energy'],
      ['θ', '\\theta ', 'Angle theta'], ['λ', '\\lambda ', 'Wavelength'], ['μ', '\\mu ', 'Mu'],
      ['Ω', '\\Omega ', 'Ohm'], ['ε', '\\varepsilon ', 'Emf'], ['ρ', '\\rho ', 'Density / resistivity'],
      ['ω', '\\omega ', 'Angular velocity'], ['τ', '\\tau ', 'Torque'],
    ],
  },
  {
    id: 'units',
    title: 'SI Units',
    items: [
      ['\\pu', '\\pu{$1}', 'Physical unit \\pu{}'], ['m·s⁻¹', '\\pu{$1 m.s^-1}', 'Velocity'],
      ['m·s⁻²', '\\pu{$1 m.s^-2}', 'Acceleration'], ['N', '\\pu{$1 N}', 'Newton'],
      ['J', '\\pu{$1 J}', 'Joule'], ['W', '\\pu{$1 W}', 'Watt'],
      ['Pa', '\\pu{$1 Pa}', 'Pascal'], ['kPa', '\\pu{$1 kPa}', 'Kilopascal'],
      ['V', '\\pu{$1 V}', 'Volt'], ['A', '\\pu{$1 A}', 'Ampere'],
      ['Ω', '\\pu{$1 \\Omega}', 'Ohm'], ['C', '\\pu{$1 C}', 'Coulomb'],
      ['Hz', '\\pu{$1 Hz}', 'Hertz'], ['mol', '\\pu{$1 mol}', 'Mole'],
      ['g·mol⁻¹', '\\pu{$1 g.mol^-1}', 'Molar mass'], ['mol·dm⁻³', '\\pu{$1 mol.dm^-3}', 'Concentration'],
      ['kJ·mol⁻¹', '\\pu{$1 kJ.mol^-1}', 'Heat of reaction'], ['K', '\\pu{$1 K}', 'Kelvin'],
    ],
  },
];

export const SCIENCE_STRUCTURES = [
  {
    id: 'reaction',
    label: 'Reaction',
    glyph: '→',
    groups: [
      {
        title: 'Chemistry Equations & Arrows',
        items: [
          { title: 'Chemistry Formula', preview: '\\ce{H2O}', template: '\\ce{$1}' },
          { title: 'Reaction Yields', preview: '\\ce{A + B -> C}', template: '\\ce{$1 -> $2}', wide: true },
          { title: 'Equilibrium', preview: '\\ce{A <=> B}', template: '\\ce{$1 <=> $2}', wide: true },
          { title: 'Heat Arrow', preview: '\\ce{A ->[\\Delta] B}', template: '\\ce{$1 ->[\\Delta] $2}', wide: true },
          { title: 'Catalyst Arrow', preview: '\\ce{A ->[Pt] B}', template: '\\ce{$1 ->[$2] $3}', wide: true },
          { title: 'Above & Below', preview: '\\ce{A ->[heat][cat] B}', template: '\\ce{$1 ->[$2][$3] $4}', wide: true },
        ],
      },
      {
        title: 'Common Reactions (CAPS)',
        items: [
          { title: 'Combustion', preview: '\\ce{CH4 + 2O2 -> CO2 + 2H2O}', template: '\\ce{CH4 + 2O2 -> CO2 + 2H2O}', wide: true },
          { title: 'Thermal Decomp.', preview: '\\ce{CaCO3 ->[\\Delta] CaO + CO2}', template: '\\ce{CaCO3 ->[\\Delta] CaO + CO2}', wide: true },
          { title: 'Redox Half-Rxn', preview: '\\ce{Cu^2+ + 2e- -> Cu}', template: '\\ce{Cu^2+ + 2e- -> Cu}', wide: true },
          { title: 'Exothermic ΔH', preview: '\\Delta H = \\pu{-286 kJ.mol^-1}', template: '\\Delta H = \\pu{-286 kJ.mol^-1}', wide: true },
        ],
      },
    ],
  },
  {
    id: 'ions',
    label: 'Ions/States',
    glyph: 'SO₄²⁻',
    groups: [
      {
        title: 'States & Precipitate',
        items: [
          { title: 'Solid', preview: '\\ce{(s)}', template: '\\ce{$1(s)}' },
          { title: 'Liquid', preview: '\\ce{(l)}', template: '\\ce{$1(l)}' },
          { title: 'Gas', preview: '\\ce{(g)}', template: '\\ce{$1(g)}' },
          { title: 'Aqueous', preview: '\\ce{(aq)}', template: '\\ce{$1(aq)}' },
          { title: 'Precipitate ↓', preview: '\\ce{AgCl v}', template: '\\ce{$1 v}' },
          { title: 'Gas Evolved ↑', preview: '\\ce{H2 ^}', template: '\\ce{$1 ^}' },
        ],
      },
      {
        title: 'Common Ions',
        items: [
          { title: 'Sulphate', preview: '\\ce{SO4^2-}', template: '\\ce{SO4^2-}' },
          { title: 'Nitrate', preview: '\\ce{NO3-}', template: '\\ce{NO3-}' },
          { title: 'Carbonate', preview: '\\ce{CO3^2-}', template: '\\ce{CO3^2-}' },
          { title: 'Hydroxide', preview: '\\ce{OH-}', template: '\\ce{OH-}' },
          { title: 'Ammonium', preview: '\\ce{NH4+}', template: '\\ce{NH4+}' },
          { title: 'Hydronium', preview: '\\ce{H3O+}', template: '\\ce{H3O+}' },
          { title: 'Phosphate', preview: '\\ce{PO4^3-}', template: '\\ce{PO4^3-}' },
          { title: 'Electron', preview: '\\ce{e-}', template: '\\ce{e-}' },
        ],
      },
    ],
  },
  {
    id: 'isotope',
    label: 'Isotope',
    glyph: '¹⁴₆C',
    groups: [
      {
        title: 'Isotopes, Hydrates & Oxidation',
        items: [
          { title: 'Isotope Template', preview: '\\ce{^{A}_{Z}X}', template: '\\ce{^{$1}_{$2}$3}' },
          { title: 'Carbon-14', preview: '\\ce{^{14}_{6}C}', template: '\\ce{^{14}_{6}C}' },
          { title: 'Uranium-235', preview: '\\ce{^{235}_{92}U}', template: '\\ce{^{235}_{92}U}' },
          { title: 'Alpha Particle', preview: '\\ce{^{4}_{2}He}', template: '\\ce{^{4}_{2}He}' },
          { title: 'Hydrate', preview: '\\ce{CuSO4*5H2O}', template: '\\ce{$1*$2H2O}', wide: true },
          { title: 'Oxidation Roman', preview: '\\ce{Fe^{III}}', template: '\\ce{$1^{$2}}' },
          { title: 'Oxidation Above', preview: '\\overset{+3}{\\ce{Fe}}', template: '\\overset{$1}{\\ce{$2}}' },
        ],
      },
    ],
  },
  {
    id: 'mechanics',
    label: 'Mechanics',
    glyph: 'F⃗',
    groups: [
      {
        title: 'Vectors & Motion',
        items: [
          { title: 'Vector', preview: '\\vec{\\square}', template: '\\vec{$1}' },
          { title: 'Change (Δ)', preview: '\\Delta\\square', template: '\\Delta $1' },
          { title: 'v_f = v_i + aΔt', preview: 'v_f = v_i + a\\Delta t', template: 'v_f = v_i + a\\Delta t', wide: true },
          { title: 'v_f² = v_i² + 2aΔx', preview: 'v_f^2 = v_i^2 + 2a\\Delta x', template: 'v_f^2 = v_i^2 + 2a\\Delta x', wide: true },
          { title: 'Newton 2nd Law', preview: 'F_{\\text{net}} = ma', template: 'F_{\\text{net}} = ma', wide: true },
          { title: 'Impulse', preview: 'F_{\\text{net}}\\Delta t = \\Delta p', template: 'F_{\\text{net}}\\Delta t = \\Delta p', wide: true },
          { title: 'Work', preview: 'W = F\\Delta x\\cos\\theta', template: 'W = F\\Delta x\\cos\\theta', wide: true },
          { title: 'Potential Energy', preview: 'E_p = mgh', template: 'E_p = mgh', wide: true },
        ],
      },
    ],
  },
  {
    id: 'electricity',
    label: 'Electricity',
    glyph: 'Ω',
    groups: [
      {
        title: 'Electrostatics & Circuits',
        items: [
          { title: "Coulomb's Law", preview: 'F = \\frac{kQ_1 Q_2}{r^2}', template: 'F = \\frac{kQ_1 Q_2}{r^2}', wide: true },
          { title: 'Electric Field', preview: 'E = \\frac{F}{q}', template: 'E = \\frac{F}{q}' },
          { title: "Ohm's Law", preview: 'R = \\frac{V}{I}', template: 'R = \\frac{V}{I}' },
          { title: 'Emf & Internal R', preview: '\\varepsilon = I(R + r)', template: '\\varepsilon = I(R + r)', wide: true },
          { title: 'Electrical Power', preview: 'P = VI = I^2 R', template: 'P = VI = I^2 R = \\frac{V^2}{R}', wide: true },
          { title: 'Parallel Resistors', preview: '\\frac{1}{R_p} = \\frac{1}{R_1} + \\frac{1}{R_2}', template: '\\frac{1}{R_p} = \\frac{1}{R_1} + \\frac{1}{R_2}', wide: true },
        ],
      },
    ],
  },
  {
    id: 'waves',
    label: 'Waves/Chem',
    glyph: 'λ',
    groups: [
      {
        title: 'Waves, Light & Stoichiometry',
        items: [
          { title: 'Wave Equation', preview: 'v = f\\lambda', template: 'v = f\\lambda' },
          { title: 'Photon Energy', preview: 'E = hf', template: 'E = hf = \\frac{hc}{\\lambda}', wide: true },
          { title: 'Photoelectric', preview: 'E = W_0 + E_{k(\\max)}', template: 'E = W_0 + E_{k(\\max)}', wide: true },
          { title: 'Doppler Effect', preview: 'f_L = \\frac{v \\pm v_L}{v \\pm v_s} f_s', template: 'f_L = \\frac{v \\pm v_L}{v \\pm v_s} f_s', wide: true },
          { title: 'Moles (n = m/M)', preview: 'n = \\frac{m}{M}', template: 'n = \\frac{m}{M}' },
          { title: 'Concentration', preview: 'c = \\frac{n}{V}', template: 'c = \\frac{n}{V}' },
        ],
      },
    ],
  },
  {
    id: 'units',
    label: 'Units/Const',
    glyph: 'm·s⁻²',
    groups: [
      {
        title: 'SI Units & Scientific Notation',
        items: [
          { title: 'Quantity + Unit', preview: '\\pu{9,8 m.s^-2}', template: '\\pu{$1 $2}', wide: true },
          { title: 'Scientific Notation', preview: 'a \\times 10^{n}', template: '$1 \\times 10^{$2}', wide: true },
          { title: 'Velocity Unit', preview: '\\pu{m.s^-1}', template: '\\pu{$1 m.s^-1}' },
          { title: 'Concentration', preview: '\\pu{mol.dm^-3}', template: '\\pu{$1 mol.dm^-3}' },
        ],
      },
      {
        title: 'CAPS Physical Constants',
        items: [
          { title: 'Gravity (g)', preview: 'g = \\pu{9,8 m.s^-2}', template: 'g = \\pu{9,8 m.s^-2}', wide: true },
          { title: 'Speed of Light (c)', preview: 'c = \\pu{3,0e8 m.s^-1}', template: 'c = \\pu{3,0e8 m.s^-1}', wide: true },
          { title: "Planck's Const (h)", preview: 'h = \\pu{6,63e-34 J.s}', template: 'h = \\pu{6,63e-34 J.s}', wide: true },
          { title: "Avogadro (N_A)", preview: 'N_A = \\pu{6,02e23 mol^-1}', template: 'N_A = \\pu{6,02e23 mol^-1}', wide: true },
          { title: 'Gravitation (G)', preview: 'G = \\pu{6,67e-11 N.m^2.kg^-2}', template: 'G = \\pu{6,67e-11 N.m^2.kg^-2}', wide: true },
          { title: 'Molar Gas Vol (V_m)', preview: 'V_m = \\pu{22,4 dm^3.mol^-1}', template: 'V_m = \\pu{22,4 dm^3.mol^-1}', wide: true },
        ],
      },
    ],
  },
  {
    id: 'diagrams',
    label: 'Diagrams',
    glyph: '⌬',
    groups: [
      {
        title: 'Visual Science Diagrams (Offline SVG)',
        items: [
          { title: 'Molecule (SMILES)', preview: '\\text{⌬ Molecule}', action: 'molecule', wide: true },
          { title: 'Electric Circuit', preview: '\\text{⏚ Circuit}', action: 'circuit', wide: true },
          { title: 'Free-Body Forces', preview: '\\text{↗ Forces}', action: 'forces', wide: true },
          { title: 'Motion Graph', preview: '\\text{📉 Motion Graph}', action: 'motiongraph', wide: true },
          { title: 'Periodic Table', preview: '\\text{⚛ Periodic Table}', action: 'periodic', wide: true },
        ],
      },
    ],
  },
];

export const SCIENCE_DOMAIN = {
  id: 'science',
  label: 'Science',
  icon: '⚗',
  storageKey: 'kalamo.myScienceEquations',
  builtins: SCIENCE_BUILTINS,
  symbolCategories: SCIENCE_SYMBOL_CATEGORIES,
  structures: SCIENCE_STRUCTURES,
};
