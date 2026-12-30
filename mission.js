/* STARLAB Shuttle Re-Entry: mission content. Tests run in the student's namespace using PRELUDE helpers. */
window.PRELUDE = String.raw`
import math, json
class CheckFailed(Exception):
    pass
def expect(cond, msg):
    if not cond:
        raise CheckFailed(msg)
def near(a, b, tol=0.01):
    try:
        if b == 0:
            return abs(a) <= tol
        return abs(a - b) <= tol * abs(b)
    except Exception:
        return False
def fn(name):
    f = globals().get(name)
    expect(callable(f), "I can't find a function called " + name + "(). Check the spelling on your def line.")
    return f
def var(name):
    expect(name in globals(), "I can't find a variable called " + name + ". Did you set it at the top level (not inside a function)?")
    return globals()[name]
def lst(name, n=9):
    x = var(name)
    expect(isinstance(x, list), name + " should be a list.")
    expect(len(x) == n, f"{name} has {len(x)} values but there are {n} data points. Is your append inside the loop?")
    return x
`;

/* Flight data: the handout's table (runway row removed: the Shuttle is no longer flying there). */
window.FLIGHT = {
  alt: [79000, 77000, 73000, 70000, 60000, 50000, 40000, 25000, 10000],
  rho: [0.000031244, 0.000070028, 0.00016042, 0.00025283, 0.0005097, 0.001, 0.002496, 0.008008, 0.0635],
  v: [7300, 6700, 6100, 5500, 4300, 3050, 1800, 900, 300],
  normal: [278458.8394, 525738.7494, 998313.2639, 1279094.534, 1576159.645, 1555780.551, 1492169.826, 1315537.663, 1437651.955],
};

window.MISSION = {
  id: 'reentry', title: 'Space Shuttle Re-Entry', file: 'reentry.py',
  lib: String.raw`
# Flight data (from the handout's table). Available in every step.
ALT    = [79000, 77000, 73000, 70000, 60000, 50000, 40000, 25000, 10000]          # m
RHO    = [0.000031244, 0.000070028, 0.00016042, 0.00025283, 0.0005097, 0.001, 0.002496, 0.008008, 0.0635]  # kg/m^3
V      = [7300, 6700, 6100, 5500, 4300, 3050, 1800, 900, 300]                    # m/s
NORMAL = [278458.8394, 525738.7494, 998313.2639, 1279094.534, 1576159.645, 1555780.551, 1492169.826, 1315537.663, 1437651.955]  # N
CD, AREA, MASS = 0.9, 250.0, 104000.0     # drag coefficient, reference area (m^2), mass (kg)
G0, R_EARTH = 9.81, 6.371e6               # surface gravity (m/s^2), Earth radius (m)
GAMMA = math.radians(2.0)                 # flight-path angle, 2 degrees below horizontal
`,
  steps: [
  /* 1 FBD (interactive, no code) */
  { title: 'Free-body diagram', phase: 'Model', kind: 'fbd',
    lesson: `<p>Every force analysis starts with a free-body diagram. At 70 km the Shuttle is gliding <b>2° below horizontal</b> (its flight-path angle, γ) with its nose pitched up 40° to the oncoming air.</p>
<p>Three forces act on it:</p>
<ul><li><b>Gravity (weight)</b> pulls straight down, toward Earth's center.</li>
<li><b>Drag</b> acts opposite the velocity: it is the air resisting the motion.</li>
<li><b>Lift</b> acts perpendicular to the velocity. Because the path tilts 2° down, lift tilts 2° from vertical.</li></ul>
<p>There is no thrust. The main engines shut down minutes after launch, and the Shuttle glides all the way to the runway with no engine power.</p>
<p><b>Your task:</b> point each arrow in the right direction, and decide whether thrust belongs on the diagram. Angles are measured counterclockwise from the right, like the unit circle: 0° is right, 90° is up.</p>
<p class="ap">We'll use <b>tilted axes</b> from here on: <b>x along the velocity</b> (forward) and <b>y perpendicular to it</b>. With these axes, drag and lift each lie along one axis, and only gravity needs splitting into components.</p>`,
    hints: ['The velocity points right and slightly down, at −2°. Drag points exactly the opposite way.', 'Lift is 90° counterclockwise from the velocity: −2° + 90°.', 'Gravity 270°, drag 178°, lift 88°, and thrust stays off: the Shuttle has no engine thrust during re-entry.'] },

  /* 2 gravity */
  { title: 'Gravity at altitude', phase: 'Model',
    lesson: `<p>The flight data from your handout are already loaded as Python lists: <code>ALT</code>, <code>RHO</code>, <code>V</code> and <code>NORMAL</code>, one value per data point (9 points from 79 km down to 10 km). <code>ALT[0]</code> is 79000 m, <code>V[0]</code> is 7300 m/s, and so on.</p>
<p>Gravity weakens with distance from Earth's center (Newton's law of gravitation):</p>
<div class="eq">g(h) = g₀ · ( R / (R + h) )²</div>
<p>with g₀ = 9.81 m/s² and R = 6.371 × 10⁶ m. Weight is then W = m·g, with m = 104,000 kg.</p>
<p><b>Your task:</b> write <code>gravity(h)</code>, then fill the list <code>WEIGHT</code> with the Shuttle's weight at every altitude.</p>`,
    starter: String.raw`def gravity(h):
    # TODO: inverse-square gravity at altitude h (metres)
    return G0

WEIGHT = []
for h in ALT:
    g = gravity(h)
    # TODO: append the weight (MASS times g) to WEIGHT

for h, w in zip(ALT, WEIGHT):
    print(f"{h/1000:4.0f} km   g = {gravity(h):.3f} m/s^2   W = {w:,.0f} N")
`,
    hints: ['Powers use <code>**</code>, so the squared ratio is <code>(R_EARTH / (R_EARTH + h)) ** 2</code>.', 'Inside the loop: <code>WEIGHT.append(MASS * g)</code>.', '<code>return G0 * (R_EARTH / (R_EARTH + h)) ** 2</code>'],
    test: String.raw`
f = fn('gravity')
expect(near(f(0), 9.81), "gravity(0) should be 9.81 m/s^2.")
expect(near(f(79000), 9.571, 0.001), f"gravity(79 km) gave {f(79000):.4f}; expected about 9.571 m/s^2. Is the ratio squared?")
W = lst('WEIGHT')
expect(near(W[0], 995401, 0.001), f"WEIGHT[0] is {W[0]:,.0f} N; expected about 995,401 N.")
expect(near(W[8], 1017045, 0.001), "The last weight (10 km) should be about 1,017,045 N.")
`},

  /* 3 drag */
  { title: 'Drag force', phase: 'Model',
    lesson: `<p>Drag depends on air density, the <b>square</b> of speed, and the vehicle's size and shape:</p>
<div class="eq">D = ½ · ρ · V² · C_D · A</div>
<p>For the Shuttle at a 40° angle of attack, C_D = 0.9 and A = 250 m². (Holding these constant is a simplification: both change as the Shuttle slows and lowers its nose.)</p>
<p>Notice the tug-of-war: as the Shuttle descends, ρ climbs steeply but V falls. Watch where drag peaks.</p>
<p><b>Your task:</b> write <code>drag(rho, v)</code> and fill the list <code>DRAG</code>.</p>`,
    starter: String.raw`def drag(rho, v):
    # TODO: 0.5 * rho * v^2 * CD * AREA
    return 0

DRAG = []
for i in range(len(ALT)):
    # TODO: append drag(RHO[i], V[i]) to DRAG
    pass

for h, d in zip(ALT, DRAG):
    print(f"{h/1000:4.0f} km   drag = {d:,.0f} N")
`,
    hints: ['Speed squared is <code>v ** 2</code>.', '<code>return 0.5 * rho * v ** 2 * CD * AREA</code>', 'In the loop, replace <code>pass</code> with <code>DRAG.append(drag(RHO[i], V[i]))</code>.'],
    test: String.raw`
f = fn('drag')
expect(near(f(0.001, 1000), 112500), f"drag(0.001, 1000) gave {f(0.001, 1000)}; expected 112,500 N.")
D = lst('DRAG')
expect(near(D[0], 187312, 0.001), f"DRAG[0] is {D[0]:,.0f} N; expected about 187,312 N.")
expect(near(D[4], 1060240, 0.001), f"DRAG at 60 km is {D[4]:,.0f} N; expected about 1,060,240 N.")
`},

  /* 4 lift */
  { title: 'Lift and the L/D ratio', phase: 'Model',
    lesson: `<p>The handout gives the <b>normal load force</b> N: the total aerodynamic force, the vector sum of lift and drag. Lift is perpendicular to drag, so N is the hypotenuse of a right triangle:</p>
<div class="eq">N² = L² + D² &nbsp;⇒&nbsp; L = √(N² − D²)</div>
<p>The <b>lift-to-drag ratio</b> L/D measures how well a vehicle glides. A Boeing 747 has L/D ≈ 15. A glider can exceed 40.</p>
<p><b>Your task:</b> fill the lists <code>LIFT</code> and <code>LD</code> (lift divided by drag).</p>
<p class="ap">A note on the data: the normal-load values in your handout were generated from a model, so the L/D values you find are the ones built into it. For comparison, the real Shuttle's L/D was about 1 at hypersonic speeds and about 4.5 on final approach.</p>`,
    starter: String.raw`LIFT = []
LD = []
for i in range(len(ALT)):
    N = NORMAL[i]
    D = DRAG[i]
    # TODO: L = square root of (N squared minus D squared)
    L = 0
    LIFT.append(L)
    # TODO: append L / D to LD

for h, l, r in zip(ALT, LIFT, LD):
    print(f"{h/1000:4.0f} km   lift = {l:,.0f} N   L/D = {r:.2f}")
`,
    hints: ['Square roots use <code>math.sqrt( ... )</code>.', '<code>L = math.sqrt(N ** 2 - D ** 2)</code>', 'Then <code>LD.append(L / D)</code>.'],
    test: String.raw`
L = lst('LIFT'); R = lst('LD')
expect(near(L[0], 206043, 0.002), f"LIFT[0] is {L[0]:,.0f} N; expected about 206,043 N. Is it sqrt(N^2 - D^2)?")
expect(near(R[0], 1.10, 0.01) and near(R[8], 2.00, 0.01), f"L/D should run from about 1.10 at 79 km to 2.00 at 10 km; you have {R[0]:.2f} and {R[8]:.2f}.")
`},

  /* 5 force sums */
  { title: 'Test the claim: is drag dominant?', phase: 'Analyze', written: 'Is drag the dominant force? Answer separately for the direction along the flight path and the direction perpendicular to it, quoting your numbers at 60 km. Then explain what lift is doing for the Shuttle.',
    lesson: `<p>Many textbooks say that during re-entry "drag is the dominant force; lift and gravity are insignificant." That's a good approximation for a <i>ballistic</i> object such as a meteor or a capsule with no lift. Your job is to <b>test the claim for the Shuttle</b> using your own numbers.</p>
<p>With x along the velocity (forward) and y perpendicular to it (toward lift), gravity splits into two components:</p>
<ul><li>along the path (x): W·sin γ, pointing <i>forward</i> because the Shuttle is descending</li>
<li>perpendicular (y): W·cos γ, pointing away from lift</li></ul>
<div class="eq">ΣFx = −D + W·sin γ &nbsp;&nbsp;&nbsp; ΣFy = L − W·cos γ</div>
<p><code>GAMMA</code> is already in radians, so use <code>math.sin(GAMMA)</code> and <code>math.cos(GAMMA)</code>.</p>
<p><b>Your task:</b> fill <code>SUM_X</code> and <code>SUM_Y</code>, plus <code>RATIO</code>: drag divided by gravity's along-path component (D ÷ W·sin γ). Then answer the question below the lesson.</p>`,
    starter: String.raw`SUM_X = []
SUM_Y = []
RATIO = []
for i in range(len(ALT)):
    W = WEIGHT[i]
    # TODO: net force along the path, perpendicular to it, and drag / (W sin gamma)
    SUM_X.append(0)
    SUM_Y.append(0)
    RATIO.append(0)

print(" alt      sum Fx (N)     sum Fy (N)   drag / gravity-along-path")
for i in range(len(ALT)):
    print(f"{ALT[i]/1000:4.0f} km {SUM_X[i]:13,.0f} {SUM_Y[i]:13,.0f}   {RATIO[i]:6.1f}")
`,
    hints: ['Along the path: <code>-DRAG[i] + W * math.sin(GAMMA)</code>.', 'Perpendicular: <code>LIFT[i] - W * math.cos(GAMMA)</code>.', 'Ratio: <code>DRAG[i] / (W * math.sin(GAMMA))</code>. Replace each 0 in the append lines.'],
    test: String.raw`
X = lst('SUM_X'); Y = lst('SUM_Y'); R = lst('RATIO')
expect(near(X[4], -1025296, 0.002), f"SUM_X at 60 km is {X[4]:,.0f} N; expected about -1,025,296 N. Drag is negative (backward); gravity's component is positive (forward).")
expect(near(Y[4], 165582, 0.01), f"SUM_Y at 60 km is {Y[4]:,.0f} N; expected about +165,582 N.")
expect(near(R[4], 30.3, 0.01), f"RATIO at 60 km is {R[4]:.1f}; expected about 30.3.")
`},

  /* 6 g-force */
  { title: 'What the crew feels', phase: 'Analyze', written: 'Explain why the crew feels the normal load and not the net acceleration, using the idea of apparent weight. Give your maximum felt g and where it occurs, and compare it with the g you feel sitting in your chair right now.',
    lesson: `<p>Newton's second law gives the Shuttle's net acceleration: a = ΣF / m in each direction, combined with the Pythagorean theorem.</p>
<p>But that is <b>not</b> what the astronauts feel. Think of an elevator: a scale reads your <b>apparent weight</b>, the normal force pushing on you, not your net acceleration. In free fall your net acceleration is g, yet you feel weightless.</p>
<p>Gravity pulls equally on the crew and the Shuttle, so it can't press them into their seats. What they feel is every force <i>except</i> gravity: here, the aerodynamic normal load. So:</p>
<div class="eq">felt g = N ÷ (m · g₀)</div>
<p>NASA calls this the <b>g-load</b>. That's why your table lists the normal load: it is the force the crew feels.</p>
<p><b>Your task:</b> fill <code>NET_G</code> (net acceleration in g's) and <code>FELT_G</code>. Then find <code>MAX_FELT_G</code> and its altitude, <code>ALT_MAX_G</code> (in metres).</p>`,
    starter: String.raw`NET_G = []
FELT_G = []
for i in range(len(ALT)):
    ax = SUM_X[i] / MASS
    ay = SUM_Y[i] / MASS
    # TODO: net acceleration magnitude, in g's (divide by G0)
    NET_G.append(0)
    # TODO: felt g = NORMAL[i] / (MASS * G0)
    FELT_G.append(0)

# TODO: the largest felt g and the altitude where it happens
MAX_FELT_G = 0
ALT_MAX_G = 0

for i in range(len(ALT)):
    print(f"{ALT[i]/1000:4.0f} km   net {NET_G[i]:.2f} g   felt {FELT_G[i]:.2f} g")
print(f"Peak felt g-load: {MAX_FELT_G:.2f} g at {ALT_MAX_G/1000:.0f} km")
`,
    hints: ['Net: <code>math.sqrt(ax ** 2 + ay ** 2) / G0</code>.', 'Felt: <code>NORMAL[i] / (MASS * G0)</code>.', '<code>MAX_FELT_G = max(FELT_G)</code> and <code>ALT_MAX_G = ALT[FELT_G.index(MAX_FELT_G)]</code> (index finds where the maximum sits in the list).'],
    test: String.raw`
N = lst('NET_G'); F = lst('FELT_G')
expect(near(N[4], 1.02, 0.02), f"NET_G at 60 km is {N[4]:.3f}; expected about 1.02 g.")
expect(near(F[4], 1.545, 0.005), f"FELT_G at 60 km is {F[4]:.3f}; expected about 1.54 g.")
expect(near(var('MAX_FELT_G'), 1.545, 0.005), f"MAX_FELT_G is {MAX_FELT_G}; expected about 1.54 g.")
expect(var('ALT_MAX_G') == 60000, f"ALT_MAX_G is {ALT_MAX_G}; the peak felt g is at 60,000 m.")
`},

  /* 7 integration */
  { title: 'Integrate the flight', phase: 'Verify',
    lesson: `<p>Here is the real "numerical integration" Newton would recognize. Between two data points, pretend the acceleration along the path is <b>constant</b>, equal to the average of its values at the two ends. Then plain constant-acceleration kinematics tells you how long that stretch took and how far the Shuttle went:</p>
<div class="eq">a_avg = (a₁ + a₂)/2 &nbsp;&nbsp; Δt = (v₂ − v₁)/a_avg &nbsp;&nbsp; Δx = ½(v₁ + v₂)·Δt</div>
<p>Add up all the slices to get the total time and distance. (At a 2° path angle, distance along the path and distance over the ground differ by only 0.06%.)</p>
<p><b>The verification:</b> the re-entry profile (open <i>Flight data and re-entry profile</i> below) shows the Shuttle covering about <b>4,900 km</b> from 79 km altitude to the runway. If your integrated range lands close to that, your forces are consistent with the real flight path.</p>
<p><b>Your task:</b> fill <code>A_X</code> (acceleration along the path at each point), then sum <code>TOTAL_TIME</code> (s) and <code>TOTAL_RANGE</code> (m) over the 8 intervals. <code>RANGE_KM</code> (distance flown so far, at each point) is built for you; the test bench uses it to draw the flight path.</p>`,
    starter: String.raw`A_X = []
for i in range(len(ALT)):
    # TODO: acceleration along the path = SUM_X[i] / MASS
    A_X.append(0)

TOTAL_TIME = 0
TOTAL_RANGE = 0
RANGE_KM = [0]
for i in range(len(ALT) - 1):
    a_avg = (A_X[i] + A_X[i + 1]) / 2
    # TODO: dt from the change in speed, dx from the average speed
    dt = 0
    dx = 0
    TOTAL_TIME += dt
    TOTAL_RANGE += dx
    RANGE_KM.append(TOTAL_RANGE / 1000)
    print(f"{ALT[i]/1000:3.0f} -> {ALT[i+1]/1000:3.0f} km   a = {a_avg:6.2f} m/s^2   dt = {dt:5.0f} s   dx = {dx/1000:6.0f} km")

print(f"Total: {TOTAL_TIME/60:.1f} minutes, {TOTAL_RANGE/1000:,.0f} km (figure shows about 4,900 km)")
`,
    hints: ['<code>A_X.append(SUM_X[i] / MASS)</code>. The values are negative: the Shuttle is slowing down.', '<code>dt = (V[i + 1] - V[i]) / a_avg</code>. Both the top and bottom are negative, so dt comes out positive.', '<code>dx = 0.5 * (V[i] + V[i + 1]) * dt</code>'],
    test: String.raw`
A = lst('A_X')
expect(near(A[4], -9.859, 0.005), f"A_X at 60 km is {A[4]:.3f}; expected about -9.86 m/s^2.")
expect(var('TOTAL_TIME') > 0, "TOTAL_TIME should be positive. Check the order of subtraction in dt.")
expect(near(TOTAL_TIME, 1096, 0.01), f"TOTAL_TIME is {TOTAL_TIME:.0f} s; expected about 1,096 s (18.3 minutes).")
expect(near(var('TOTAL_RANGE'), 4.867e6, 0.01), f"TOTAL_RANGE is {TOTAL_RANGE/1000:,.0f} km; expected about 4,867 km.")
expect(len(var('RANGE_KM')) == 9, "RANGE_KM should end with 9 values.")
`},

  /* 8 heating */
  { title: 'Heating rate', phase: 'Model',
    lesson: `<p>Re-entry heating doesn't come mainly from friction. At these speeds a <b>shock wave</b> forms in front of the Shuttle. Air slamming through it is compressed and heated to thousands of degrees, and that hot gas heats the vehicle (mostly by convection below about 15 km/s).</p>
<p>The heating rate at the nose, in watts per square metre, follows the empirical <b>Sutton–Graves</b> relation:</p>
<div class="eq">q̇ = 1.83 × 10⁻⁴ · √(ρ / rₙ) · V³</div>
<p>where rₙ is the nose radius. Use rₙ = 1.0 m for the Shuttle. A blunter nose (bigger rₙ) heats less, which is why re-entry vehicles are blunt, not pointy.</p>
<p><b>Your task:</b> write <code>heating(rho, v)</code> and fill <code>HEAT</code>. Then find <code>Q_MAX</code>, the speed where it happens (<code>V_QMAX</code>, in m/s) and the altitude (<code>ALT_QMAX</code>, in m).</p>`,
    starter: String.raw`R_NOSE = 1.0   # m

def heating(rho, v):
    # TODO: Sutton-Graves heating rate in W/m^2
    return 0

HEAT = []
for i in range(len(ALT)):
    HEAT.append(heating(RHO[i], V[i]))

# TODO: find the peak heating rate and where it happens
Q_MAX = 0
V_QMAX = 0
ALT_QMAX = 0

for h, q in zip(ALT, HEAT):
    print(f"{h/1000:4.0f} km   {q/1000:7.1f} kW/m^2")
print(f"Peak heating {Q_MAX/1000:.0f} kW/m^2 at {V_QMAX} m/s, {ALT_QMAX/1000:.0f} km")
`,
    hints: ['<code>return 1.83e-4 * math.sqrt(rho / R_NOSE) * v ** 3</code>', '<code>Q_MAX = max(HEAT)</code>, then <code>k = HEAT.index(Q_MAX)</code> gives its position.', '<code>V_QMAX = V[k]</code> and <code>ALT_QMAX = ALT[k]</code>'],
    test: String.raw`
f = fn('heating')
expect(near(f(0.0001, 5000), 228750, 0.001), f"heating(0.0001, 5000) gave {f(0.0001, 5000):.0f}; expected 228,750 W/m^2. Is V cubed and the density square-rooted?")
expect(near(var('Q_MAX'), 526102, 0.002), f"Q_MAX is {Q_MAX:.0f}; expected about 526,100 W/m^2.")
expect(var('V_QMAX') == 6100 and var('ALT_QMAX') == 73000, "Peak heating happens at 6,100 m/s and 73,000 m.")
`},

  /* 9 engineering check */
  { title: 'Engineering check: heating and the heat shield', phase: 'Verify', rigor: true,
    written: 'Your formula predicts peak heating near 37 km, but your data peak at 73 km. Explain why, using what lift does for the Shuttle. Then state your equilibrium temperature and what it means for the material on the Shuttle\'s nose.',
    lesson: `<p>Two independent checks on your heating results.</p>
<p><b>1. The textbook formula.</b> For a vehicle with no lift falling at a constant angle, the altitude of peak heating is</p>
<div class="eq">h = (1/β) · ln( ρ₀ / (3 · BC · β · sin γ) )</div>
<p>with BC = m / (C_D·A) the ballistic coefficient, β = 1/7200 m⁻¹ (Earth's atmosphere thins by a factor of e every 7.2 km), ρ₀ = 1.225 kg/m³ and γ = 2°. <code>math.log</code> is the natural log, ln.</p>
<p>Compare the prediction with your data. They <i>shouldn't</i> agree, and figuring out why is the point.</p>
<p><b>2. Thermal equilibrium.</b> The heat shield heats up until it radiates energy away as fast as it absorbs it. Radiated power per square metre follows the Stefan–Boltzmann law, E = σ·ε·T⁴, with σ = 5.67 × 10⁻⁸ W/(m²·K⁴) and ε = 0.8. Set E equal to your peak heating rate and solve for the nose temperature:</p>
<div class="eq">T = ( q̇_max / (σ · ε) )^(1/4)</div>
<p>Then compare with the materials: the Shuttle's black silica tiles were rated to about 1,260 °C (1,533 K). The nose cap and wing leading edges were reinforced carbon-carbon, rated to about 1,650 °C (1,923 K).</p>`,
    starter: String.raw`RHO0 = 1.225
BETA = 1 / 7200          # per metre
SIGMA = 5.67e-8
EPSILON = 0.8

BC = 0                   # TODO: ballistic coefficient MASS / (CD * AREA), kg/m^2
ALT_FORMULA = 0          # TODO: altitude of peak heating from the formula, in metres
print(f"BC = {BC:.1f} kg/m^2. Formula: {ALT_FORMULA/1000:.1f} km.  Your data: {ALT_QMAX/1000:.0f} km")

T_EQ = 0                 # TODO: equilibrium temperature in kelvin (** 0.25 is a fourth root)
print(f"Equilibrium nose temperature: {T_EQ:.0f} K = {T_EQ - 273:.0f} C")
`,
    hints: ['<code>BC = MASS / (CD * AREA)</code> (about 462 kg/m²).', '<code>ALT_FORMULA = (1 / BETA) * math.log(RHO0 / (3 * BC * BETA * math.sin(GAMMA)))</code>', '<code>T_EQ = (Q_MAX / (SIGMA * EPSILON)) ** 0.25</code>'],
    test: String.raw`
expect(near(var('BC'), 462.2, 0.002), f"BC is {BC:.1f}; expected about 462.2 kg/m^2.")
expect(near(var('ALT_FORMULA'), 37479, 0.005), f"ALT_FORMULA is {ALT_FORMULA:.0f} m; expected about 37,480 m. Check BETA and that you used math.log (natural log).")
expect(near(var('T_EQ'), 1846, 0.005), f"T_EQ is {T_EQ:.0f} K; expected about 1,846 K.")
`},
  ],
  brief: [
    { id: 'context', title: 'Mission context', prompt: 'What did your analysis model, and which physical quantities did you calculate (drag, lift, acceleration, g-load, heating rate, equilibrium temperature)?' },
    { id: 'method', title: 'Methodology', prompt: 'How did you apply Newton\'s second law and the interval-by-interval (numerical) integration? List your assumptions: point mass, constant 2° flight-path angle, wings level, constant C_D and area.' },
    { id: 'results', title: 'Results', prompt: 'Your results table is filled in automatically below this box. In your own words, state the peak felt g-load, the altitude of peak heating, and how your integrated range compares with the trajectory figure.' },
    { id: 'interp', title: 'Interpretation and implications', prompt: 'Where is drag dominant and where is it not? What does your L/D ratio say about how the Shuttle glides? What do your heating and temperature results mean for the thermal protection system?' },
    { id: 'concl', title: 'Conclusions', prompt: 'Did your calculations match expectations from the background reading and the trajectory figure? Give one insight about balancing heat, g-load and flight path for a safe re-entry.' },
  ],
  rubric: [
    ['Understanding of re-entry physics', 'Demonstrates grasp of drag, lift, gravity, and heating interactions.', 20],
    ['Mathematical modeling', 'Applies equations correctly; shows consistent units and accurate computations.', 20],
    ['Data and visualization', 'Includes labeled graphs or tables showing variable trends; data are legible and coherent.', 15],
    ['Analysis and reasoning', 'Explains trends logically; relates numerical results to physical meaning; supports claims.', 20],
    ['Engineering insight', 'Connects analysis to real-world design considerations (heat shielding, trajectory control, etc.).', 15],
    ['Communication and presentation', 'One page, concise writing, organized layout, professional tone.', 10],
  ],
};

/* Bench: prints one JSON line with everything the 3D view, charts and judge need. */
window.BENCH_CODE = String.raw`
print(json.dumps(dict(alt=ALT, v=V, drag=DRAG, lift=LIFT, weight=WEIGHT, ld=LD, felt=FELT_G, net=NET_G, heat=HEAT,
  range_km=RANGE_KM, total_range=TOTAL_RANGE, total_time=TOTAL_TIME, max_g=MAX_FELT_G, alt_max_g=ALT_MAX_G,
  q_max=Q_MAX, alt_qmax=ALT_QMAX, v_qmax=V_QMAX, alt_formula=ALT_FORMULA, t_eq=T_EQ, bc=BC)))
`;
