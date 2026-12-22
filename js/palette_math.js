// Declarative Math Domain Palette Catalog (MS Word Equation Ribbon parity + CAPS starters).
// Pure data following the Reusable Domain Palette Schema (docs/PALETTE_BLUEPRINT.md).
// Shared by Desktop (palette_bar.js) and Mobile/PWA (mobile/js/math_bar.js).
// Science (palette_science.js) will follow this exact schema to plug into the same engine.

export const MATH_BUILTINS = [
  { id: 'area-circle', name: 'Area of Circle', latex: 'A = \\pi r^2' },
  { id: 'binomial', name: 'Binomial Theorem', latex: '(x + a)^n = \\sum_{k=0}^{n} \\binom{n}{k} x^k a^{n-k}' },
  { id: 'expansion-sum', name: 'Expansion of a Sum', latex: '(1 + x)^n = 1 + \\frac{nx}{1!} + \\frac{n(n-1)x^2}{2!} + \\cdots' },
  { id: 'fourier', name: 'Fourier Series', latex: 'f(x) = a_0 + \\sum_{n=1}^{\\infty} \\left(a_n \\cos \\frac{n\\pi x}{L} + b_n \\sin \\frac{n\\pi x}{L}\\right)' },
  { id: 'pythagoras', name: 'Pythagorean Theorem', latex: 'a^2 + b^2 = c^2' },
  { id: 'quadratic', name: 'Quadratic Formula', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { id: 'taylor', name: 'Taylor Expansion', latex: 'e^x = 1 + \\frac{x}{1!} + \\frac{x^2}{2!} + \\frac{x^3}{3!} + \\cdots, \\quad -\\infty < x < \\infty' },
  { id: 'trig-sum', name: 'Trig Identity (Cos Sum)', latex: '\\cos\\alpha + \\cos\\beta = 2\\cos\\frac{1}{2}(\\alpha+\\beta)\\cos\\frac{1}{2}(\\alpha-\\beta)' },
  { id: 'caps-deriv', name: 'First Principles Derivative', latex: "f'(x) = \\lim_{h \\to 0} \\frac{f(x + h) - f(x)}{h}" },
  { id: 'caps-finance', name: 'Compound Interest', latex: 'A = P\\left(1 + i\\right)^n' },
];

export const MATH_SYMBOL_CATEGORIES = [
  {
    id: 'basic',
    title: 'Basic Math',
    items: [
      ['+', '+', 'Plus'], ['−', '-', 'Minus'], ['×', '\\times ', 'Multiplication'], ['÷', '\\div ', 'Division'],
      ['/', '/', 'Slash / Divide'], ['=', '=', 'Equals'], ['%', '\\%', 'Percent'], ['±', '\\pm ', 'Plus-Minus'],
      ['(', '(', 'Left Parenthesis'], [')', ')', 'Right Parenthesis'], ['≠', '\\neq ', 'Not Equal'], ['<', '<', 'Less Than'],
      ['>', '>', 'Greater Than'], ['≤', '\\leq ', 'Less Than or Equal'], ['≥', '\\geq ', 'Greater Than or Equal'], ['∞', '\\infty ', 'Infinity'],
      ['~', '\\sim ', 'Tilde / Similar'], ['!', '!', 'Factorial'], ['∝', '\\propto ', 'Proportional To'], ['≪', '\\ll ', 'Much Less Than'],
      ['≫', '\\gg ', 'Much Greater Than'], ['∓', '\\mp ', 'Minus-Plus'], ['≅', '\\cong ', 'Approximately Equal / Congruent'], ['≈', '\\approx ', 'Almost Equal'],
      ['≡', '\\equiv ', 'Identical / Congruent'], ['∀', '\\forall ', 'For All'], ['∂', '\\partial ', 'Partial Differential'], ['√', '\\sqrt{$1}', 'Square Root'],
      ['∛', '\\sqrt[3]{$1}', 'Cube Root'], ['∜', '\\sqrt[4]{$1}', 'Fourth Root'], ['∪', '\\cup ', 'Union'], ['∩', '\\cap ', 'Intersection'],
      ['∅', '\\emptyset ', 'Empty Set'], ['°', '^{\\circ}', 'Degree'], ['°C', '^{\\circ}\\text{C}', 'Degrees Celsius'], ['°F', '^{\\circ}\\text{F}', 'Degrees Fahrenheit'],
      ['Δ', '\\Delta ', 'Delta'], ['∇', '\\nabla ', 'Nabla / Del'], ['∃', '\\exists ', 'There Exists'], ['∄', '\\nexists ', 'Does Not Exist'],
      ['∈', '\\in ', 'Element Of'], ['∉', '\\notin ', 'Not Element Of'], ['∋', '\\ni ', 'Contains as Member'], ['←', '\\leftarrow ', 'Left Arrow'],
      ['→', '\\rightarrow ', 'Right Arrow'], ['↑', '\\uparrow ', 'Up Arrow'], ['↓', '\\downarrow ', 'Down Arrow'], ['↔', '\\leftrightarrow ', 'Left-Right Arrow'],
      ['⇒', '\\Rightarrow ', 'Implies'], ['⇔', '\\Leftrightarrow ', 'If and Only If'], ['∴', '\\therefore ', 'Therefore'], ['∵', '\\because ', 'Because'], ['·', '\\cdot ', 'Dot Multiply'],
    ],
  },
  {
    id: 'greek',
    title: 'Greek Letters',
    items: [
      ['α', '\\alpha ', 'alpha'], ['β', '\\beta ', 'beta'], ['γ', '\\gamma ', 'gamma'], ['δ', '\\delta ', 'delta'],
      ['ε', '\\epsilon ', 'epsilon'], ['ζ', '\\zeta ', 'zeta'], ['η', '\\eta ', 'eta'], ['θ', '\\theta ', 'theta'],
      ['ι', '\\iota ', 'iota'], ['κ', '\\kappa ', 'kappa'], ['λ', '\\lambda ', 'lambda'], ['μ', '\\mu ', 'mu'],
      ['ν', '\\nu ', 'nu'], ['ξ', '\\xi ', 'xi'], ['π', '\\pi ', 'pi'], ['ρ', '\\rho ', 'rho'],
      ['σ', '\\sigma ', 'sigma'], ['τ', '\\tau ', 'tau'], ['υ', '\\upsilon ', 'upsilon'], ['φ', '\\phi ', 'phi'],
      ['ϕ', '\\varphi ', 'varphi'], ['χ', '\\chi ', 'chi'], ['ψ', '\\psi ', 'psi'], ['ω', '\\omega ', 'omega'],
      ['Γ', '\\Gamma ', 'Gamma'], ['Δ', '\\Delta ', 'Delta'], ['Θ', '\\Theta ', 'Theta'], ['Λ', '\\Lambda ', 'Lambda'],
      ['Ξ', '\\Xi ', 'Xi'], ['Π', '\\Pi ', 'Pi'], ['Σ', '\\Sigma ', 'Sigma'], ['Φ', '\\Phi ', 'Phi'],
      ['Ψ', '\\Psi ', 'Psi'], ['Ω', '\\Omega ', 'Omega'],
    ],
  },
  {
    id: 'operators',
    title: 'Operators & Sets',
    items: [
      ['⊕', '\\oplus ', 'Direct Sum'], ['⊗', '\\otimes ', 'Tensor Product'], ['∘', '\\circ ', 'Composition'], ['∗', '\\ast ', 'Asterisk'],
      ['⊂', '\\subset ', 'Subset'], ['⊃', '\\supset ', 'Superset'], ['⊆', '\\subseteq ', 'Subset or Equal'], ['⊇', '\\supseteq ', 'Superset or Equal'],
      ['¬', '\\neg ', 'Logical Not'], ['∧', '\\land ', 'Logical And'], ['∨', '\\lor ', 'Logical Or'], ['⊢', '\\vdash ', 'Proves'],
      ['⊨', '\\models ', 'Models'], ['≃', '\\simeq ', 'Asymptotically Equal'], ['∼', '\\sim ', 'Similar'], ['≈', '\\approx ', 'Approx'],
    ],
  },
  {
    id: 'arrows',
    title: 'Arrows',
    items: [
      ['←', '\\leftarrow ', 'Left'], ['→', '\\rightarrow ', 'Right'], ['↑', '\\uparrow ', 'Up'], ['↓', '\\downarrow ', 'Down'],
      ['↔', '\\leftrightarrow ', 'Left-Right'], ['↕', '\\updownarrow ', 'Up-Down'], ['⇐', '\\Leftarrow ', 'Double Left'], ['⇒', '\\Rightarrow ', 'Double Right'],
      ['⇑', '\\Uparrow ', 'Double Up'], ['⇓', '\\Downarrow ', 'Double Down'], ['⇔', '\\Leftrightarrow ', 'Double Left-Right'], ['↦', '\\mapsto ', 'Maps To'],
      ['⟶', '\\longrightarrow ', 'Long Right'], ['⟹', '\\Longrightarrow ', 'Long Implies'], ['⟺', '\\Longleftrightarrow ', 'Long Iff'], ['↗', '\\nearrow ', 'NE Arrow'],
      ['↘', '\\searrow ', 'SE Arrow'],
    ],
  },
  {
    id: 'sets',
    title: 'Letter-Like & Sets',
    items: [
      ['ℝ', '\\mathbb{R}', 'Real Numbers'], ['ℕ', '\\mathbb{N}', 'Natural Numbers'], ['ℤ', '\\mathbb{Z}', 'Integers'], ['ℚ', '\\mathbb{Q}', 'Rationals'],
      ['ℂ', '\\mathbb{C}', 'Complex Numbers'], ['ℏ', '\\hbar ', 'Reduced Planck'], ['ℓ', '\\ell ', 'Script l'], ['℘', '\\wp ', 'Weierstrass p'],
      ['ℜ', '\\Re ', 'Real Part'], ['ℑ', '\\Im ', 'Imaginary Part'], ['ℵ', '\\aleph ', 'Aleph'], ['R', 'R\\ ', 'Rand (ZAR)'],
    ],
  },
  {
    id: 'geometry',
    title: 'Geometry & CAPS',
    items: [
      ['∠', '\\angle ', 'Angle'], ['△', '\\triangle ', 'Triangle'], ['∥', '\\parallel ', 'Parallel'], ['⊥', '\\perp ', 'Perpendicular'],
      ['≡', '\\equiv ', 'Congruent'], ['∼', '\\sim ', 'Similar'], ['≅', '\\cong ', 'Congruent (≅)'], ['°', '^{\\circ}', 'Degree'],
      ['′', "'", 'Prime / Minutes'], ['″', "''", 'Double Prime / Seconds'], ['Â₁', '\\hat{$1}_{$2}', 'Angle Hat with Subscript'],
    ],
  },
];

// All 11 MS Word Equation Structure Menus
export const MATH_STRUCTURES = [
  {
    id: 'fraction',
    label: 'Fraction',
    iconLatex: '\\frac{x}{y}',
    groups: [
      {
        title: 'Fraction',
        items: [
          { title: 'Stacked Fraction', preview: '\\frac{\\square}{\\square}', template: '\\frac{$1}{$2}' },
          { title: 'Skewed Fraction', preview: '{}^{\\square}\\!/\\!{}_{\\square}', template: '{}^{$1}\\!/\\!{}_{$2}' },
          { title: 'Linear Fraction', preview: '\\square/\\square', template: '$1/$2' },
          { title: 'Small Fraction', preview: '\\tfrac{\\square}{\\square}', template: '\\tfrac{$1}{$2}' },
        ],
      },
      {
        title: 'Common Fraction',
        items: [
          { title: 'dy/dx', preview: '\\frac{dy}{dx}', template: '\\frac{dy}{dx}' },
          { title: 'Δy/Δx', preview: '\\frac{\\Delta y}{\\Delta x}', template: '\\frac{\\Delta y}{\\Delta x}' },
          { title: '∂y/∂x', preview: '\\frac{\\partial y}{\\partial x}', template: '\\frac{\\partial y}{\\partial x}' },
          { title: 'δy/δx', preview: '\\frac{\\delta y}{\\delta x}', template: '\\frac{\\delta y}{\\delta x}' },
          { title: 'π/2', preview: '\\frac{\\pi}{2}', template: '\\frac{\\pi}{2}' },
        ],
      },
    ],
  },
  {
    id: 'script',
    label: 'Script',
    iconLatex: 'e^x',
    groups: [
      {
        title: 'Subscripts and Superscripts',
        items: [
          { title: 'Superscript', preview: '\\square^{\\square}', template: '{$1}^{$2}' },
          { title: 'Subscript', preview: '\\square_{\\square}', template: '{$1}_{$2}' },
          { title: 'Subscript-Superscript', preview: '\\square_{\\square}^{\\square}', template: '{$1}_{$2}^{$3}' },
          { title: 'Left Subscript-Superscript', preview: '{}_{\\square}^{\\square}\\square', template: '{}_{$1}^{$2}{$3}' },
        ],
      },
      {
        title: 'Common Subscripts and Superscripts',
        items: [
          { title: 'Nested Subscript-Power', preview: 'x_{y^2}', template: 'x_{y^2}' },
          { title: 'Complex Exponential', preview: 'e^{-i\\omega t}', template: 'e^{-i\\omega t}' },
          { title: 'x squared', preview: 'x^2', template: 'x^2' },
          { title: 'Left-scripted Y', preview: '{}_{1}^{n}Y', template: '{}_{1}^{n}Y' },
        ],
      },
    ],
  },
  {
    id: 'radical',
    label: 'Radical',
    iconLatex: '\\sqrt[n]{x}',
    groups: [
      {
        title: 'Radicals',
        items: [
          { title: 'Square Root', preview: '\\sqrt{\\square}', template: '\\sqrt{$1}' },
          { title: 'Radical with Degree', preview: '\\sqrt[\\square]{\\square}', template: '\\sqrt[$1]{$2}' },
          { title: 'Square Root with 2', preview: '\\sqrt[2]{\\square}', template: '\\sqrt[2]{$1}' },
          { title: 'Cube Root', preview: '\\sqrt[3]{\\square}', template: '\\sqrt[3]{$1}' },
        ],
      },
      {
        title: 'Common Radicals',
        items: [
          { title: 'Quadratic Formula', preview: '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', template: '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', wide: true },
          { title: 'Pythagorean Root', preview: '\\sqrt{a^2 + b^2}', template: '\\sqrt{a^2 + b^2}', wide: true },
        ],
      },
    ],
  },
  {
    id: 'integral',
    label: 'Integral',
    iconLatex: '\\int_{-x}^{x}',
    groups: [
      {
        title: 'Integrals',
        items: [
          { title: 'Indefinite Integral', preview: '\\int \\square', template: '\\int $1 \\,dx' },
          { title: 'Definite Integral', preview: '\\int_{\\square}^{\\square} \\square', template: '\\int_{$1}^{$2} $3 \\,dx' },
          { title: 'Double Integral', preview: '\\iint \\square', template: '\\iint $1 \\,dA' },
          { title: 'Definite Double Integral', preview: '\\iint_{\\square} \\square', template: '\\iint_{$1} $2 \\,dA' },
          { title: 'Triple Integral', preview: '\\iiint \\square', template: '\\iiint $1 \\,dV' },
          { title: 'Contour Integral', preview: '\\oint \\square', template: '\\oint $1 \\,ds' },
          { title: 'Definite Contour Integral', preview: '\\oint_{\\square} \\square', template: '\\oint_{$1} $2 \\,ds' },
        ],
      },
      {
        title: 'Common Integrals',
        items: [
          { title: 'Definite f(x) dx', preview: '\\int_{a}^{b} f(x)\\,dx', template: '\\int_{a}^{b} f(x)\\,dx', wide: true },
          { title: 'Improper Exponential', preview: '\\int_{0}^{\\infty} e^{-x}\\,dx', template: '\\int_{0}^{\\infty} e^{-x}\\,dx', wide: true },
        ],
      },
    ],
  },
  {
    id: 'largeop',
    label: 'Large Op',
    iconLatex: '\\sum_{i=0}^{n}',
    groups: [
      {
        title: 'Summations',
        items: [
          { title: 'Summation', preview: '\\sum \\square', template: '\\sum $1' },
          { title: 'Summation with Limits', preview: '\\sum_{\\square}^{\\square} \\square', template: '\\sum_{$1}^{$2} $3' },
          { title: 'Summation Sub-Sup Limits', preview: '\\sum\\nolimits_{\\square}^{\\square} \\square', template: '\\sum\\nolimits_{$1}^{$2} $3' },
          { title: 'Summation with Lower Limit', preview: '\\sum_{\\square} \\square', template: '\\sum_{$1} $2' },
        ],
      },
      {
        title: 'Products & Co-Products',
        items: [
          { title: 'Product', preview: '\\prod \\square', template: '\\prod $1' },
          { title: 'Product with Limits', preview: '\\prod_{\\square}^{\\square} \\square', template: '\\prod_{$1}^{$2} $3' },
          { title: 'Co-Product', preview: '\\coprod \\square', template: '\\coprod $1' },
          { title: 'Co-Product with Limits', preview: '\\coprod_{\\square}^{\\square} \\square', template: '\\coprod_{$1}^{$2} $3' },
        ],
      },
      {
        title: 'Unions, Intersections & Logic',
        items: [
          { title: 'Union with Limits', preview: '\\bigcup_{\\square}^{\\square} \\square', template: '\\bigcup_{$1}^{$2} $3' },
          { title: 'Intersection with Limits', preview: '\\bigcap_{\\square}^{\\square} \\square', template: '\\bigcap_{$1}^{$2} $3' },
          { title: 'Big Disjunction', preview: '\\bigvee_{\\square}^{\\square} \\square', template: '\\bigvee_{$1}^{$2} $3' },
          { title: 'Big Conjunction', preview: '\\bigwedge_{\\square}^{\\square} \\square', template: '\\bigwedge_{$1}^{$2} $3' },
        ],
      },
      {
        title: 'Common Large Operators',
        items: [
          { title: 'Binomial Sum', preview: '\\sum_{k} \\binom{n}{k}', template: '\\sum_{k} \\binom{n}{k}' },
          { title: 'Sum i=0 to n', preview: '\\sum_{i=0}^{n} \\square', template: '\\sum_{i=0}^{n} $1' },
          { title: 'Product k=1 to n', preview: '\\prod_{k=1}^{n} A_k', template: '\\prod_{k=1}^{n} A_k' },
        ],
      },
    ],
  },
  {
    id: 'bracket',
    label: 'Bracket',
    iconLatex: '\\{()\\}',
    groups: [
      {
        title: 'Brackets',
        items: [
          { title: 'Parentheses', preview: '(\\square)', template: '\\left($1\\right)' },
          { title: 'Square Brackets', preview: '[\\square]', template: '\\left[$1\\right]' },
          { title: 'Curly Braces', preview: '\\{\\square\\}', template: '\\left\\{$1\\right\\}' },
          { title: 'Angle Brackets', preview: '\\langle\\square\\rangle', template: '\\left\\langle $1 \\right\\rangle' },
          { title: 'Floor', preview: '\\lfloor\\square\\rfloor', template: '\\left\\lfloor $1 \\right\\rfloor' },
          { title: 'Ceiling', preview: '\\lceil\\square\\rceil', template: '\\left\\lceil $1 \\right\\rceil' },
          { title: 'Absolute Value', preview: '|\\square|', template: '\\left|$1\\right|' },
          { title: 'Norm', preview: '\\|\\square\\|', template: '\\left\\|$1\\right\\|' },
        ],
      },
      {
        title: 'Brackets with Separators & Cases',
        items: [
          { title: 'Paren with Bar', preview: '(\\square|\\square)', template: '\\left($1 \\middle| $2\\right)' },
          { title: 'Set Builder', preview: '\\{\\square|\\square\\}', template: '\\left\\{$1 \\middle| $2\\right\\}' },
          { title: 'Bra-Ket', preview: '\\langle\\square|\\square\\rangle', template: '\\left\\langle $1 \\middle| $2 \\right\\rangle' },
          { title: 'Piecewise Cases', preview: '\\begin{cases} a & b \\\\ c & d \\end{cases}', template: '\\begin{cases} $1 & $2 \\\\ $3 & $4 \\end{cases}', wide: true },
        ],
      },
      {
        title: 'Single Brackets',
        items: [
          { title: 'Left Paren', preview: '(\\square', template: '\\left($1\\right.' },
          { title: 'Right Paren', preview: '\\square)', template: '\\left.$1\\right)' },
          { title: 'Left Brace', preview: '\\{\\square', template: '\\left\\{$1\\right.' },
          { title: 'Right Bar (Eval)', preview: '\\square\\big|', template: '\\left.$1\\right|_{$2}^{$3}' },
        ],
      },
    ],
  },
  {
    id: 'function',
    label: 'Function',
    iconLatex: '\\sin\\theta',
    groups: [
      {
        title: 'Trigonometric Functions',
        items: [
          { title: 'Sine', preview: '\\sin\\square', template: '\\sin($1)' },
          { title: 'Cosine', preview: '\\cos\\square', template: '\\cos($1)' },
          { title: 'Tangent', preview: '\\tan\\square', template: '\\tan($1)' },
          { title: 'Cosecant', preview: '\\csc\\square', template: '\\csc($1)' },
          { title: 'Secant', preview: '\\sec\\square', template: '\\sec($1)' },
          { title: 'Cotangent', preview: '\\cot\\square', template: '\\cot($1)' },
        ],
      },
      {
        title: 'Inverse Functions',
        items: [
          { title: 'Arcsine', preview: '\\sin^{-1}\\square', template: '\\sin^{-1}($1)' },
          { title: 'Arccosine', preview: '\\cos^{-1}\\square', template: '\\cos^{-1}($1)' },
          { title: 'Arctangent', preview: '\\tan^{-1}\\square', template: '\\tan^{-1}($1)' },
          { title: 'Arccosecant', preview: '\\csc^{-1}\\square', template: '\\csc^{-1}($1)' },
          { title: 'Arcsecant', preview: '\\sec^{-1}\\square', template: '\\sec^{-1}($1)' },
          { title: 'Arccotangent', preview: '\\cot^{-1}\\square', template: '\\cot^{-1}($1)' },
        ],
      },
      {
        title: 'Hyperbolic & Inverse Hyperbolic',
        items: [
          { title: 'sinh', preview: '\\sinh\\square', template: '\\sinh($1)' },
          { title: 'cosh', preview: '\\cosh\\square', template: '\\cosh($1)' },
          { title: 'tanh', preview: '\\tanh\\square', template: '\\tanh($1)' },
          { title: 'sinh⁻¹', preview: '\\sinh^{-1}\\square', template: '\\sinh^{-1}($1)' },
          { title: 'cosh⁻¹', preview: '\\cosh^{-1}\\square', template: '\\cosh^{-1}($1)' },
          { title: 'tanh⁻¹', preview: '\\tanh^{-1}\\square', template: '\\tanh^{-1}($1)' },
        ],
      },
    ],
  },
  {
    id: 'accent',
    label: 'Accent',
    iconLatex: '\\ddot{a}',
    groups: [
      {
        title: 'Accents',
        items: [
          { title: 'Dot', preview: '\\dot{\\square}', template: '\\dot{$1}' },
          { title: 'Double Dot', preview: '\\ddot{\\square}', template: '\\ddot{$1}' },
          { title: 'Hat (Angle / Unit)', preview: '\\hat{\\square}', template: '\\hat{$1}' },
          { title: 'Check', preview: '\\check{\\square}', template: '\\check{$1}' },
          { title: 'Acute', preview: '\\acute{\\square}', template: '\\acute{$1}' },
          { title: 'Grave', preview: '\\grave{\\square}', template: '\\grave{$1}' },
          { title: 'Breve', preview: '\\breve{\\square}', template: '\\breve{$1}' },
          { title: 'Tilde', preview: '\\tilde{\\square}', template: '\\tilde{$1}' },
          { title: 'Bar', preview: '\\bar{\\square}', template: '\\bar{$1}' },
          { title: 'Vector Arrow', preview: '\\vec{\\square}', template: '\\vec{$1}' },
          { title: 'Over-Right Arrow', preview: '\\overrightarrow{\\square}', template: '\\overrightarrow{$1}' },
          { title: 'Over-Left-Right Arrow', preview: '\\overleftrightarrow{\\square}', template: '\\overleftrightarrow{$1}' },
          { title: 'Overbrace', preview: '\\overbrace{\\square}^{\\square}', template: '\\overbrace{$1}^{$2}' },
          { title: 'Underbrace', preview: '\\underbrace{\\square}_{\\square}', template: '\\underbrace{$1}_{$2}' },
        ],
      },
      {
        title: 'Boxed, Overbars & Underbars',
        items: [
          { title: 'Boxed Formula', preview: '\\boxed{\\square}', template: '\\boxed{$1}' },
          { title: 'Overline', preview: '\\overline{\\square}', template: '\\overline{$1}' },
          { title: 'Underline', preview: '\\underline{\\square}', template: '\\underline{$1}' },
          { title: 'Common Boxed', preview: '\\boxed{a^2 = b^2 + c^2}', template: '\\boxed{a^2 = b^2 + c^2}', wide: true },
        ],
      },
    ],
  },
  {
    id: 'limit',
    label: 'Limit/Log',
    iconLatex: '\\lim_{n\\to\\infty}',
    groups: [
      {
        title: 'Functions',
        items: [
          { title: 'Log Base b', preview: '\\log_{\\square}\\square', template: '\\log_{$1} $2' },
          { title: 'Log', preview: '\\log\\square', template: '\\log $1' },
          { title: 'Limit', preview: '\\lim_{\\square}\\square', template: '\\lim_{$1 \\to $2} $3' },
          { title: 'Minimum', preview: '\\min_{\\square}\\square', template: '\\min_{$1} $2' },
          { title: 'Maximum', preview: '\\max_{\\square}\\square', template: '\\max_{$1} $2' },
          { title: 'Natural Log', preview: '\\ln\\square', template: '\\ln $1' },
        ],
      },
      {
        title: 'Common Functions',
        items: [
          { title: 'Euler Limit', preview: '\\lim_{n\\to\\infty}\\left(1+\\frac{1}{n}\\right)^n', template: '\\lim_{n \\to \\infty} \\left(1 + \\frac{1}{n}\\right)^n', wide: true },
          { title: 'Max Over Interval', preview: '\\max_{0\\le x\\le 1} xe^{-x^2}', template: '\\max_{0 \\le x \\le 1} x e^{-x^2}', wide: true },
        ],
      },
    ],
  },
  {
    id: 'operator',
    label: 'Operator',
    iconLatex: '\\triangleq',
    groups: [
      {
        title: 'Basic Operators',
        items: [
          { title: 'Defined As (:=)', preview: ':=', template: ':= ' },
          { title: 'Equal (==)', preview: '==', template: '== ' },
          { title: 'Plus Equals', preview: '+=', template: '+= ' },
          { title: 'Minus Equals', preview: '-=', template: '-= ' },
          { title: 'Equal by Def', preview: '\\overset{\\text{def}}{=}', template: '\\overset{\\text{def}}{=} ' },
          { title: 'Measured By', preview: '\\overset{m}{=}', template: '\\overset{m}{=} ' },
          { title: 'Delta Equals', preview: '\\triangleq', template: '\\triangleq ' },
        ],
      },
      {
        title: 'Operator Structures (Labeled Arrows)',
        items: [
          { title: 'Left Arrow Label Below', preview: '\\xleftarrow[\\square]{}', template: '\\xleftarrow[$1]{}' },
          { title: 'Right Arrow Label Below', preview: '\\xrightarrow[\\square]{}', template: '\\xrightarrow[$1]{}' },
          { title: 'Left Arrow Label Above', preview: '\\xleftarrow{\\square}', template: '\\xleftarrow{$1}' },
          { title: 'Right Arrow Label Above', preview: '\\xrightarrow{\\square}', template: '\\xrightarrow{$1}' },
          { title: 'Double Right Above', preview: '\\xRightarrow{\\square}', template: '\\xRightarrow{$1}' },
          { title: 'Double Left-Right Above', preview: '\\xLeftrightarrow{\\square}', template: '\\xLeftrightarrow{$1}' },
          { title: 'Yields', preview: '\\xrightarrow{\\text{yields}}', template: '\\xrightarrow{\\text{yields}} ', wide: true },
          { title: 'Heat / Delta', preview: '\\xrightarrow{\\Delta}', template: '\\xrightarrow{\\Delta} ' },
        ],
      },
    ],
  },
  {
    id: 'matrix',
    label: 'Matrix',
    iconLatex: '\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}',
    groups: [
      {
        title: 'Empty Matrices',
        items: [
          { title: '1×2 Matrix', preview: '\\begin{matrix}\\square & \\square\\end{matrix}', template: '\\begin{matrix} $1 & $2 \\end{matrix}' },
          { title: '2×1 Matrix', preview: '\\begin{matrix}\\square \\\\ \\square\\end{matrix}', template: '\\begin{matrix} $1 \\\\ $2 \\end{matrix}' },
          { title: '2×2 Matrix', preview: '\\begin{matrix}\\square & \\square \\\\ \\square & \\square\\end{matrix}', template: '\\begin{matrix} $1 & $2 \\\\ $3 & $4 \\end{matrix}' },
          { title: '3×3 Matrix', preview: '\\begin{matrix}\\square&\\square&\\square\\\\\\square&\\square&\\square\\\\\\square&\\square&\\square\\end{matrix}', template: '\\begin{matrix} $1 & $2 & $3 \\\\ $4 & $5 & $6 \\\\ $7 & $8 & $9 \\end{matrix}' },
        ],
      },
      {
        title: 'Dots',
        items: [
          { title: 'Center Dots', preview: '\\cdots', template: '\\cdots ' },
          { title: 'Lower Dots', preview: '\\ldots', template: '\\ldots ' },
          { title: 'Vertical Dots', preview: '\\vdots', template: '\\vdots ' },
          { title: 'Diagonal Dots', preview: '\\ddots', template: '\\ddots ' },
        ],
      },
      {
        title: 'Identity & Bracketed Matrices',
        items: [
          { title: '2×2 Identity', preview: '\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}', template: '\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}' },
          { title: '3×3 Identity', preview: '\\begin{pmatrix}1&0&0\\\\0&1&0\\\\0&0&1\\end{pmatrix}', template: '\\begin{pmatrix} 1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1 \\end{pmatrix}' },
          { title: 'Paren Matrix', preview: '\\begin{pmatrix}\\square&\\square\\\\\\square&\\square\\end{pmatrix}', template: '\\begin{pmatrix} $1 & $2 \\\\ $3 & $4 \\end{pmatrix}' },
          { title: 'Bracket Matrix', preview: '\\begin{bmatrix}\\square&\\square\\\\\\square&\\square\\end{bmatrix}', template: '\\begin{bmatrix} $1 & $2 \\\\ $3 & $4 \\end{bmatrix}' },
          { title: 'Determinant', preview: '\\begin{vmatrix}\\square&\\square\\\\\\square&\\square\\end{vmatrix}', template: '\\begin{vmatrix} $1 & $2 \\\\ $3 & $4 \\end{vmatrix}' },
          { title: 'Norm Matrix', preview: '\\begin{Vmatrix}\\square&\\square\\\\\\square&\\square\\end{Vmatrix}', template: '\\begin{Vmatrix} $1 & $2 \\\\ $3 & $4 \\end{Vmatrix}' },
          { title: 'Sparse Matrix', preview: '\\begin{pmatrix}\\square&\\cdots&\\square\\\\\\vdots&\\ddots&\\vdots\\\\\\square&\\cdots&\\square\\end{pmatrix}', template: '\\begin{pmatrix} $1 & \\cdots & $2 \\\\ \\vdots & \\ddots & \\vdots \\\\ $3 & \\cdots & $4 \\end{pmatrix}', wide: true },
        ],
      },
    ],
  },
];

export const MATH_DOMAIN = {
  id: 'math',
  label: 'Equation',
  icon: 'π',
  storageKey: 'kalamo.myEquations',
  builtins: MATH_BUILTINS,
  symbolCategories: MATH_SYMBOL_CATEGORIES,
  structures: MATH_STRUCTURES,
};
