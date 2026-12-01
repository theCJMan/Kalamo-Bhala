// Math & LaTeX Reference Guide for Kalamo Bhala (Split View lookup).
// Provides pedagogical, practical formulas and examples for novices, teachers, and students.

export const MATH_GUIDE_MD = `# Mathematics & LaTeX Guide

Welcome to the Kalamo Bhala Math Guide! Use this reference side-by-side with your document.
Select any formula or table below and click **"Paste at cursor"**, or click **"Insert at cursor"** at the top to drop whole sections into your notes.

---

## 1. Quick Starters (How to type Math)

- **Inline equation:** Wrap in single dollar signs: \`$x^2 + y^2 = r^2$\` produces $x^2 + y^2 = r^2$.
- **Display block equation:** Wrap in double dollar signs or a \`\`\`math block:
\`\`\`math
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
\`\`\`
- **Visual Editing:** Click any rendered equation in your document to open the live KaTeX editor box with preview!
- **Voice Read Aloud:** Press **Alt+A** or click **Read Aloud** — Kalamo reads math out loud in natural spoken English.
- **Voice Dictation:** Type **/dictatemath** to speak formulas into your microphone.

---

## 2. Basic Algebra & Arithmetic

| Name | Syntax | Rendered |
| :--- | :--- | :--- |
| **Fraction** | \`\\frac{a}{b}\` | $\\frac{a}{b}$ |
| **Complex Fraction** | \`\\frac{x^2 - 1}{x + 1}\` | $\\frac{x^2 - 1}{x + 1}$ |
| **Square Root** | \`\\sqrt{x}\` | $\\sqrt{x}$ |
| **N-th Root** | \`\\sqrt[3]{27}\` | $\\sqrt[3]{27}$ |
| **Power / Exponent** | \`x^2\`, \`x^{n+1}\` | $x^2$, $x^{n+1}$ |
| **Subscript** | \`x_1, x_2, a_n\` | $x_1, x_2, a_n$ |
| **Plus or Minus** | \`\\pm\`, \`\\mp\` | $\\pm$, $\\mp$ |
| **Multiplication** | \`\\times\`, \`\\cdot\` | $\\times$, $\\cdot$ |
| **Division** | \`\\div\` | $\\div$ |
| **Relations** | \`\\neq\`, \`\\leq\`, \`\\geq\`, \`\\approx\` | $\\neq$, $\\leq$, $\\geq$, $\\approx$ |
| **Infinity** | \`\\infty\` | $\\infty$ |

### Quadratic Formula Example
$$
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

---

## 3. Trigonometry & Greek Symbols

| Concept | Syntax | Rendered |
| :--- | :--- | :--- |
| **Basic Functions** | \`\\sin x, \\cos x, \\tan x\` | $\\sin x, \\cos x, \\tan x$ |
| **Trig Identity** | \`\\sin^2\\theta + \\cos^2\\theta = 1\` | $\\sin^2\\theta + \\cos^2\\theta = 1$ |
| **Degrees** | \`90^\\circ, 180^\\circ\` | $90^\\circ, 180^\\circ$ |
| **Common Greek** | \`\\alpha, \\beta, \\gamma, \\theta, \\pi, \\lambda\` | $\\alpha, \\beta, \\gamma, \\theta, \\pi, \\lambda$ |
| **Capital Greek** | \`\\Delta, \\Sigma, \\Omega\` | $\\Delta, \\Sigma, \\Omega$ |

---

## 4. South African CAPS Pure Mathematics

### Euclidean Geometry (*Meetkunde*) Proofs
In South African CAPS pure mathematics, Euclidean geometry proofs are written in a two-column **Statement & Reason** table. Type **/geometry** to insert a ready-to-use template:

| Statement | Reason |
| :--- | :--- |
| $\\hat{B}_1 = \\hat{D}_1$ | $[\\text{ext } \\angle \\text{ of cyclic quad}]$ |
| $\\hat{A} + \\hat{C} = 180^\\circ$ | $[\\text{opp } \\angle\\text{s of cyclic quad}]$ |
| $\\hat{A}_1 = \\hat{B}_2$ | $[\\angle\\text{s in same seg}]$ |
| $\\hat{C}_1 = \\hat{A}$ | $[\\text{alt } \\angle\\text{s, } AB \\parallel CD]$ |
| $\\hat{B}_2 = \\hat{D}_2$ | $[\\text{corresp } \\angle\\text{s, } AB \\parallel CD]$ |
| $\\hat{A}_2 + \\hat{B}_1 = 180^\\circ$ | $[\\text{co-int } \\angle\\text{s, } AB \\parallel CD]$ |
| $PT \\perp OT$ | $[\\text{rad } \\perp \\text{ tan}]$ |
| $PA = PB$ | $[\\text{tan from same pt}]$ |
| $\\hat{T}_1 = \\hat{A}_1$ | $[\\text{tan chord theorem}]$ |
| $MN = \\frac{1}{2}BC$ | $[\\text{midpt theorem}]$ |

*Tip: Angle hats are written as \`\\hat{A}_1\` ($\hat{A}_1$) or \`\\hat{B}\` ($\hat{B}$). Triangles use \`\\triangle ABC\` ($\triangle ABC$).*

---

## 5. Mathematical Literacy & Financial Math

### Municipal Stepped Tariff Table
Type **/tariff** to insert a municipal water or electricity stepped consumption table:

| Block (Tariff Step) | Consumption Range | Rate per kL / kWh (excl. VAT) |
| :--- | :--- | ---: |
| Step 1 (Free basic) | 0 – 6 kL | R 0,00 |
| Step 2 | > 6 – 15 kL | R 18,50 |
| Step 3 | > 15 – 30 kL | R 24,75 |
| Step 4 | > 30 kL | R 32,10 |

### Financial Interest & Growth
- **Simple Interest:** $A = P(1 + in)$
- **Compound Interest:** $A = P(1 + i)^n$
- **Inflation / Depreciation (Reducing balance):** $A = P(1 - i)^n$
- **South African Currency:** \`R\\ 1\\ 250,50\` $\\to$ $R\\ 1\\ 250,50$ (read as *1250 Rand and 50 cents* by Read Aloud).

---

## 6. Calculus & Limits

- **Derivative Definition:**
$$
f'(x) = \\lim_{h \\to 0} \\frac{f(x + h) - f(x)}{h}
$$
- **Integral:** $\\int_a^b f(x) \\, dx$
- **Summation:** $\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$

---

## 7. Function Plotter (\`/drawgraph\`)

Insert an interactive vector SVG graph anywhere using the **📈** toolbar button or by typing **/drawgraph**:

\`\`\`graph
title: Quadratic Parabola f(x) = x^2 - 4x + 3
fn: y = x^2 - 4*x + 3 | domain: -2 to 6 | color: #2563eb
grid: true
\`\`\`

### Supported Graph Features:
- \`fn: y = <expression>\`: Functions like \`x^2\`, \`2*x + 1\`, \`sin(x)\`, \`2/(x-1) + 3\`.
- \`domain: -5 to 5\`: Visible X-axis range.
- \`asymptotes: x = 1, y = 3\`: Draws dashed asymptote lines (hyperbolas).
- \`grid: true\` / \`grid: false\`: Toggle coordinate grid.
- All drawn graphs print with crisp vector SVG sharpness and automatically embed into Word (\`.docx\`) and \`.odt\` exports.

---

## 8. Math Dictation (\`/dictatemath\`)

Click **🎙️ Dictate Math** in the $\\sum$ palette or type **/dictatemath** to speak formulas naturally:

| What you speak | Resulting LaTeX |
| :--- | :--- |
| *"x squared minus 4x plus 3 equals 0"* | $x^2 - 4x + 3 = 0$ |
| *"fraction of a plus b over c"* | $\\frac{a + b}{c}$ |
| *"square root of b squared minus 4ac"* | $\\sqrt{b^2 - 4ac}$ |
| *"sine squared theta plus cosine squared theta equals 1"* | $\\sin^2\\theta + \\cos^2\\theta = 1$ |
| *"angle B 1 equals angle D 1 reason exterior angle of cyclic quad"* | $\\hat{B}_1 = \\hat{D}_1 \\quad [\\text{exterior angle of cyclic quad}]$ |
`;

