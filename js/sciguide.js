// Physical Sciences & mhchem reference guide for Kalamo Bhala (Split View lookup pane, /sciguide).
// Written for South African CAPS Physical Sciences (Grade 10-12), teachers and lecturers. The data sheet facts are the
// constants and formulas printed on the NSC Physical Sciences data sheets (Paper 1 Physics, Paper 2 Chemistry).
// Code spans are written ⟦like this⟧ below and turned into Markdown backticks (String.raw keeps every backslash).

const RAW = String.raw`# Physical Sciences & Chemistry Guide

Use this guide side by side with your document. Select any formula and click **"Paste at cursor"**, or use **"Insert at cursor"** at the top for the whole guide. **"+ Save copy to project"** keeps your own editable copy.

---

## 1. Quick start: How to add formulas to your notes

Most people work in **Format mode** (the default visual editor). Here is how to work in each mode:

### In Format Mode (the standard visual view):
1. **The Science dialog (easiest):**
   - Type **/science** (or **/chem**, **/physics**) anywhere in your document, or click the **∑** button on the toolbar and choose **Science**.
   - Build or type your formula with live preview, then click ⟦Insert Inline ($)⟧ to put it in a sentence, or ⟦Insert Block ($$)⟧ for its own centered line.
2. **From this Guide (one-click):**
   - Select any formula or table row in this guide pane on the right.
   - Click the floating **"Paste at cursor"** button. The drawn formula appears at your cursor.
3. **Copy & Paste from clipboard:**
   - Copy any equation code (for example ⟦$\ce{2H2 + O2 -> 2H2O}$⟧) and paste it into your document. Kalamo automatically converts it into a drawn formula on paste!
4. **Edit an existing formula:**
   - Click directly on any drawn inline equation in your text: a floating edit pill pops up with an input box, **✓** (save), **✕** (cancel), and **🗑️** (delete).
   - For block equations (⟦$$...$$⟧), click the equation to edit its code, and click **"Done"** (or click outside) when done.
5. **Dictation:** Type **/dictatescience** and speak chemistry or physics formulas into your microphone.
6. **Read aloud:** Press **Alt+A** or click **Read aloud** — Kalamo reads chemistry equations aloud as a teacher would (*"2 H 2 plus O 2 yields 2 H 2 O"*).

*(Note: Typing raw text like ⟦\ce{...}⟧ directly into a Format mode paragraph stays as plain text. Use **/science**, paste from clipboard, or use MD mode below.)*

### In MD Mode (Markdown source):
1. Click **MD** in the top bar to switch to Markdown source.
2. Type your formula wrapped in single dollar signs for inline: ⟦$\ce{2H2 + O2 -> 2H2O}$⟧ or ⟦$\pu{9,8 m.s^-2}$⟧.
3. For a display equation on its own line, wrap in double dollar signs: ⟦$$\ce{N2 + 3H2 <=> 2NH3}$$⟧.
4. Click **Format** in the top bar to switch back: your formulas are drawn with proper subscripts, superscripts and reaction arrows!

---

## 2. mhchem cheat sheet (⟦\ce{...}⟧)

*In Format mode, type **/science** to enter these, paste them from clipboard, or click **"Paste at cursor"** from this guide. In MD mode, wrap the code in ⟦$...$⟧.*

| What you want | Type in /science or MD | Result |
| :--- | :--- | :--- |
| Formula (numbers become subscripts) | ⟦\ce{H2SO4}⟧ | $\ce{H2SO4}$ |
| Coefficient (number in front) | ⟦\ce{2H2O}⟧ | $\ce{2H2O}$ |
| Reaction arrow | ⟦\ce{A -> B}⟧ | $\ce{A -> B}$ |
| Equilibrium | ⟦\ce{A <=> B}⟧ | $\ce{A <=> B}$ |
| Equilibrium lying to the right | ⟦\ce{A <=>> B}⟧ | $\ce{A <=>> B}$ |
| Heat above the arrow | ⟦\ce{A ->[\Delta] B}⟧ | $\ce{A ->[\Delta] B}$ |
| Catalyst above, condition below | ⟦\ce{A ->[Pt][450 °C] B}⟧ | $\ce{A ->[Pt][450 °C] B}$ |
| States | ⟦\ce{NaCl(aq)}⟧, ⟦(s)⟧, ⟦(l)⟧, ⟦(g)⟧ | $\ce{NaCl(aq)}$, $\ce{Fe(s)}$, $\ce{H2O(l)}$, $\ce{CO2(g)}$ |
| Ion with charge 1 | ⟦\ce{Na+}⟧, ⟦\ce{Cl-}⟧ | $\ce{Na+}$, $\ce{Cl-}$ |
| Ion with a bigger charge | ⟦\ce{Fe^3+}⟧, ⟦\ce{SO4^2-}⟧ | $\ce{Fe^3+}$, $\ce{SO4^2-}$ |
| Electron | ⟦\ce{e-}⟧ | $\ce{e-}$ |
| Precipitate | ⟦\ce{AgCl v}⟧ | $\ce{AgCl v}$ |
| Gas given off | ⟦\ce{CO2 ^}⟧ | $\ce{CO2 ^}$ |
| Hydrate | ⟦\ce{CuSO4*5H2O}⟧ | $\ce{CuSO4*5H2O}$ |
| Isotope / nuclide | ⟦\ce{^{235}_{92}U}⟧ | $\ce{^{235}_{92}U}$ |
| Oxidation number (Roman) | ⟦\ce{Fe^{III}Cl3}⟧ | $\ce{Fe^{III}Cl3}$ |
| Oxidation number above | ⟦\overset{+3}{\ce{Fe}}⟧ | $\overset{+3}{\ce{Fe}}$ |
| Brackets in a formula | ⟦\ce{Ca(OH)2}⟧ | $\ce{Ca(OH)2}$ |
| Bonds | ⟦\ce{H-C#N}⟧, ⟦\ce{CH2=CH2}⟧ | $\ce{H-C#N}$, $\ce{CH2=CH2}$ |

*Tip: put spaces around ⟦+⟧ and around arrows, and no space inside a formula. A ⟦+⟧ straight after a formula is a charge.*

---

## 3. Units with ⟦\pu{...}⟧

*In Format mode, type **/science** and open the **Units** tab, paste from clipboard, or click **"Paste at cursor"** from this guide. In MD mode, wrap the code in ⟦$...$⟧.*

| Quantity | Type in /science or MD | Result |
| :--- | :--- | :--- |
| Acceleration | ⟦\pu{9,8 m.s^-2}⟧ | $\pu{9,8 m.s^-2}$ |
| Velocity | ⟦\pu{340 m.s^-1}⟧ | $\pu{340 m.s^-1}$ |
| Scientific notation (e = × 10) | ⟦\pu{6,02e23 mol^-1}⟧ | $\pu{6,02e23 mol^-1}$ |
| Heat of reaction | ⟦\pu{-286 kJ.mol^-1}⟧ | $\pu{-286 kJ.mol^-1}$ |
| Concentration | ⟦\pu{0,1 mol.dm^-3}⟧ | $\pu{0,1 mol.dm^-3}$ |
| Molar mass | ⟦\pu{58,5 g.mol^-1}⟧ | $\pu{58,5 g.mol^-1}$ |
| Resistance | ⟦\pu{5 \Omega}⟧ | $\pu{5 \Omega}$ |
| Temperature | ⟦\pu{25 °C}⟧, ⟦\pu{298 K}⟧ | $\pu{25 °C}$, $\pu{298 K}$ |
| Volume | ⟦\pu{22,4 dm^3}⟧ | $\pu{22,4 dm^3}$ |

*A dot ⟦.⟧ between units is a multiplication dot, ⟦^-1⟧ means "per". South African papers use a decimal comma: ⟦9,8⟧. Read aloud says "9 comma 8 metres per second squared".*

---

## 4. Physics data sheet (Paper 1)

### Physical constants

| Name | Symbol | Value |
| :--- | :--- | :--- |
| Acceleration due to gravity | $g$ | $\pu{9,8 m.s^-2}$ |
| Universal gravitational constant | $G$ | $\pu{6,67e-11 N.m^2.kg^-2}$ |
| Radius of the Earth | $R_E$ | $\pu{6,38e6 m}$ |
| Mass of the Earth | $M_E$ | $\pu{5,98e24 kg}$ |
| Speed of light in a vacuum | $c$ | $\pu{3,0e8 m.s^-1}$ |
| Planck's constant | $h$ | $\pu{6,63e-34 J.s}$ |
| Coulomb's constant | $k$ | $\pu{9,0e9 N.m^2.C^-2}$ |
| Charge on an electron | $e$ | $\pu{-1,6e-19 C}$ |
| Electron mass | $m_e$ | $\pu{9,11e-31 kg}$ |

### Motion

$$
v_f = v_i + a\Delta t
$$

$$
\Delta x = v_i\Delta t + \frac{1}{2}a\Delta t^2
$$

$$
v_f^2 = v_i^2 + 2a\Delta x
$$

$$
\Delta x = \left(\frac{v_i + v_f}{2}\right)\Delta t
$$

### Force and momentum

| Name | Formula |
| :--- | :--- |
| Newton's second law | $F_{net} = ma$ |
| Weight | $w = mg$ |
| Friction | $f_s^{max} = \mu_s N$, $f_k = \mu_k N$ |
| Momentum | $p = mv$ |
| Impulse | $F_{net}\Delta t = \Delta p = mv_f - mv_i$ |
| Universal gravitation | $F = \frac{Gm_1m_2}{d^2}$ |
| Gravitational acceleration | $g = \frac{GM}{d^2}$ |

### Work, energy and power

| Name | Formula |
| :--- | :--- |
| Work | $W = F\Delta x\cos\theta$ |
| Gravitational potential energy | $E_P = mgh$ |
| Kinetic energy | $E_K = \frac{1}{2}mv^2$ |
| Work-energy theorem | $W_{net} = \Delta E_K$ |
| Non-conservative forces | $W_{nc} = \Delta E_K + \Delta E_P$ |
| Power | $P = \frac{W}{\Delta t}$, $P_{ave} = Fv_{ave}$ |

### Waves, sound and light

| Name | Formula |
| :--- | :--- |
| Wave equation | $v = f\lambda$, $T = \frac{1}{f}$ |
| Doppler effect | $f_L = \frac{v \pm v_L}{v \pm v_s}f_s$ |
| Photon energy | $E = hf = \frac{hc}{\lambda}$ |
| Photoelectric effect | $E = W_0 + E_{k(max)}$, $W_0 = hf_0$, $E_{k(max)} = \frac{1}{2}mv_{max}^2$ |

### Electrostatics

| Name | Formula |
| :--- | :--- |
| Coulomb's law | $F = \frac{kQ_1Q_2}{r^2}$ |
| Electric field | $E = \frac{kQ}{r^2}$, $E = \frac{F}{q}$ |
| Potential difference | $V = \frac{W}{q}$ |
| Number of electrons | $n = \frac{Q}{e}$ |

### Electric circuits and alternating current

| Name | Formula |
| :--- | :--- |
| Resistance (Ohm's law) | $R = \frac{V}{I}$ |
| Emf and internal resistance | $\varepsilon = I(R + r)$ |
| Series and parallel | $R_s = R_1 + R_2 + \dots$, $\frac{1}{R_p} = \frac{1}{R_1} + \frac{1}{R_2} + \dots$ |
| Charge | $q = I\Delta t$ |
| Energy | $W = Vq = VI\Delta t = I^2R\Delta t = \frac{V^2\Delta t}{R}$ |
| Power | $P = \frac{W}{\Delta t} = VI = I^2R = \frac{V^2}{R}$ |
| Root mean square | $I_{rms} = \frac{I_{max}}{\sqrt{2}}$, $V_{rms} = \frac{V_{max}}{\sqrt{2}}$ |
| Average power (AC) | $P_{ave} = V_{rms}I_{rms} = I_{rms}^2R = \frac{V_{rms}^2}{R}$ |

---

## 5. Chemistry data sheet (Paper 2)

### Physical constants

| Name | Symbol | Value |
| :--- | :--- | :--- |
| Standard pressure | $p^{\theta}$ | $\pu{1,013e5 Pa}$ |
| Molar gas volume at STP | $V_m$ | $\pu{22,4 dm^3.mol^-1}$ |
| Standard temperature | $T^{\theta}$ | $\pu{273 K}$ |
| Charge on an electron | $e$ | $\pu{-1,6e-19 C}$ |
| Avogadro's constant | $N_A$ | $\pu{6,02e23 mol^-1}$ |

### Formulas

| Name | Formula |
| :--- | :--- |
| Amount of substance | $n = \frac{m}{M}$, $n = \frac{N}{N_A}$ |
| Concentration | $c = \frac{n}{V}$, $c = \frac{m}{MV}$ |
| Gas volume at STP | $n = \frac{V}{V_m}$ |
| Titration | $\frac{c_aV_a}{c_bV_b} = \frac{n_a}{n_b}$ |
| pH | $\text{pH} = -\log[\ce{H3O+}]$ |
| Ionisation of water (at 298 K) | $K_w = [\ce{H3O+}][\ce{OH-}] = 1 \times 10^{-14}$ |
| Cell potential | $E^{\theta}_{cell} = E^{\theta}_{cathode} - E^{\theta}_{anode}$ |
| (the same, other forms) | $E^{\theta}_{cell} = E^{\theta}_{reduction} - E^{\theta}_{oxidation}$ |

*Check the data sheet of the exam you set or write: the Department of Basic Education updates it from time to time.*

---

## 6. Common reactions

| Reaction | Equation |
| :--- | :--- |
| Formation of water | $\ce{2H2(g) + O2(g) -> 2H2O(l)}$ |
| Combustion of methane | $\ce{CH4(g) + 2O2(g) -> CO2(g) + 2H2O(g)}$ |
| Photosynthesis | $\ce{6CO2 + 6H2O -> C6H12O6 + 6O2}$ |
| Neutralisation | $\ce{HCl(aq) + NaOH(aq) -> NaCl(aq) + H2O(l)}$ |
| Acid and carbonate | $\ce{CaCO3(s) + 2HCl(aq) -> CaCl2(aq) + H2O(l) + CO2(g)}$ |
| Precipitation | $\ce{Ag+(aq) + Cl-(aq) -> AgCl(s)}$ |
| Haber process | $\ce{N2(g) + 3H2(g) <=> 2NH3(g)}$ |
| Contact process | $\ce{2SO2(g) + O2(g) <=>[V2O5] 2SO3(g)}$ |
| Ostwald process (first step) | $\ce{4NH3 + 5O2 ->[Pt] 4NO + 6H2O}$ |
| Thermal decomposition | $\ce{CaCO3(s) ->[\Delta] CaO(s) + CO2(g)}$ |
| Copper reduction | $\ce{Cu^2+(aq) + 2e- -> Cu(s)}$ |
| Zinc oxidation | $\ce{Zn(s) -> Zn^2+(aq) + 2e-}$ |
| Esterification | $\ce{CH3COOH + C2H5OH <=>[H2SO4] CH3COOC2H5 + H2O}$ |
| Alpha decay | $\ce{^{238}_{92}U -> ^{234}_{90}Th + ^{4}_{2}He}$ |

---

## 7. Science dictation (⟦/dictatescience⟧)

Choose **Chemistry** or **Physics** at the top of the dictation window. The free rules work offline; **✨ Convert with AI** (when an API key is set) shows its cost before and after.

| What you say | Result |
| :--- | :--- |
| *"two H two plus O two yields two H two O"* | $\ce{2H2 + O2 -> 2H2O}$ |
| *"F E three plus"* | $\ce{Fe^{3+}}$ |
| *"S O four two minus"* | $\ce{SO4^{2-}}$ |
| *"N two plus three H two in equilibrium with two N H three"* | $\ce{N2 + 3H2 <=> 2NH3}$ |
| *"silver nitrate aqueous plus sodium chloride aqueous gives silver chloride precipitate"* | $\ce{AgNO3(aq) + NaCl(aq) -> AgCl v}$ |
| *"C U S O four dot five H two O"* | $\ce{CuSO4*5H2O}$ |
| *"nine point eight metres per second squared"* | $\pu{9.8 m.s^-2}$ |
| *"F net equals m a"* | $F_{net} = m a$ |
| *"vector F equals m vector a"* | $\vec{F} = m \vec{a}$ |

*Letters can be said one by one ("C L") or as sounds ("see ell"); element names work too ("sodium"). A number before an element is a coefficient, after it a subscript.*
`;

export const SCI_GUIDE_MD = RAW.replace(/[⟦⟧]/g, '`');
