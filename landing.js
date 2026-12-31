/* STARLAB Shuttle landing simulator: scenarios, flight physics, guidance, autopilot, 3D scene and HUD.
   Units are SI inside; the HUD shows Shuttle units (KEAS, feet) or SI.
   Runway frame: origin at the landing threshold, X along the landing direction, Y up, Z to the right. */
(function(){
const root = typeof window !== 'undefined' ? window : globalThis;
const DEG = Math.PI / 180, KT = 0.514444, FT = 0.3048, G0 = 9.81;
const S_REF = 250;                       // wing reference area (m²)
const CD0 = 0.075, KI = 0.15, CLA = 0.06, CL0 = 0.05, SB_CD = 0.06, GEAR_CD = 0.02;
const LD_CLEAN = 1 / (2 * Math.sqrt(CD0 * KI));   // max L/D, gear up, speedbrake closed (≈4.7)
const TAN20 = Math.tan(20 * DEG), TAN15 = Math.tan(1.5 * DEG);
const S_AIM = -2290;                     // outer-glideslope aim point (7,500 ft before threshold)
const S_IGS = 300;                       // inner-glideslope aim point (1,000 ft past threshold)
const H_WP1 = 3660;                      // altitude at HAC exit (12,000 ft)
const S_WP1 = S_AIM - H_WP1 / TAN20;
const TAN_HAC = 0.30;                    // altitude lost per metre of HAC ground track
const R_HAC = 4300, R_HAC_K = 1000 / Math.PI;   // HAC spiral: radius grows 1 km per 180° of turn remaining
const EAS_OGS = 155;                     // ≈ 300 KEAS on the HAC and outer glideslope
const EAS_TD = 195 * KT;                 // target touchdown speed
const TIRE_LIMIT = 225 * KT;             // tyre ground-speed limit
const CL_TD = 0.62;

/* ───────── random numbers ───────── */
function hashStr(s){ let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
function mulberry(a){ return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function randomCode(diff){ const d = { cadet: 'C', pilot: 'P', commander: 'X' }[diff] || 'P'; let s = ''; for (let i = 0; i < 4; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return d + '-' + s; }
function validCode(c){ return /^[CPX]-[2-9A-HJKMNP-Z]{4}$/.test(String(c || '').toUpperCase().trim()); }

/* ───────── runways ───────── */
const SITES = {
  ksc: { name: 'Kennedy Space Center', short: 'KSC', strip: 'Shuttle Landing Facility', len: 4572, wid: 91, elev: 3, hdgs: [150, 330], temp: [14, 33], surf: 'ksc', aloft: [10, 45] },
  edw: { name: 'Edwards Air Force Base', short: 'EDW', strip: 'Runway 04/22 (concrete)', len: 4572, wid: 91, elev: 702, hdgs: [40, 220], temp: [2, 40], surf: 'edw', aloft: [15, 70] },
  wsn: { name: 'White Sands Space Harbor', short: 'WSSH', strip: 'Northrup Strip (gypsum lakebed)', len: 10668, wid: 91, elev: 1200, hdgs: [170, 350], temp: [0, 36], surf: 'wsn', aloft: [15, 70] },
};
const rwyNum = h => String(Math.round(h / 10) || 36).padStart(2, '0');

/* ───────── scenario generator ───────── */
function makeScenario(code, start){
  code = String(code).toUpperCase().trim();
  const diff = { C: 'cadet', P: 'pilot', X: 'commander' }[code[0]] || 'pilot';
  const r = mulberry(hashStr(code)), U = (a, b) => a + (b - a) * r(), pick = a => a[Math.floor(r() * a.length)];
  const lvl = diff === 'cadet' ? 0 : diff === 'pilot' ? 1 : 2;
  const siteKey = lvl === 0 ? pick(['ksc', 'ksc', 'edw']) : pick(['ksc', 'edw', 'wsn']);
  const site = SITES[siteKey];
  // surface wind
  const windKt = Math.round(lvl === 0 ? U(0, 8) : lvl === 1 ? U(3, 18) : U(6, 24));
  const windFrom = Math.round(U(0, 36)) * 10 || 360;
  // choose the landing direction with the most headwind (Commander sometimes gets the other one, within the 10 kt tailwind limit)
  const comp = h => windKt * Math.cos((windFrom - h) * DEG);
  let hdg = comp(site.hdgs[0]) >= comp(site.hdgs[1]) ? site.hdgs[0] : site.hdgs[1];
  if (lvl === 2 && r() < 0.25){ const other = hdg === site.hdgs[0] ? site.hdgs[1] : site.hdgs[0]; if (-comp(other) <= 10) hdg = other; }
  const gustKt = lvl === 0 ? 0 : Math.round(r() < 0.5 ? U(4, lvl === 1 ? 10 : 16) : 0);
  const turb = lvl === 0 ? U(0, 0.15) : lvl === 1 ? U(0.1, 0.5) : U(0.2, 0.9);
  const shear = lvl === 2 && r() < 0.3;
  const aloftKt = Math.round(U(site.aloft[0], site.aloft[1]) * (lvl === 0 ? 0.4 : 1));
  const aloftFrom = Math.round((windFrom + U(-60, 80)) / 10) * 10 % 360 || 360;
  // light and weather
  const tod = lvl === 0 ? 'day' : lvl === 1 ? pick(['day', 'day', 'day', 'dawn', 'dusk']) : pick(['day', 'day', 'dawn', 'dusk', 'night', 'night']);
  const visKm = Math.round(lvl === 0 ? U(30, 60) : lvl === 1 ? U(12, 60) : U(6, 50));
  const cloud = lvl === 0 ? null : r() < (lvl === 1 ? 0.45 : 0.6) ? { base: Math.round(U(lvl === 1 ? 2500 : 1200, 7500) / 100) * 100, cover: pick(['scattered', 'broken', 'overcast']) } : null;
  const tempC = Math.round(U(site.temp[0], site.temp[1]));
  const mass = Math.round(U(lvl === 0 ? 90 : 86, lvl === 0 ? 96 : 102)) * 1000;
  const energy = lvl === 0 ? 'nominal' : pick(lvl === 1 ? ['nominal', 'nominal', 'high', 'low'] : ['nominal', 'high', 'high', 'low', 'low']);
  const dE = energy === 'nominal' ? U(-250, 250) : energy === 'high' ? U(1000, 1700) : U(-1300, -800);
  const hacSide = r() < 0.5 ? -1 : 1;           // −1: left HAC (left turn), +1: right HAC
  const hacTurn = Math.round(lvl === 0 ? U(180, 230) : U(190, 300));
  const apuFail = lvl === 2 && r() < 0.2;
  const offset = lvl === 0 ? 0 : U(-400, 400);
  const sunAz = U(0, 360);
  const rhoField = 1.225 * Math.exp(-site.elev / 8500) * 288.15 / (273.15 + tempC);
  return { code, diff, lvl, siteKey, site, hdg, rwy: rwyNum(hdg), windKt, windFrom, gustKt, turb, shear, aloftKt, aloftFrom, tod, visKm, cloud, tempC, mass, energy, dE, hacSide, hacTurn, apuFail, offset, sunAz, rhoField, start: start === 'final' ? 'final' : 'hac' };
}
function windComponents(sc, kt){
  const d = (sc.windFrom - sc.hdg) * DEG, w = (kt == null ? sc.windKt : kt) * KT;
  return { head: w * Math.cos(d), cross: w * Math.sin(d) };       // cross > 0: wind from the right
}
function describe(sc){
  const wc = windComponents(sc);
  const ktx = x => Math.round(Math.abs(x / KT));
  return {
    runway: `${sc.site.short} runway ${sc.rwy}`,
    site: `${sc.site.name}: ${sc.site.strip}, ${Math.round(sc.site.len / FT).toLocaleString()} ft long`,
    wind: sc.windKt === 0 ? 'Calm' : `From ${String(sc.windFrom).padStart(3, '0')}° at ${sc.windKt} kt${sc.gustKt ? `, gusting ${sc.windKt + sc.gustKt}` : ''}`,
    windSplit: sc.windKt === 0 ? '' : `${wc.head >= 0 ? 'headwind' : 'tailwind'} ${ktx(wc.head)} kt, ${ktx(wc.cross) === 0 ? 'no crosswind' : `crosswind ${ktx(wc.cross)} kt from the ${wc.cross >= 0 ? 'right' : 'left'}`}`,
    aloft: `${sc.aloftKt} kt from ${String(sc.aloftFrom).padStart(3, '0')}° at the HAC`,
    sky: `${{ day: 'Daylight', dawn: 'Dawn', dusk: 'Dusk', night: 'Night' }[sc.tod]}, visibility ${sc.visKm} km${sc.cloud ? `, ${sc.cloud.cover} clouds at ${Math.round(sc.cloud.base / FT / 100) * 100 >= 10000 ? (Math.round(sc.cloud.base / FT / 100) * 100).toLocaleString() : Math.round(sc.cloud.base / FT / 100) * 100} ft` : ', no cloud'}`,
    turb: sc.turb < 0.2 ? 'Smooth air' : sc.turb < 0.5 ? 'Light turbulence' : 'Moderate turbulence',
    field: `${sc.tempC} °C, field elevation ${Math.round(sc.site.elev / FT).toLocaleString()} ft (${sc.site.elev} m), air density ${sc.rhoField.toFixed(3)} kg/m³`,
    vehicle: `Landing mass ${sc.mass.toLocaleString()} kg${sc.apuFail ? '. APU 2 failed: flight controls respond at half rate' : ''}`,
    start: sc.start === 'final' ? 'Practice start: lined up on the outer glideslope, 12 km out' : `${sc.hacSide < 0 ? 'Left' : 'Right'} HAC, ${sc.hacTurn}° of turn to go, energy ${sc.energy}`,
    shear: sc.shear ? 'Low-level wind shear reported on final' : '',
  };
}

/* ───────── predictions (algebra only) ───────── */
function predictions(sc){
  const wc = windComponents(sc);
  const rho2k = sc.rhoField * Math.exp(-2000 / 8500);
  const vOgs = Math.round(EAS_OGS * Math.sqrt(1.225 / rho2k));
  const rhoR = +sc.rhoField.toFixed(3);
  const vTd = Math.sqrt(2 * sc.mass * G0 / (rhoR * S_REF * CL_TD));
  const headR = +wc.head.toFixed(1);
  const wMs = (sc.windKt * KT).toFixed(1);
  const ang = ((sc.windFrom - sc.hdg + 540) % 360) - 180;
  return [
    { id: 'p1', q: `With the speedbrake closed and the gear up, the Orbiter's best lift-to-drag ratio at subsonic speed is about <b>L/D = 4.7</b>. In a steady glide, what flight-path angle below the horizon does that give?`, unit: '°', ans: Math.atan(1 / 4.7) / DEG, tol: 0.4, abs: true,
      hint: 'In a steady glide, lift balances the weight component perpendicular to the path and drag balances the component along it, so tan γ = D / L = 1 / (L/D).' },
    { id: 'p2', q: `The Shuttle's outer glideslope is <b>20°</b>, about seven times steeper than an airliner's. What L/D does a steady 20° glide require? (The speedbrake supplies the difference.)`, unit: '', ans: 1 / TAN20, tol: 0.08, abs: true,
      hint: 'Rearrange tan γ = 1 / (L/D) to get L/D = 1 / tan γ.' },
    { id: 'p3', q: `On the outer glideslope you'll hold about 300 KEAS (knots equivalent airspeed), which ${Math.round(2000 / FT / 100) * 100 >= 0 ? '2,000 m above this runway' : ''} is a true airspeed of <b>${vOgs} m/s</b>. How fast are you descending (m/s)?`, unit: 'm/s', ans: vOgs * Math.sin(20 * DEG), tol: 0.02,
      hint: 'The velocity points 20° below the horizon. The vertical component is v sin 20°.' },
    { id: 'p4', q: `At touchdown lift ≈ weight, with lift coefficient C<sub>L</sub> = ${CL_TD}, wing area S = ${S_REF} m², mass ${sc.mass.toLocaleString()} kg, and air density at this field ρ = <b>${rhoR} kg/m³</b>. Use L = ½ρv²SC<sub>L</sub> to find the touchdown true airspeed (m/s).`, unit: 'm/s', ans: vTd, tol: 0.02,
      hint: 'Set ½ρv²SC_L = mg and solve: v = √(2mg / (ρSC_L)).' },
    { id: 'p5', q: sc.windKt === 0 ? `The wind is calm. What will your ground speed be at touchdown (m/s)?` : `The wind is from ${String(sc.windFrom).padStart(3, '0')}° at ${wMs} m/s and you land on runway ${sc.rwy} (heading ${String(sc.hdg).padStart(3, '0')}°), so the wind is ${Math.abs(ang)}° off the nose. Using your touchdown airspeed, what is your ground speed at touchdown (m/s)?`, unit: 'm/s', ans: vTd - headR, tol: 0.02,
      hint: sc.windKt === 0 ? 'With no wind, ground speed equals airspeed.' : `Only the headwind component slows you over the ground: headwind = w cos θ = ${wMs} × cos ${Math.abs(ang)}° = ${headR} m/s${headR < 0 ? ' (negative: a tailwind)' : ''}. Ground speed = airspeed − headwind.` },
  ];
}
function checkPrediction(p, val){
  const v = parseFloat(String(val).replace(/,/g, ''));
  if (!isFinite(v)) return false;
  return p.abs ? Math.abs(v - p.ans) <= p.tol : Math.abs(v - p.ans) <= Math.abs(p.ans) * p.tol + 0.05;
}

/* ───────── guidance geometry ───────── */
const wrap2pi = a => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rHac = psi => R_HAC + R_HAC_K * psi;
const arcHac = psi => R_HAC * psi + R_HAC_K * psi * psi / 2;
// final-approach altitude profile: 20° line, circular preflare, 1.5° line (all AGL)
const FIL = (() => {
  const t1 = TAN20, t2 = TAN15;
  const sx = (t1 * S_AIM - t2 * S_IGS) / (t1 - t2), hx = (S_AIM - sx) * t1;
  const d = 20 * DEG - 1.5 * DEG, rad = 10800, tl = rad * Math.tan(d / 2);
  const a = { s: sx - tl * Math.cos(20 * DEG), h: hx + tl * Math.sin(20 * DEG) };
  const b = { s: sx + tl * Math.cos(1.5 * DEG), h: hx - tl * Math.sin(1.5 * DEG) };
  // circle centre: above both lines
  const n1 = { s: Math.sin(20 * DEG), h: Math.cos(20 * DEG) };
  const c = { s: a.s + rad * n1.s, h: a.h + rad * n1.h };
  return { a, b, c, rad };
})();
function hFinal(s){
  if (s <= FIL.a.s) return (S_AIM - s) * TAN20;
  if (s >= FIL.b.s) return Math.max(0, (S_IGS - s) * TAN15);
  const ds = s - FIL.c.s; return FIL.c.h - Math.sqrt(Math.max(0, FIL.rad * FIL.rad - ds * ds));
}
function gFinal(s){ return -Math.atan((hFinal(s - 5) - hFinal(s + 5)) / 10); }   // reference flight-path angle (negative = descending)

/* ───────── environment ───────── */
function makeEnv(sc){
  const rnd = mulberry(hashStr(sc.code + '#turb' + Math.random()));
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const toRwy = (from, kt) => { const d = (from - sc.hdg) * DEG, w = kt * KT; return { x: -w * Math.cos(d), z: -w * Math.sin(d) }; };
  const surf = toRwy(sc.windFrom, sc.windKt), aloft = toRwy(sc.aloftFrom, sc.aloftKt);
  const g = { u: 0, v: 0, w: 0, gu: 0, gt: 0 };
  return {
    rho(h){ return sc.rhoField * Math.exp(-Math.max(h, 0) / 8500); },
    step(dt){
      const sig = 0.6 + 2.4 * sc.turb, tau = 3;
      const k = Math.sqrt(2 * dt / tau) * sig;
      g.u += -g.u * dt / tau + k * gauss(); g.v += -g.v * dt / tau + k * gauss(); g.w += -g.w * dt / 1.5 + k * 0.6 * gauss();
      if (sc.gustKt){ g.gt -= dt; if (g.gt <= 0){ g.gt = 3 + rnd() * 7; g.gtarget = rnd() * sc.gustKt * KT; } g.gu += ((g.gtarget || 0) - g.gu) * Math.min(1, dt / 1.2); }
    },
    wind(h){
      const hh = Math.max(h, 0.5);
      const prof = Math.min(1.35, Math.log(hh / 0.05) / Math.log(10 / 0.05));
      const f = clamp((h - 300) / 5700, 0, 1);
      let x = surf.x * prof * (1 - f) + aloft.x * f, z = surf.z * prof * (1 - f) + aloft.z * f;
      // gusts act along the surface wind direction
      const sm = Math.hypot(surf.x, surf.z) || 1;
      x += surf.x / sm * g.gu; z += surf.z / sm * g.gu;
      if (sc.shear && h < 220 && h > 15){ const loss = 6 * clamp((220 - h) / 150, 0, 1); x += loss; }   // headwind bleeds away on short final
      const tf = h < 10 ? h / 10 : 1;
      return { x: x + g.u * tf, y: g.w * tf * clamp(h / 60, 0, 1), z: z + g.v * tf };
    },
    surfaceWind: surf,
  };
}

/* ───────── vector helpers ───────── */
const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z), sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, k) => V(a.x * k, a.y * k, a.z * k), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = a => Math.hypot(a.x, a.y, a.z), norm = a => { const l = len(a) || 1; return V(a.x / l, a.y / l, a.z / l); };
function frame(va, phi, alpha){
  const f0 = norm(va);
  let r0 = cross(f0, V(0, 1, 0)); if (len(r0) < 1e-6) r0 = V(0, 0, 1); r0 = norm(r0);
  const u0 = cross(r0, f0);
  const ub0 = add(mul(u0, Math.cos(phi)), mul(r0, Math.sin(phi)));
  const rb = sub(mul(r0, Math.cos(phi)), mul(u0, Math.sin(phi)));
  const fb = add(mul(f0, Math.cos(alpha)), mul(ub0, Math.sin(alpha)));
  const ub = sub(mul(ub0, Math.cos(alpha)), mul(f0, Math.sin(alpha)));
  return { f0, liftDir: ub0, fb, ub, rb };
}
const CLof = a => CL0 + CLA * a / DEG;

/* ───────── flight simulation ───────── */
function createSim(sc, opt = {}){
  const env = makeEnv(sc), m = sc.mass, sig = sc.hacSide;
  const C = { s: S_WP1, z: sig * rHac(0) };
  const phiWp1 = Math.atan2(-sig * rHac(0), 0);
  const st = { t: 0, pos: V(), vel: V(), alpha: 6 * DEG, phi: 0, sb: 0.5, sbCmd: 0.5, autoSB: opt.autoSB !== false, gear: 0, gearCmd: false, chute: 0, chuteState: 'stowed',
    mode: sc.start === 'final' ? 'OGS' : 'HAC', ground: false, nose: false, theta: 0, psiB: 0, done: false, events: [], td: null, stickP: 0, stickR: 0, gload: 1, psiRem: 0, tailStrike: false, brake: false, brakeHot: false, maxG: 1, alphaHold: true };
  // initial state
  let h0, dir, hGround;
  if (sc.start === 'final'){
    const s0 = -12000, z0 = sc.offset * 0.5;
    h0 = hFinal(s0) + sc.dE * 0.25; st.pos = V(s0, h0, z0); dir = V(1, 0, -z0 / 8000);
  } else {
    const psi = sc.hacTurn * DEG, phi = phiWp1 - sig * psi, R = rHac(psi) + sc.offset;
    st.pos = V(C.s + R * Math.cos(phi), 0, C.z + R * Math.sin(phi));
    h0 = H_WP1 + TAN_HAC * (arcHac(psi) + S_AIM - S_WP1 - (S_AIM - S_WP1)) + sc.dE;
    st.pos.y = h0; dir = V(sig * -Math.sin(phi), 0, sig * Math.cos(phi));
    st.psiRem = psi;
  }
  dir = norm(dir);
  const tas0 = EAS_OGS * Math.sqrt(1.225 / env.rho(h0));
  const g0 = sc.start === 'final' ? -20 * DEG : -Math.atan(TAN_HAC) * 0.8;
  st.vel = add(mul(dir, tas0 * Math.cos(g0)), V(0, tas0 * Math.sin(g0), 0));
  st.phi = sc.start === 'final' ? 0 : sig * Math.atan(tas0 * tas0 / (G0 * rHac(st.psiRem)));
  st.phi = clamp(st.phi, -45 * DEG, 45 * DEG);
  st.eas = EAS_OGS; st.tas = tas0; st.q = 0.5 * env.rho(h0) * tas0 * tas0;
  { const q = 0.5 * env.rho(h0) * tas0 * tas0, CL = m * G0 * Math.cos(g0) / (Math.cos(st.phi) * q * S_REF); st.alpha = clamp((CL - CL0) / CLA * DEG, -4 * DEG, 16 * DEG); }
  const rec = { t: [], s: [], z: [], h: [], href: [], keas: [], kgs: [], g: [], ke: [], pe: [], gam: [], sb: [], mode: [], vy: [], tas: [] };
  let recT = 0;
  const rate = sc.apuFail ? 0.5 : 1;

  function guidance(){
    const p = st.pos, v = st.vel, vg = Math.hypot(v.x, v.z) || 1, chi = Math.atan2(v.z, v.x);
    const hg = gearH();
    let hRef, gRef, chiD, phiFF = 0;
    if (st.mode === 'HAC'){
      const rel = { s: p.x - C.s, z: p.z - C.z }, r = Math.hypot(rel.s, rel.z), ph = Math.atan2(rel.z, rel.s);
      let psi = wrap2pi(sig * (phiWp1 - ph));
      if (st.psiRem < 0.35 && psi > 5.5) psi = 0;
      st.psiRem = psi;
      if (psi < 1 * DEG){ st.mode = 'OGS'; return guidance(); }
      const R = rHac(psi);
      hRef = H_WP1 + TAN_HAC * arcHac(psi); gRef = -Math.atan(TAN_HAC);
      const t = { s: sig * -Math.sin(ph), z: sig * Math.cos(ph) }, u = { s: Math.cos(ph), z: Math.sin(ph) };
      const k = clamp((r - R) / 2500, -0.7, 0.7);
      chiD = Math.atan2(t.z - u.z * k, t.s - u.s * k);
      phiFF = sig * Math.atan(vg * vg / (G0 * R));
    } else {
      hRef = hFinal(p.x) + (p.y - hg); gRef = gFinal(p.x);
      const L = hg < 40 ? Math.max(600, vg * 6) : Math.max(1800, vg * 12);
      chiD = Math.atan2(-p.z, L);
      if (st.mode === 'OGS' && hg < FIL.a.h + 30) st.mode = 'PREFLARE';
      if (st.mode === 'PREFLARE' && hg < FIL.b.h + 2) st.mode = 'IGS';
      if ((st.mode === 'IGS' || st.mode === 'PREFLARE') && hg < 18) st.mode = 'FLARE';
    }
    const T = hg < 120 ? 3 : st.mode === 'HAC' ? 12 : 7;
    let gCmd = gRef - clamp((p.y - hRef) / (vg * T), -0.17, 0.17);
    if (st.mode === 'FLARE') gCmd = -Math.asin(clamp((0.8 + 0.1 * Math.max(hg, 0)) / vg, 0, 0.5));
    return { hRef, gRef, gCmd, chiD, phiFF, chi, vg };
  }
  function gearH(){ const fr = st.fr || frame(sub(st.vel, env.wind(st.pos.y)), st.phi, st.alpha); return st.pos.y + dot(fr.fb, V(-3, 0, 0)) * 0 + (mainGear(fr).y - st.pos.y); }
  function mainGear(fr){ return add(add(st.pos, mul(fr.fb, -3)), mul(fr.ub, -4.2)); }
  function tailPt(fr){ return add(add(st.pos, mul(fr.fb, -17)), mul(fr.ub, -1.5)); }
  function event(type, text){ st.events.push({ t: st.t, type, text }); }

  function stepAir(dt, inp){
    const w = env.wind(st.pos.y), va = sub(st.vel, w), tas = len(va);
    // controls: rate command, attitude hold
    st.alpha = clamp(st.alpha + inp.pitch * 4 * DEG * rate * dt, -5 * DEG, 17 * DEG);
    st.phi = clamp(st.phi + inp.roll * 12 * DEG * rate * dt, -70 * DEG, 70 * DEG);
    const fr = frame(va, st.phi, st.alpha); st.fr = fr;
    const hg = mainGear(fr).y;
    const rho = env.rho(st.pos.y), q = 0.5 * rho * tas * tas;
    const ge = 1 + 0.15 * Math.pow(Math.max(0, 1 - hg / 22), 2);
    const CL = CLof(st.alpha) * ge;
    const geK = 1 - 0.45 * Math.max(0, 1 - hg / 22);   // ground effect also cuts induced drag
    const CD = CD0 + KI * geK * CL * CL + SB_CD * st.sb + GEAR_CD * st.gear;
    const L = q * S_REF * CL, D = q * S_REF * CD;
    const a = add(add(mul(fr.liftDir, L / m), mul(fr.f0, -D / m)), V(0, -G0, 0));
    st.vel = add(st.vel, mul(a, dt)); st.pos = add(st.pos, mul(st.vel, dt));
    st.gload = L / (m * G0); st.maxG = Math.max(st.maxG, st.gload);
    st.tas = tas; st.eas = tas * Math.sqrt(rho / 1.225); st.q = q; st.L = L; st.D = D;
    // tail strike before the mains touch
    if (!st.tailStrike && tailPt(fr).y <= 0 && hg > 0){ st.tailStrike = true; event('bad', 'Tail strike: body flap scraped the runway'); }
    if (hg <= 0) touchdown(fr);
    if (st.pos.y > 25000 || Math.abs(st.pos.x) > 90000 || Math.abs(st.pos.z) > 90000){ finish('lost', 'Left the landing area'); }
  }
  function touchdown(fr){
    const v = st.vel, vg = Math.hypot(v.x, v.z), chi = Math.atan2(v.z, v.x), heading = Math.atan2(fr.fb.z, fr.fb.x);
    const td = { t: st.t, sink: -v.y, eas: st.eas, tas: st.tas, gs: vg, s: st.pos.x, z: st.pos.z, bank: st.phi / DEG, pitch: Math.asin(clamp(fr.fb.y, -1, 1)) / DEG, crab: wrapPi(heading - chi) / DEG, gear: st.gear > 0.99, sb: st.sb };
    st.td = td; st.ground = true; st.mode = 'ROLLOUT';
    const wHalf = sc.site.wid / 2;
    let crash = null;
    if (td.s < -305 && (td.s < -3000 || Math.abs(td.z) > 500)) crash = 'Crashed short of the airfield';
    else if (td.s < -305) crash = 'Landed short of the runway';
    else if (Math.abs(td.z) > wHalf + 3) crash = 'Touched down off the side of the runway';
    else if (!td.gear) crash = 'Gear-up landing: the gear was not down and locked';
    else if (td.sink > 6) crash = `Touched down at ${(td.sink / FT).toFixed(0)} ft/s: structural failure`;
    else if (td.s > sc.site.len - 300) crash = 'Touched down too far down the runway to stop';
    else if (Math.abs(td.bank) > 10) crash = 'Wingtip and elevon struck the runway (too much bank)';
    if (crash){ event('crash', crash); finish('crash', crash); return; }
    event('td', `Touchdown: ${(td.sink / FT).toFixed(1)} ft/s, ${Math.round(td.eas / KT)} KEAS`);
    if (td.s < 0) event('warn', 'Touched down in the paved overrun, before the threshold');
    if (td.gs > TIRE_LIMIT) event('bad', `Ground speed ${Math.round(td.gs / KT)} kt: over the 225 kt tyre limit`);
    if (td.sink > 2.9) event('bad', 'Hard landing: over the 9.6 ft/s gear limit');
    st.psiB = heading; st.trk = chi; st.vgr = vg; st.theta = td.pitch * DEG;
    st.pos.y = 0; st.vel = V(v.x, 0, v.z);
    if (st.autoSB) st.sbCmd = 1;
  }
  function stepGround(dt, inp){
    const w = env.wind(4), rho = env.rho(0);
    // de-crab: the tyres pull the track into line with the nose
    const dTr = wrapPi(st.psiB - st.trk); st.trk += clamp(dTr, -dt * 4 * DEG, dt * 4 * DEG) + dTr * Math.min(1, dt * 1.5) * 0;
    if (Math.abs(dTr) > 0) st.trk += dTr * Math.min(1, dt * 2.5);
    // steering: rudder/differential braking before the nose is down, nosewheel steering after
    const crossRight = -(w.x * -Math.sin(st.psiB) + w.z * Math.cos(st.psiB));
    st.psiB += (inp.roll * (st.nose ? 2.2 : 0.9) * DEG + crossRight * 0.0006) * dt;
    // pitch about the main gear
    const thNose = -0.5 * DEG;
    if (!st.nose){
      const qd = inp.pitch * 3 * DEG - (inp.pitch > 0.05 ? 0 : 0.6 * DEG);
      st.thetaRate = qd * (sc.apuFail ? 0.6 : 1);
      st.theta = Math.min(st.theta + st.thetaRate * dt, 16 * DEG);
      if (st.theta <= thNose){ st.theta = thNose; st.nose = true; const rateDeg = -st.thetaRate / DEG; st.td.noseRate = rateDeg; st.td.noseEas = st.eas;
        if (rateDeg > 5.5){ event('bad', `Nose gear slammed down at ${rateDeg.toFixed(1)}°/s`); st.noseSlap = true; } else event('ok', `Nose gear down at ${Math.round(st.eas / KT)} KEAS`); }
      if (st.theta > 14.5 * DEG && !st.tailStrike){ st.tailStrike = true; event('bad', 'Tail strike during rollout'); }
    }
    const vgr = st.vgr, dirv = V(Math.cos(st.trk), 0, Math.sin(st.trk));
    const vaVec = sub(mul(dirv, vgr), V(w.x, 0, w.z)), va = Math.max(0, dot(vaVec, dirv));
    const alpha = st.theta;
    const q = 0.5 * rho * va * va, CL = Math.max(0, CLof(alpha)) * 1.12;
    const CD = CD0 + KI * CL * CL + SB_CD * st.sb + GEAR_CD;
    const L = q * S_REF * CL, D = q * S_REF * CD, N = Math.max(0, m * G0 - L);
    // drag chute
    if (st.chuteState === 'deploying' || st.chuteState === 'open'){ st.chute = Math.min(1, st.chute + dt / 2.5); if (st.chute >= 1) st.chuteState = 'open'; }
    const Dch = q * 66 * st.chute;
    let Fb = 0;
    if (inp.brake){ Fb = Math.min(0.35 * N, m * 3.0); if (vgr > 72 && !st.brakeHot){ st.brakeHot = true; event('warn', 'Braking above 140 kt: brakes overheating'); } }
    const Fr = 0.012 * N;
    const dec = (D + Dch + Fb + Fr) / m;
    st.vgr = Math.max(0, vgr - dec * dt);
    st.vel = mul(dirv, st.vgr); st.pos = add(st.pos, mul(st.vel, dt)); st.pos.y = 0;
    st.eas = va * Math.sqrt(rho / 1.225); st.tas = va; st.gload = 1; st.L = L; st.D = D; st.decel = dec;
    st.phi *= Math.max(0, 1 - dt * 3); st.alpha = alpha;
    // build a frame for drawing
    const fb = V(Math.cos(st.psiB) * Math.cos(st.theta), Math.sin(st.theta), Math.sin(st.psiB) * Math.cos(st.theta));
    const rb = norm(cross(fb, V(0, 1, 0))), ub = cross(rb, fb);
    st.fr = { fb, ub, rb, f0: fb, liftDir: ub };
    st.pos.y = 3 * Math.sin(st.theta) + 4.2 * Math.cos(st.theta) - 4.2;   // CG height change while pivoting on the mains
    const wHalf = sc.site.wid / 2;
    if (Math.abs(st.pos.z) > wHalf + 2){ event('crash', 'Departed the side of the runway'); return finish('departed', 'Departed the side of the runway'); }
    if (st.pos.x > sc.site.len){ event('crash', 'Ran off the end of the runway'); return finish('overrun', 'Ran off the end of the runway'); }
    if (st.vgr < 0.3){ event('ok', 'Wheels stop'); finish('stop', 'Wheels stop'); }
  }
  function finish(kind, text){ if (st.done) return; st.done = true; st.end = { kind, text, t: st.t, s: st.pos.x, z: st.pos.z }; }

  function step(dt, inp){
    if (st.done) return;
    env.step(dt); st.t += dt;
    // speedbrake
    if (st.autoSB){
      if (st.ground) st.sbCmd = 1;
      else if (gearH() > 915) st.sbCmd = clamp(st.sbCmd + (st.eas - EAS_OGS) * 0.02 * dt, 0, 1);
      else { const hw = -env.surfaceWind.x; st.sbCmd = clamp(0.1 - 0.015 * hw, 0, 0.6); }
    } else st.sbCmd = clamp(st.sbCmd + (inp.sb || 0) * 0.35 * dt, 0, 1);
    st.sb += clamp(st.sbCmd - st.sb, -0.12 * dt, 0.12 * dt);
    // gear: about 6 s to extend; cannot be raised
    if (st.gearCmd) st.gear = Math.min(1, st.gear + dt / 6);
    if (st.gearCmd && !st.gearEv && st.gear >= 1){ st.gearEv = true; event('ok', 'Gear down and locked'); }
    if (st.ground) stepGround(dt, inp); else stepAir(dt, inp);
    if (!st.ground && !st.done){ st.guid = guidance(); }
    recT -= dt;
    if (recT <= 0 && !st.done){
      recT = 0.25;
      const hg = st.ground ? 0 : Math.max(0, st.pos.y);
      rec.t.push(st.t); rec.s.push(st.pos.x); rec.z.push(st.pos.z); rec.h.push(hg); rec.href.push(st.mode === 'HAC' || st.ground ? null : hFinal(st.pos.x));
      rec.keas.push(st.eas / KT); rec.kgs.push(Math.hypot(st.vel.x, st.vel.z) / KT); rec.g.push(st.gload);
      const v2 = dot(st.vel, st.vel); rec.ke.push(v2 / 2 / 1000); rec.pe.push(G0 * hg / 1000);
      rec.gam.push(Math.asin(clamp(st.vel.y / (Math.sqrt(v2) || 1), -1, 1)) / DEG); rec.sb.push(st.sb * 100); rec.mode.push(st.mode); rec.vy.push(st.vel.y); rec.tas.push(st.tas || 0);
    }
  }
  st.guid = guidance();
  return {
    st, rec, env, sc, step,
    gear(){ if (!st.gearCmd && !st.ground){ st.gearCmd = true; event('info', 'Gear down command'); } },
    chute(){
      if (!st.ground){ event('warn', 'Drag chute is armed only after main-gear touchdown'); return; }
      if (st.chuteState === 'stowed'){ if (st.eas > 230 * KT){ st.chuteState = 'failed'; event('bad', 'Chute deployed above 230 KEAS and shredded'); } else { st.chuteState = 'deploying'; event('ok', `Drag chute deployed at ${Math.round(st.eas / KT)} KEAS`); } }
      else if (st.chuteState === 'open' || st.chuteState === 'deploying'){ st.chuteState = 'jettisoned'; st.chute = 0; event(st.eas > 60 * KT ? 'warn' : 'ok', st.eas > 60 * KT ? 'Chute jettisoned early (above 60 KEAS)' : 'Chute jettisoned'); }
    },
    setAutoSB(on){ st.autoSB = !!on; },
    gearH,
  };
}

/* ───────── autopilot (demo and testing) ───────── */
function autopilot(sim){
  const st = sim.st, g = st.guid || {}, inp = { pitch: 0, roll: 0, sb: 0, brake: false };
  if (st.ground){
    inp.pitch = st.nose ? 0 : (st.t - st.td.t > 2 ? -0.5 : 0);
    const want = Math.atan2(-st.pos.z, 400);
    inp.roll = clamp((wrapPi(want - st.psiB)) / (3 * DEG), -1, 1);
    if (st.chuteState === 'stowed' && st.t - st.td.t > 1.5) sim.chute();
    if ((st.chuteState === 'open') && st.eas < 55 * KT) sim.chute();
    inp.brake = st.vgr < 70;
    return inp;
  }
  const hg = sim.gearH();
  if (hg < 110) sim.gear();
  // roll toward the commanded bank
  const dchi = wrapPi(g.chiD - g.chi);
  const phiCmd = clamp(g.phiFF + dchi * 2.4 * (st.mode === 'HAC' ? 1 : 1.6), -(st.mode === 'HAC' ? 55 : 35) * DEG, (st.mode === 'HAC' ? 55 : 35) * DEG) * (hg < 15 ? 0.3 : 1);
  inp.roll = clamp((phiCmd - st.phi) / (8 * DEG), -1, 1);
  // pitch: angle of attack needed for the commanded path
  const v = st.vel, sp = len(v), gam = Math.asin(clamp(v.y / sp, -1, 1));
  const gErr = g.gCmd - gam;
  const nReq = clamp(Math.cos(gam) / Math.max(0.35, Math.cos(st.phi)) + sp * 0.9 * gErr / G0 * (hg < 30 ? 1.6 : 1), 0.6, 1.8);
  const q = st.q || 1, rho = sim.env.rho(st.pos.y), ge = 1 + 0.15 * Math.pow(Math.max(0, 1 - hg / 22), 2);
  const CLreq = nReq * sim.sc.mass * G0 / (q * S_REF) / ge;
  const aReq = clamp((CLreq - CL0) / CLA * DEG, -4 * DEG, 15 * DEG);
  inp.pitch = clamp((aReq - st.alpha) / (2.5 * DEG), -1, 1);
  void rho;
  return inp;
}

/* ───────── scoring ───────── */
function score(sim){
  const st = sim.st, td = st.td, end = st.end || {}, sc = sim.sc, items = [];
  if (!td || end.kind === 'crash' || end.kind === 'lost'){
    return { total: 0, rating: 'Loss of vehicle', ok: false, items: [['Outcome', end.text || 'No touchdown', 0, 100]], td };
  }
  const sinkFt = td.sink / FT, keas = td.eas / KT, distFt = td.s / FT;
  const it = (name, val, pts, max) => items.push([name, val, pts, max]);
  it('Sink rate at touchdown', `${sinkFt.toFixed(1)} ft/s (${td.sink.toFixed(2)} m/s)`, sinkFt <= 3 ? 30 : sinkFt <= 6 ? 24 : sinkFt <= 9.6 ? 14 : sinkFt <= 13 ? 5 : 0, 30);
  const dv = Math.abs(keas - 195);
  it('Touchdown airspeed (target 195 KEAS)', `${Math.round(keas)} KEAS (${td.eas.toFixed(0)} m/s EAS, ${td.tas.toFixed(0)} m/s true)`, dv <= 5 ? 20 : dv <= 10 ? 15 : dv <= 20 ? 8 : 0, 20);
  it('Touchdown point (target 2,500 ft past threshold)', `${Math.round(distFt).toLocaleString()} ft (${Math.round(td.s)} m)`, distFt >= 1500 && distFt <= 3500 ? 20 : distFt >= 0 && distFt <= 5000 ? 10 : 0, 20);
  const zf = Math.abs(td.z);
  it('Distance from centreline', `${zf.toFixed(1)} m ${td.z > 0 ? 'right' : 'left'}`, zf <= 5 ? 15 : zf <= 15 ? 10 : zf <= 30 ? 4 : 0, 15);
  it('Bank at touchdown', `${Math.abs(td.bank).toFixed(1)}°`, Math.abs(td.bank) <= 2 ? 5 : Math.abs(td.bank) <= 5 ? 3 : 0, 5);
  const stopped = end.kind === 'stop';
  it('Rollout', stopped ? `Stopped ${Math.round((sc.site.len - st.pos.x) / FT).toLocaleString()} ft from the end, ${Math.abs(st.pos.z).toFixed(0)} m off centre` : end.text, stopped ? (Math.abs(st.pos.z) < 15 ? 10 : 5) : 0, 10);
  let total = items.reduce((a, x) => a + x[2], 0);
  const pen = [];
  if (td.gs > TIRE_LIMIT) pen.push(['Over the 225 kt tyre limit', -10]);
  if (st.tailStrike) pen.push(['Tail strike', -15]);
  if (st.noseSlap) pen.push(['Nose gear slammed down', -10]);
  if (st.chuteState === 'failed') pen.push(['Drag chute shredded', -3]);
  if (st.brakeHot) pen.push(['Brakes overheated', -3]);
  if (td.s < 0) pen.push(['Touched down in the overrun', -10]);
  pen.forEach(p => total += p[1]);
  if (!stopped) total = Math.min(total, 30);
  total = clamp(Math.round(total), 0, 100);
  const hard = td.sink > 2.9;
  const rating = !stopped ? 'Unsafe: vehicle left the runway' : hard ? 'Hard landing: gear inspection required' : total >= 90 ? 'Outstanding: a textbook landing' : total >= 75 ? 'Good landing' : total >= 55 ? 'Acceptable: safe, with debrief items' : 'Unsafe landing';
  return { total, rating, ok: stopped && !hard && total >= 55, items, pen, td };
}

/* ═════════════════════ 3D scene and HUD ═════════════════════ */
function mount(stage, sc, opt = {}){
  const T = root.THREE;
  const W0 = () => stage.clientWidth, H0 = () => stage.clientHeight;
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(1.5, root.devicePixelRatio || 1));
  renderer.setSize(W0(), H0()); renderer.domElement.className = 'gl';
  stage.appendChild(renderer.domElement);
  const hud = document.createElement('canvas'); hud.className = 'hud'; stage.appendChild(hud);
  const hc = hud.getContext('2d');
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(48, W0() / H0(), 2, 160000);
  const P = sky(sc.tod);
  scene.background = new T.Color(P.horizon);
  const visM = sc.visKm * 1000;
  scene.fog = new T.Fog(P.fog, visM * 0.15, visM);
  // light
  const sunDir = new T.Vector3().setFromSphericalCoords(1, (90 - P.sunEl) * DEG, (sc.sunAz - sc.hdg) * DEG);
  const hemi = new T.HemisphereLight(P.skyLight, P.groundLight, P.hemi); scene.add(hemi);
  const sun = new T.DirectionalLight(P.sunColor, P.sun); sun.position.copy(sunDir).multiplyScalar(1000); scene.add(sun);
  // sky dome
  const skyGeo = new T.SphereGeometry(120000, 32, 16), sc0 = new T.Color(P.zenith), sc1 = new T.Color(P.horizon), cols = [];
  const pos = skyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++){ const y = pos.getY(i) / 120000, k = Math.pow(Math.max(0, y), 0.45); const c = sc1.clone().lerp(sc0, k); if (y < 0) c.copy(new T.Color(P.fog)); cols.push(c.r, c.g, c.b); }
  skyGeo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
  const skyMesh = new T.Mesh(skyGeo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
  scene.add(skyMesh);
  if (sc.tod === 'night'){
    const sp = [], rr = mulberry(hashStr(sc.code + 'stars'));
    for (let i = 0; i < 1500; i++){ const th = rr() * 2 * Math.PI, ph = Math.acos(rr() * 0.95); sp.push(110000 * Math.sin(ph) * Math.cos(th), 110000 * Math.cos(ph), 110000 * Math.sin(ph) * Math.sin(th)); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    skyMesh.add(new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false, fog: false })));
  }
  if (P.sunEl > -2){
    const sunS = new T.Sprite(new T.SpriteMaterial({ map: glowTex(T, P.sunGlow), fog: false, depthWrite: false, transparent: true }));
    sunS.position.copy(sunDir).multiplyScalar(100000); sunS.scale.set(9000, 9000, 1); skyMesh.add(sunS);
  }
  // ground
  buildGround(T, scene, sc, P);
  // clouds
  let cloudMesh = null;
  if (sc.cloud){
    const ct = cloudTex(T, sc);
    const cm = new T.MeshLambertMaterial({ map: ct, transparent: true, opacity: sc.tod === 'night' ? 0.55 : 0.95, depthWrite: false, side: T.DoubleSide, color: P.cloud });
    cloudMesh = new T.Mesh(new T.PlaneGeometry(160000, 160000), cm); cloudMesh.rotation.x = -Math.PI / 2; cloudMesh.position.set(-20000, sc.cloud.base, 0);
    ct.repeat.set(10, 10); scene.add(cloudMesh);
  }
  // lights on and near the runway
  const lights = runwayLights(T, scene, sc, P);
  // orbiter model (for the chase view)
  const orb = orbiter(T); scene.add(orb.group);

  let sim = createSim(sc, opt), view = opt.view || 0, raf = 0, paused = false, last = 0, acc = 0, demo = !!opt.demo, flash = null, lastEv = 0;
  const keys = {}, stick = { p: 0, r: 0 };
  const onKey = (e, down) => {
    const tag = (e.target && e.target.tagName) || '';
    if (sim.st.done && e.key !== 'v') return;
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const used = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'w', 'a', 's', 'd', 'q', 'e', 'g', 'c', 'v', 'p', 'x', 'Shift'];
    if (!used.includes(k)) return;
    e.preventDefault();
    if (down && !keys[k]){
      if (k === 'v'){ view = (view + 1) % 3; opt.onView && opt.onView(view); }
      if (k === 'p') togglePause();
      if (!demo && !paused){
        if (k === 'g') sim.gear();
        if (k === 'c') sim.chute();
        if (k === 'x'){ sim.setAutoSB(!sim.st.autoSB); }
        if ((k === 'q' || k === 'e') && sim.st.autoSB) sim.setAutoSB(false);
      }
    }
    keys[k] = down;
  };
  const kd = e => onKey(e, true), ku = e => onKey(e, false);
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
  const blur = () => { for (const k in keys) keys[k] = false; if (!sim.st.done && !paused) togglePause(true); };
  window.addEventListener('blur', blur);
  const vis = () => { if (document.hidden) blur(); };
  document.addEventListener('visibilitychange', vis);
  function togglePause(force){ paused = force === true ? true : !paused; opt.onPause && opt.onPause(paused); if (!paused){ last = performance.now(); } }

  function input(dt){
    if (demo) return autopilot(sim);
    const fine = keys.Shift ? 0.4 : 1, inv = opt.invert ? -1 : 1;
    let tp = 0, tr = 0;
    if (keys.ArrowDown || keys.s) tp += 1; if (keys.ArrowUp || keys.w) tp -= 1;
    if (keys.ArrowRight || keys.d) tr += 1; if (keys.ArrowLeft || keys.a) tr -= 1;
    tp *= inv * fine; tr *= fine;
    const mv = (cur, tgt) => { const r = tgt === 0 ? 6 : 4; return cur + clamp(tgt - cur, -r * dt, r * dt); };
    stick.p = mv(stick.p, tp); stick.r = mv(stick.r, tr);
    return { pitch: stick.p, roll: stick.r, sb: (keys.e ? 1 : 0) - (keys.q ? 1 : 0), brake: !!keys[' '] };
  }

  const tmpM = new T.Matrix4(), cam = camera;
  function frameLoop(now){
    raf = requestAnimationFrame(frameLoop);
    if (!last) last = now;
    let dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!paused && !sim.st.done){
      acc += dt * (root.__LAND_TS || 1);
      while (acc >= 0.01){ const inp = input(0.01); sim.step(0.01, inp); acc -= 0.01; if (sim.st.done) break; }
      const ev = sim.st.events;
      while (lastEv < ev.length){ const e = ev[lastEv++]; opt.onEvent && opt.onEvent(e); if (/td|crash|bad|ok/.test(e.type)) flash = { text: e.text, type: e.type, t: performance.now() }; }
      if (sim.st.done){ setTimeout(() => opt.onDone && opt.onDone(sim), 1600); }
    }
    draw(now);
  }
  function draw(now){
    const st = sim.st, fr = st.fr || frame(st.vel, st.phi, st.alpha);
    const p = st.pos;
    // orbiter pose
    tmpM.makeBasis(new T.Vector3(fr.fb.x, fr.fb.y, fr.fb.z), new T.Vector3(fr.ub.x, fr.ub.y, fr.ub.z), new T.Vector3(fr.rb.x, fr.rb.y, fr.rb.z));
    orb.group.quaternion.setFromRotationMatrix(tmpM); orb.group.position.set(p.x, p.y, p.z);
    orb.setGear(st.gear); orb.setChute(st.chute, st.chuteState); orb.setSB(st.sb);
    if (view === 2){
      orb.group.visible = true;
      const back = norm(V(st.vel.x, Math.min(0, st.vel.y) * 0.3, st.vel.z));
      const cp = add(sub(p, mul(back, 75)), V(0, 16, 0)); cam.position.set(cp.x, Math.max(cp.y, 3), cp.z);
      cam.up.set(0, 1, 0); cam.lookAt(p.x, p.y + 2, p.z);
    } else {
      orb.group.visible = false;
      const e = add(add(p, mul(fr.fb, 14)), mul(fr.ub, 3.2));
      cam.position.set(e.x, Math.max(e.y, 1.2), e.z);
      tmpM.makeBasis(new T.Vector3(fr.rb.x, fr.rb.y, fr.rb.z), new T.Vector3(fr.ub.x, fr.ub.y, fr.ub.z), new T.Vector3(-fr.fb.x, -fr.fb.y, -fr.fb.z));
      cam.quaternion.setFromRotationMatrix(tmpM);
    }
    skyMesh.position.copy(cam.position);
    // fog thickens inside the cloud deck
    if (cloudMesh){
      const d = Math.abs(cam.position.y - sc.cloud.base);
      const inC = d < 120 ? 1 - d / 120 : 0;
      const thick = sc.cloud.cover === 'overcast' ? 1 : sc.cloud.cover === 'broken' ? 0.7 : 0.4;
      scene.fog.near = visM * 0.15 * (1 - inC * thick * 0.99); scene.fog.far = visM * (1 - inC * thick * 0.97) + 60;
    }
    lights.update(cam.position, now);
    renderer.render(scene, cam);
    drawHUD(now);
  }

  // ───── HUD ─────
  const HUDC = '#6dff9a';
  function proj(d){ const v = new T.Vector3(cam.position.x + d.x * 1000, cam.position.y + d.y * 1000, cam.position.z + d.z * 1000).project(cam); if (v.z > 1) return null; return { x: (v.x + 1) / 2 * hud.clientWidth, y: (1 - v.y) / 2 * hud.clientHeight }; }
  function projP(q){ const v = new T.Vector3(q.x, q.y, q.z).project(cam); if (v.z > 1 || v.z < -1) return null; return { x: (v.x + 1) / 2 * hud.clientWidth, y: (1 - v.y) / 2 * hud.clientHeight }; }
  function drawHUD(now){
    const dpr = Math.min(2, root.devicePixelRatio || 1), Wd = hud.clientWidth, Hd = hud.clientHeight;
    if (hud.width !== Math.round(Wd * dpr) || hud.height !== Math.round(Hd * dpr)){ hud.width = Math.round(Wd * dpr); hud.height = Math.round(Hd * dpr); }
    const c = hc; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, Wd, Hd);
    const st = sim.st, si = opt.units === 'si', fr = st.fr;
    if (view === 0) cockpitFrame(c, Wd, Hd);
    if (view === 2 || !fr){ chaseHUD(c, Wd, Hd, st, si); banner(c, Wd, Hd, now); return; }
    c.save(); c.strokeStyle = HUDC; c.fillStyle = HUDC; c.lineWidth = 1.6; c.font = '600 14px "JetBrains Mono", ui-monospace, monospace'; c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 3;
    // pitch ladder
    const hf = norm(V(fr.fb.x, 0, fr.fb.z)), hr = norm(cross(hf, V(0, 1, 0)));
    const dirAt = (el, off) => { const b = norm(add(hf, mul(hr, off))); return V(b.x * Math.cos(el * DEG), Math.sin(el * DEG), b.z * Math.cos(el * DEG)); };
    for (let el = -30; el <= 30; el += 5){
      const a = proj(dirAt(el, -0.07)), b = proj(dirAt(el, 0.07)); if (!a || !b) continue;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (mx < -50 || mx > Wd + 50 || my < -50 || my > Hd + 50) continue;
      const gap = el === 0 ? 0.0 : 0.32;
      const lx = (t) => a.x + (b.x - a.x) * t, ly = (t) => a.y + (b.y - a.y) * t;
      c.setLineDash(el < 0 ? [6, 5] : []);
      if (el === 0){ const A = proj(dirAt(0, -0.5)), B = proj(dirAt(0, 0.5)); if (A && B){ c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.stroke(); } }
      else { c.beginPath(); c.moveTo(lx(0), ly(0)); c.lineTo(lx(0.5 - gap / 2), ly(0.5 - gap / 2)); c.moveTo(lx(0.5 + gap / 2), ly(0.5 + gap / 2)); c.lineTo(lx(1), ly(1)); c.stroke();
        c.setLineDash([]); c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText(String(Math.abs(el)), lx(0) - 6, ly(0)); }
      c.setLineDash([]);
    }
    // runway outline (conformal)
    const L = sc.site.len, w = sc.site.wid / 2;
    const corners = [V(0, 0, -w), V(L, 0, -w), V(L, 0, w), V(0, 0, w)].map(projP);
    if (corners.every(Boolean)){ c.beginPath(); corners.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.stroke(); }
    // flight-path marker (inertial velocity)
    const sp = len(st.vel) || 1;
    const fpm = proj(mul(st.vel, 1 / sp));
    if (fpm){ c.beginPath(); c.arc(fpm.x, fpm.y, 8, 0, 7); c.moveTo(fpm.x - 22, fpm.y); c.lineTo(fpm.x - 8, fpm.y); c.moveTo(fpm.x + 8, fpm.y); c.lineTo(fpm.x + 22, fpm.y); c.moveTo(fpm.x, fpm.y - 8); c.lineTo(fpm.x, fpm.y - 16); c.stroke(); }
    // guidance diamond
    const g = st.guid;
    if (g && opt.guidance !== false && !st.ground){
      const d = V(Math.cos(g.gCmd) * Math.cos(g.chiD), Math.sin(g.gCmd), Math.cos(g.gCmd) * Math.sin(g.chiD));
      const q = proj(d);
      if (q){ const qx = clamp(q.x, 20, Wd - 20), qy = clamp(q.y, 20, Hd - 20); c.beginPath(); c.moveTo(qx, qy - 9); c.lineTo(qx + 9, qy); c.lineTo(qx, qy + 9); c.lineTo(qx - 9, qy); c.closePath(); c.stroke(); }
    }
    // boresight
    const bs = proj(fr.fb); if (bs){ c.beginPath(); c.moveTo(bs.x - 10, bs.y); c.lineTo(bs.x - 4, bs.y); c.moveTo(bs.x + 4, bs.y); c.lineTo(bs.x + 10, bs.y); c.stroke(); }
    // data boxes
    const hg = st.ground ? 0 : Math.max(0, sim.gearH());
    const spd = si ? `${Math.round(st.eas || 0)}` : `${Math.round((st.eas || 0) / KT)}`;
    const alt = si ? `${Math.round(hg)}` : `${Math.round(hg / FT)}`;
    const vs = st.vel.y;
    const cx = Wd / 2, top = Math.max(70, Hd * 0.12);
    const box = (x, y, txt, lab, al) => { c.textAlign = al; c.textBaseline = 'middle'; c.font = '700 20px "JetBrains Mono", ui-monospace, monospace'; const tw = c.measureText(txt).width + 16; const bx = al === 'left' ? x : x - tw; c.strokeRect(bx, y - 15, tw, 30); c.fillText(txt, al === 'left' ? x + 8 : x - 8, y + 1); c.font = '600 12px "JetBrains Mono", ui-monospace, monospace'; c.fillText(lab, al === 'left' ? x + 2 : x - 2, y + 28); };
    box(Math.max(16, cx - Math.min(300, Wd * 0.36)), Hd * 0.5, spd, si ? 'EAS m/s' : 'KEAS', 'left');
    box(Math.min(Wd - 16, cx + Math.min(300, Wd * 0.36)), Hd * 0.5, alt, (si ? 'm' : 'ft') + (hg < 1500 ? ' R' : ''), 'right');
    c.font = '600 14px "JetBrains Mono", ui-monospace, monospace'; c.textAlign = 'right';
    c.fillText(`${vs >= 0 ? '+' : '−'}${si ? Math.abs(vs).toFixed(0) + ' m/s' : Math.round(Math.abs(vs) / FT * 60).toLocaleString() + ' fpm'}`, Math.min(Wd - 16, cx + Math.min(300, Wd * 0.36)), Hd * 0.5 + 50);
    c.textAlign = 'left';
    c.fillText(`${st.gload.toFixed(1)} G`, Math.max(16, cx - Math.min(300, Wd * 0.36)), Hd * 0.5 + 50);
    // heading
    const hdg = ((sc.hdg + Math.atan2(fr.fb.z, fr.fb.x) / DEG) % 360 + 360) % 360;
    c.textAlign = 'center'; c.font = '700 16px "JetBrains Mono", ui-monospace, monospace'; c.fillText(String(Math.round(hdg)).padStart(3, '0'), cx, top - 30);
    c.beginPath(); c.moveTo(cx, top - 18); c.lineTo(cx, top - 12); c.stroke();
    for (let k = -30; k <= 30; k += 5){ const hh = Math.round(hdg / 5) * 5 + k, x = cx + (hh - hdg) * 6; if (x < cx - 180 || x > cx + 180) continue; c.beginPath(); c.moveTo(x, top - 6); c.lineTo(x, hh % 10 === 0 ? top + 4 : top); c.stroke(); if (hh % 30 === 0){ c.font = '600 11px "JetBrains Mono", ui-monospace, monospace'; c.fillText(String(((hh % 360) + 360) % 360 / 10 | 0).padStart(2, '0'), x, top + 14); } }
    // status line
    c.font = '600 14px "JetBrains Mono", ui-monospace, monospace'; c.textAlign = 'left';
    const mode = st.mode === 'HAC' ? `HAC ${Math.round(st.psiRem / DEG)}°` : st.mode;
    const range = -st.pos.x;
    const lines = [mode, `SB ${Math.round(st.sb * 100)} ${st.autoSB ? 'AUTO' : 'MAN'}`, st.gear >= 1 ? 'GEAR DN' : st.gear > 0 ? 'GEAR TRAN' : '', st.chuteState !== 'stowed' ? `CHUTE ${st.chuteState.toUpperCase()}` : '', !st.ground ? `RNG ${si ? (range / 1000).toFixed(1) + ' km' : (range / 1852).toFixed(1) + ' NM'}` : `${si ? Math.round(st.vgr) + ' m/s GS' : Math.round(st.vgr / KT) + ' KGS'}`];
    let ly0 = Hd - Math.max(110, Hd * 0.2);
    lines.filter(Boolean).forEach((t, i) => c.fillText(t, Math.max(16, cx - Math.min(300, Wd * 0.36)), ly0 + i * 18));
    // warnings
    c.textAlign = 'center'; c.font = '800 18px "JetBrains Mono", ui-monospace, monospace';
    const blink = Math.floor(now / 400) % 2 === 0;
    if (!st.ground && hg < 150 && st.gear < 1 && blink){ c.fillStyle = '#ff5252'; c.fillText(st.gearCmd ? 'GEAR TRANSIT' : 'GEAR', cx, Hd * 0.72); c.fillStyle = HUDC; }
    if ((st.eas || 0) > 333 * KT && blink){ c.fillStyle = '#ff5252'; c.fillText('OVERSPEED', cx, Hd * 0.76); c.fillStyle = HUDC; }
    if (opt.showWind){ const wv = sim.env.wind(st.pos.y); c.font = '600 13px "JetBrains Mono", ui-monospace, monospace'; c.textAlign = 'right'; const hw = -wv.x, cw = -wv.z; c.fillText(`WIND ${hw >= 0 ? 'HEAD' : 'TAIL'} ${Math.round(Math.abs(hw) / KT)} · X ${Math.round(Math.abs(cw) / KT)}${cw >= 0 ? 'R' : 'L'}`, Math.min(Wd - 16, cx + Math.min(300, Wd * 0.36)), ly0); }
    c.restore();
    banner(c, Wd, Hd, now);
  }
  function chaseHUD(c, Wd, Hd, st, si){
    const hg = st.ground ? 0 : Math.max(0, sim.gearH());
    c.save(); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(12, 12, 210, 96); c.fillStyle = HUDC; c.font = '600 14px "JetBrains Mono", ui-monospace, monospace';
    c.fillText(`${si ? Math.round(st.eas) + ' m/s EAS' : Math.round(st.eas / KT) + ' KEAS'}`, 22, 34); c.fillText(`${si ? Math.round(hg) + ' m' : Math.round(hg / FT).toLocaleString() + ' ft'}`, 22, 54);
    c.fillText(st.mode + `  SB ${Math.round(st.sb * 100)}`, 22, 74); c.fillText(st.gear >= 1 ? 'GEAR DN' : st.gear > 0 ? 'GEAR TRAN' : 'GEAR UP', 22, 94); c.restore();
  }
  function cockpitFrame(c, Wd, Hd){
    c.save(); c.fillStyle = '#060606';
    const t = Hd * 0.07, b = Hd * 0.86;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Wd, 0); c.lineTo(Wd, t + Hd * 0.04); c.quadraticCurveTo(Wd / 2, t - Hd * 0.03, 0, t + Hd * 0.04); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(0, Hd); c.lineTo(0, b + Hd * 0.02); c.quadraticCurveTo(Wd / 2, b - Hd * 0.03, Wd, b + Hd * 0.02); c.lineTo(Wd, Hd); c.closePath(); c.fill();
    c.lineWidth = Math.max(8, Wd * 0.012); c.strokeStyle = '#060606';
    const posts = [[0.5, 0.5], [0.17, 0.12], [0.83, 0.88]];
    posts.forEach(([x1, x2]) => { c.beginPath(); c.moveTo(Wd * x1, t); c.lineTo(Wd * x2, b); c.stroke(); });
    c.fillStyle = '#121212'; c.fillRect(0, b + Hd * 0.06, Wd, Hd);
    c.restore();
  }
  function banner(c, Wd, Hd, now){
    if (paused && !sim.st.done){ c.save(); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, Hd / 2 - 40, Wd, 80); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 26px Inter, system-ui, sans-serif'; c.fillText('Paused', Wd / 2, Hd / 2 - 4); c.font = '500 14px Inter, system-ui, sans-serif'; c.fillText('Press P to continue', Wd / 2, Hd / 2 + 22); c.restore(); }
    if (flash && now - flash.t < 3500){
      const a = Math.min(1, (3500 - (now - flash.t)) / 600);
      c.save(); c.globalAlpha = a; c.textAlign = 'center'; c.font = '700 20px Inter, system-ui, sans-serif';
      const tw = c.measureText(flash.text).width + 32;
      c.fillStyle = flash.type === 'crash' || flash.type === 'bad' ? 'rgba(120,10,20,.85)' : 'rgba(0,0,0,.7)';
      c.fillRect(Wd / 2 - tw / 2, Hd * 0.2 - 24, tw, 44); c.fillStyle = '#fff'; c.fillText(flash.text, Wd / 2, Hd * 0.2 + 5); c.restore();
    }
    if (demo){ c.save(); c.fillStyle = 'rgba(215,25,32,.9)'; c.font = '700 12px Inter, system-ui, sans-serif'; const t = 'AUTOPILOT DEMO'; const tw = c.measureText(t).width + 18; c.fillRect(Wd - tw - 12, 12, tw, 24); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(t, Wd - 12 - tw / 2, 28); c.restore(); }
  }

  const ro = new ResizeObserver(() => { const w = W0(), h = H0(); if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); });
  ro.observe(stage);
  raf = requestAnimationFrame(frameLoop);
  return {
    get sim(){ return sim; },
    pause: () => togglePause(true), resume: () => { if (paused) togglePause(); }, togglePause,
    setView(v){ view = v; },
    dispose(){ cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', vis);
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material){ (Array.isArray(o.material) ? o.material : [o.material]).forEach(mm => { if (mm.map) mm.map.dispose(); mm.dispose(); }); } });
      renderer.dispose(); try { renderer.forceContextLoss(); } catch(e) {} renderer.domElement.remove(); hud.remove(); },
  };
}

/* ───────── scene pieces ───────── */
function sky(tod){
  return ({
    day:   { zenith: 0x2f6fc4, horizon: 0xbfd8ee, fog: 0xc9dbea, skyLight: 0xdde9ff, groundLight: 0x6b6450, hemi: 0.75, sunColor: 0xfff4e0, sun: 1.1, sunEl: 52, sunGlow: [255, 250, 230], cloud: 0xffffff, lightsOn: false, night: 0 },
    dawn:  { zenith: 0x31508f, horizon: 0xf2b38a, fog: 0xd9b7a2, skyLight: 0xffd9c0, groundLight: 0x4d4038, hemi: 0.6, sunColor: 0xffb27a, sun: 0.8, sunEl: 6, sunGlow: [255, 190, 120], cloud: 0xffd6bd, lightsOn: true, night: 0.3 },
    dusk:  { zenith: 0x241f4f, horizon: 0xe8875a, fog: 0xb98a7a, skyLight: 0xffc4a0, groundLight: 0x3e3230, hemi: 0.5, sunColor: 0xff9a5a, sun: 0.65, sunEl: 3, sunGlow: [255, 160, 90], cloud: 0xf3b49a, lightsOn: true, night: 0.45 },
    night: { zenith: 0x02040b, horizon: 0x0b1424, fog: 0x0a111d, skyLight: 0x3a4a6a, groundLight: 0x0a0a0a, hemi: 0.22, sunColor: 0x9fb4d9, sun: 0.12, sunEl: -20, sunGlow: [200, 210, 255], cloud: 0x4a5568, lightsOn: true, night: 1 },
  })[tod];
}
function glowTex(T, rgb){
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.12, `rgba(${rgb},.95)`); g.addColorStop(0.3, `rgba(${rgb},.25)`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(0, 0, 128, 128); return new T.CanvasTexture(cv);
}
function cloudTex(T, sc){
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d'), r = mulberry(hashStr(sc.code + 'cloud'));
  const n = sc.cloud.cover === 'overcast' ? 900 : sc.cloud.cover === 'broken' ? 420 : 160;
  for (let i = 0; i < n; i++){ const x = r() * 512, y = r() * 512, rad = 12 + r() * 46, a = 0.08 + r() * 0.12;
    for (const [dx, dy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]){ const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad); g.addColorStop(0, `rgba(255,255,255,${a * 2.2})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(x + dx, y + dy, rad, 0, 7); c.fill(); } }
  if (sc.cloud.cover === 'overcast'){ c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(0, 0, 512, 512); }
  const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; return t;
}
function siteFeatures(sc){
  // features in metres east/north of the runway midpoint
  const s = sc.siteKey;
  if (s === 'ksc') return { base: '#5f7046', blot: ['#4f6139', '#6d7b4d', '#7d7f52', '#56683e', '#8a8a60'], water: [[6500, 0, 2600, 30000, '#24506b'], [16000, 0, 9000, 60000, '#1d4560'], [-9000, -2000, 2200, 30000, '#2a5770'], [3000, 9000, 1800, 4000, '#2a5770']], lake: [], blds: [[2600, -5600, 158, 218, 160, 'vab'], [-300, -2900, 60, 80, 40, ''], [500, -3200, 30, 60, 22, '']], mtn: null };
  if (s === 'edw') return { base: '#b79c76', blot: ['#a98d68', '#c4a982', '#9d8463', '#c9b08a', '#a8977b'], water: [], lake: [[5500, 5200, 6000, 9000, '#e2d6bf'], [-9000, 9000, 3000, 5000, '#ddd0b6']], blds: [[-1400, -900, 120, 90, 28, ''], [-1600, -1200, 80, 70, 22, ''], [-1200, -1500, 140, 60, 18, '']], mtn: { r: 50000, h: [700, 2200], col: 0x8d7f73 } };
  return { base: '#d7cfbf', blot: ['#e6e1d6', '#cfc4ae', '#ece9e1', '#c2b59a', '#ddd5c4'], water: [], lake: [[0, 0, 5000, 14000, '#ece7dc'], [9000, -6000, 4000, 8000, '#f1eee8']], blds: [[-600, 500, 40, 30, 10, '']], mtn: { r: 32000, h: [900, 2400], col: 0x8c8274 } };
}
function toRwyFrame(sc, e, n){
  // midpoint-relative ENU → runway frame (origin at threshold)
  const H = sc.hdg * DEG, dir = { e: Math.sin(H), n: Math.cos(H) }, right = { e: Math.cos(H), n: -Math.sin(H) };
  const s = e * dir.e + n * dir.n + sc.site.len / 2, z = e * right.e + n * right.n;
  return { s, z };
}
function buildGround(T, scene, sc, P){
  const F = siteFeatures(sc), r = mulberry(hashStr(sc.code + 'ground'));
  const size = 140000, cx = -30000;
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048; const c = cv.getContext('2d');
  const toPx = (s, z) => ({ x: (s - (cx - size / 2)) / size * 2048, y: (z + size / 2) / size * 2048 });
  c.fillStyle = F.base; c.fillRect(0, 0, 2048, 2048);
  for (let i = 0; i < 2600; i++){ c.globalAlpha = 0.25 + r() * 0.35; c.fillStyle = F.blot[Math.floor(r() * F.blot.length)]; const x = r() * 2048, y = r() * 2048, rx = 4 + r() * 40, ry = 4 + r() * 40; c.beginPath(); c.ellipse(x, y, rx, ry, r() * 3, 0, 7); c.fill(); }
  c.globalAlpha = 1;
  const rot = Math.atan2(Math.cos(sc.hdg * DEG), Math.sin(sc.hdg * DEG));   // direction of east in the runway frame
  const drawEll = ([e, n, ax, ay, col]) => { const p = toRwyFrame(sc, e, n), q = toPx(p.s, p.z); c.save(); c.translate(q.x, q.y); c.rotate(rot); c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, ax / size * 2048, ay / size * 2048, 0, 0, 7); c.fill(); c.restore(); };
  F.lake.forEach(drawEll); F.water.forEach(drawEll);
  const tex = new T.CanvasTexture(cv); tex.anisotropy = 4;
  const tint = { ksc: 0xe6e6e6, edw: 0xb4aea4, wsn: 0x9c9890 }[sc.siteKey];
  const mat = new T.MeshLambertMaterial({ map: tex, color: P.night > 0.9 ? 0x1c1f26 : tint });
  const g = new T.Mesh(new T.PlaneGeometry(size, size), mat); g.rotation.x = -Math.PI / 2; g.position.set(cx, -0.5, 0); scene.add(g);
  // apron and grass around the runway
  const L = sc.site.len, w = sc.site.wid;
  const near = new T.Mesh(new T.PlaneGeometry(L + 1400, 600), new T.MeshLambertMaterial({ color: P.night > 0.9 ? 0x15171c : sc.siteKey === 'ksc' ? 0x50663a : sc.siteKey === 'edw' ? 0x8f7b5e : 0x9a958b, polygonOffset: true, polygonOffsetFactor: -1 }));
  near.rotation.x = -Math.PI / 2; near.position.set(L / 2, -0.2, 0); scene.add(near);
  // runway with markings
  const rv = document.createElement('canvas'); rv.width = 256; rv.height = 4096; const rc = rv.getContext('2d');
  const pxL = 4096 / L, pxW = 256 / w;
  rc.fillStyle = sc.siteKey === 'wsn' ? '#b9b1a1' : sc.siteKey === 'ksc' ? '#3d3f42' : '#9c9a94'; rc.fillRect(0, 0, 256, 4096);
  for (let i = 0; i < 4000; i++){ rc.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + r() * 0.05})`; rc.fillRect(r() * 256, r() * 4096, 2 + r() * 6, 2 + r() * 14); }
  const yOf = sm => 4096 - sm * pxL;   // texture v runs from the far end (top) to the threshold (bottom)
  rc.fillStyle = sc.siteKey === 'ksc' ? '#f2f2f2' : '#ffffff';
  const stripe = (s0, s1, z0, z1) => rc.fillRect((z0 + w / 2) * pxW, yOf(s1), (z1 - z0) * pxW, (s1 - s0) * pxL);
  for (const end of [0, 1]){
    const S = s => end ? L - s : s;
    for (let k = 0; k < 8; k++){ const z0 = -w / 2 + 3 + k * 5.2 + (k >= 4 ? 10 : 0); stripe(Math.min(S(6), S(51)), Math.max(S(6), S(51)), z0, z0 + 3.6); }
    for (const d of [150, 300, 450, 600, 750, 900]) for (const side of [-1, 1]){ const z0 = side * 10, n = d === 300 ? 1 : 3; for (let j = 0; j < n; j++){ const zz = side > 0 ? z0 + j * 3 : z0 - j * 3 - 1.8; stripe(Math.min(S(d), S(d + 22)), Math.max(S(d), S(d + 22)), zz, zz + 1.8); } }
    for (const side of [-1, 1]){ const zz = side > 0 ? 9 : -9 - 9; stripe(Math.min(S(300), S(345)), Math.max(S(300), S(345)), zz, zz + 9); }
  }
  for (let s = 120; s < L - 120; s += 60) stripe(s, s + 36, -0.45, 0.45);
  rc.fillRect(0, 0, 3, 4096); rc.fillRect(253, 0, 3, 4096);
  // runway numbers at the landing end
  rc.save(); rc.translate(128, yOf(80)); rc.scale(1, pxL / pxW * 0.9); rc.fillStyle = '#fff'; rc.font = '700 46px Arial, sans-serif'; rc.textAlign = 'center'; rc.textBaseline = 'middle'; rc.fillText(sc.rwy, 0, 0); rc.restore();
  const rt = new T.CanvasTexture(rv); rt.anisotropy = 8;
  const rmat = new T.MeshLambertMaterial({ map: rt, color: P.night > 0.9 ? 0x6a6a6a : sc.siteKey === 'ksc' ? 0xffffff : 0xa8a49c, polygonOffset: true, polygonOffsetFactor: -2 });
  const rwy = new T.Mesh(new T.PlaneGeometry(L, w), rmat); rwy.rotation.x = -Math.PI / 2; rwy.position.set(L / 2, 0, 0); scene.add(rwy);
  // overruns
  const ov = new T.Mesh(new T.PlaneGeometry(305, w), new T.MeshLambertMaterial({ color: 0x4a4a48, polygonOffset: true, polygonOffsetFactor: -2 }));
  ov.rotation.x = -Math.PI / 2; ov.position.set(-152, 0, 0); scene.add(ov); const ov2 = ov.clone(); ov2.position.set(L + 152, 0, 0); scene.add(ov2);
  // buildings
  F.blds.forEach(([e, n, bw, bd, bh, kind]) => {
    const p = toRwyFrame(sc, e, n);
    const m = new T.Mesh(new T.BoxGeometry(bw, bh, bd), new T.MeshLambertMaterial({ color: kind === 'vab' ? 0xd8d8d2 : 0xb8b4ac }));
    m.position.set(p.s, bh / 2, p.z); m.rotation.y = sc.hdg * DEG; scene.add(m);
    if (kind === 'vab'){ const fl = new T.Mesh(new T.PlaneGeometry(60, 40), new T.MeshBasicMaterial({ color: 0x1e3c8a })); fl.position.set(0, 30, bd / 2 + 0.5); m.add(fl); const st = new T.Mesh(new T.PlaneGeometry(14, 120), new T.MeshBasicMaterial({ color: 0x2a2a2a })); st.position.set(-50, -10, bd / 2 + 0.6); m.add(st); }
  });
  // distant mountains
  if (F.mtn){
    const N = 140, pts = [], idx = [], rr = mulberry(hashStr(sc.code + 'mtn'));
    let hprev = F.mtn.h[0];
    for (let i = 0; i <= N; i++){ const a = i / N * Math.PI * 2, rad = F.mtn.r * (1 + rr() * 0.3), h = hprev = clamp(hprev + (rr() - 0.5) * 600, F.mtn.h[0], F.mtn.h[1]) * (0.5 + 0.5 * Math.abs(Math.sin(a * 1.5 + 0.7)));
      pts.push(cx * 0 + Math.cos(a) * rad - 15000, -50, Math.sin(a) * rad, Math.cos(a) * rad - 15000, h, Math.sin(a) * rad); }
    for (let i = 0; i < N; i++){ const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); mg.setIndex(idx); mg.computeVertexNormals();
    scene.add(new T.Mesh(mg, new T.MeshLambertMaterial({ color: F.mtn.col, side: T.DoubleSide })));
  }
}
function runwayLights(T, scene, sc, P){
  const L = sc.site.len, w = sc.site.wid / 2, groups = [];
  const pts = (arr, color, size) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(arr, 3)); const m = new T.PointsMaterial({ color, size, sizeAttenuation: false, fog: false, transparent: true }); const o = new T.Points(g, m); scene.add(o); groups.push(o); return o; };
  const on = P.lightsOn;
  if (on){
    const edge = []; for (let s = 0; s <= L; s += 60){ edge.push(s, 0.6, -w - 1, s, 0.6, w + 1); }
    pts(edge, 0xfff3d6, 2.2 + P.night);
    const thr = []; for (let z = -w; z <= w; z += 4) thr.push(-1, 0.6, z); pts(thr, 0x3dff6e, 3);
    const endL = []; for (let z = -w; z <= w; z += 4) endL.push(L + 1, 0.6, z); pts(endL, 0xff3030, 3);
    const app = []; for (let s = -60; s >= -900; s -= 30) for (const z of [-6, -3, 0, 3, 6]) app.push(s, 0.8, z); pts(app, 0xfff8e6, 2.2 + P.night);
    const cl = []; for (let s = 30; s < L; s += 30) cl.push(s, 0.3, 0); pts(cl, 0xffffff, 1.6);
  }
  // PAPI for the 20° outer glideslope: 4 lights, each switching white/red at its own angle
  const papiPos = [0, 1, 2, 3].map(k => new T.Vector3(S_AIM, 1, -w - 70 - k * 12));
  const papiAng = [21.0, 20.33, 19.67, 19.0];
  const papiGeo = new T.BufferGeometry(); papiGeo.setAttribute('position', new T.Float32BufferAttribute(papiPos.flatMap(v => [v.x, v.y, v.z]), 3));
  papiGeo.setAttribute('color', new T.Float32BufferAttribute(new Array(12).fill(1), 3));
  const papi = new T.Points(papiGeo, new T.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, fog: false })); scene.add(papi);
  // ball-bar for the 1.5° inner glideslope: red bar on the ground at the aim point, white "balls" 300 m in front at the 1.5° height
  const bar = []; for (let k = -3; k <= 3; k++) bar.push(S_IGS, 0.4, -w - 40 + k * 7); pts(bar, 0xff2a2a, 5);
  const ballH = 300 * TAN15, ball = []; for (let k = -1; k <= 1; k++) ball.push(S_IGS - 300, ballH, -w - 40 + k * 7); pts(ball, 0xffffff, 5);
  // strobes on approach at night
  const strobe = on ? pts([...Array(10)].flatMap((_, i) => [-1000 - i * 60, 1, 0]), 0xffffff, 6) : null;
  return {
    update(cp, now){
      const col = papiGeo.attributes.color;
      papiPos.forEach((p, k) => { const dx = Math.hypot(cp.x - p.x, cp.z - p.z) || 1, ang = Math.atan2(cp.y - p.y, dx) / DEG; const white = ang > papiAng[k]; col.setXYZ(k, 1, white ? 1 : 0.12, white ? 1 : 0.12); });
      col.needsUpdate = true;
      if (strobe){ const ph = (now / 50) % 20; strobe.material.opacity = 1; const pos = strobe.geometry.attributes.position; for (let i = 0; i < 10; i++) pos.setY(i, Math.floor(ph) === 9 - i ? 1 : -1000); pos.needsUpdate = true; }
    },
  };
}
function orbiter(T){
  const g = new T.Group();
  const white = new T.MeshLambertMaterial({ color: 0xf2f2ee }), black = new T.MeshLambertMaterial({ color: 0x1b1b1d }), grey = new T.MeshLambertMaterial({ color: 0x55585d });
  const fus = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 24, 18, 1), white); fus.rotation.z = Math.PI / 2; fus.position.x = -2; g.add(fus);
  const belly = new T.Mesh(new T.BoxGeometry(24, 1.2, 5.0), black); belly.position.set(-2, -2.2, 0); g.add(belly);
  const nose = new T.Mesh(new T.SphereGeometry(2.6, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), white); nose.scale.set(1, 2.6, 1); nose.rotation.z = -Math.PI / 2; nose.position.x = 10; g.add(nose);
  const cab = new T.Mesh(new T.SphereGeometry(2.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), white); cab.scale.set(2.2, 0.9, 1); cab.position.set(7, 1.6, 0); g.add(cab);
  const win = new T.Mesh(new T.BoxGeometry(1.2, 0.6, 3.2), black); win.position.set(9.2, 2.4, 0); win.rotation.z = -0.5; g.add(win);
  const wingShape = new T.Shape(); [[4, 0], [-6, 3.2], [-13.5, 11.9], [-16.2, 11.9], [-16.8, 0]].forEach(([x, z], i) => i ? wingShape.lineTo(x, z) : wingShape.moveTo(x, z));
  for (const side of [1, -1]){
    const geo = new T.ExtrudeGeometry(wingShape, { depth: 0.45, bevelEnabled: false });
    const top = new T.Mesh(geo, white), bot = new T.Mesh(geo, black);
    top.rotation.x = side > 0 ? Math.PI / 2 : -Math.PI / 2; bot.rotation.x = top.rotation.x;
    top.position.y = -1.1 + (side > 0 ? 0.45 : 0); bot.position.y = -1.55 + (side > 0 ? 0.45 : 0);
    if (side < 0){ top.position.y = -1.1; bot.position.y = -1.55; }
    g.add(top); g.add(bot);
  }
  const tailShape = new T.Shape(); [[-9, 0], [-16, 0], [-17.8, 8.2], [-15.6, 8.2]].forEach(([x, y], i) => i ? tailShape.lineTo(x, y) : tailShape.moveTo(x, y));
  const tail = new T.Mesh(new T.ExtrudeGeometry(tailShape, { depth: 0.6, bevelEnabled: false }), white); tail.position.set(0, 2.2, -0.3); g.add(tail);
  const rudder = new T.Mesh(new T.BoxGeometry(2.4, 7, 0.7), white); rudder.position.set(-17.3, 6.2, 0); g.add(rudder);
  const sbL = new T.Mesh(new T.BoxGeometry(2.2, 7, 0.12), white); sbL.position.set(-17.3, 6.2, 0); g.add(sbL);
  for (const side of [1, -1]){ const pod = new T.Mesh(new T.CylinderGeometry(1.1, 1.2, 8, 12), white); pod.rotation.z = Math.PI / 2; pod.position.set(-12.5, 2.0, side * 2.3); g.add(pod); }
  for (const [y, z] of [[1.5, 0], [-0.6, 1.4], [-0.6, -1.4]]){ const b = new T.Mesh(new T.CylinderGeometry(0.6, 1.2, 2.6, 12, 1, true), grey); b.rotation.z = Math.PI / 2; b.position.set(-15.4, y, z); g.add(b); }
  const flap = new T.Mesh(new T.BoxGeometry(2.2, 0.4, 5.2), black); flap.position.set(-15.2, -2.6, 0); g.add(flap);
  // gear
  const gear = new T.Group(); g.add(gear);
  const strut = (x, z) => { const s = new T.Mesh(new T.BoxGeometry(0.4, 2.8, 0.4), grey); s.position.set(x, -3.3, z); gear.add(s); const wh = new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 0.9, 12), black); wh.rotation.x = Math.PI / 2; wh.position.set(x, -4.4, z); gear.add(wh); };
  strut(-3, 3.4); strut(-3, -3.4); strut(9, 0);
  // drag chute
  const chute = new T.Group(); g.add(chute);
  const canopy = new T.Mesh(new T.SphereGeometry(6, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshLambertMaterial({ color: 0xf2f2f2, side: T.DoubleSide })); canopy.rotation.z = Math.PI / 2; canopy.position.x = -52; chute.add(canopy);
  const band = new T.Mesh(new T.CylinderGeometry(6.05, 6.05, 1.3, 18, 1, true), new T.MeshLambertMaterial({ color: 0xe8642c, side: T.DoubleSide })); band.rotation.z = Math.PI / 2; band.position.x = -52.6; chute.add(band);
  const lineG = new T.BufferGeometry(); const lp = []; for (let i = 0; i < 12; i++){ const a = i / 12 * Math.PI * 2; lp.push(-17, 4, 0, -52, 4 + Math.cos(a) * 6 - 4, Math.sin(a) * 6); }
  lineG.setAttribute('position', new T.Float32BufferAttribute(lp, 3)); chute.add(new T.LineSegments(lineG, new T.LineBasicMaterial({ color: 0x777777 })));
  chute.visible = false;
  return {
    group: g,
    setGear(k){ gear.visible = k > 0.02; gear.scale.y = Math.max(0.05, k); gear.position.y = (1 - k) * 2.5; },
    setChute(k, state){ chute.visible = k > 0.02 && state !== 'jettisoned' && state !== 'failed'; chute.scale.set(1, 0.3 + 0.7 * k, 0.3 + 0.7 * k); },
    setSB(k){ sbL.rotation.y = k * 0.6; rudder.rotation.y = -k * 0.6; },
  };
}

root.LANDING = { makeScenario, randomCode, validCode, describe, predictions, checkPrediction, createSim, autopilot, score, mount, windComponents, hFinal, constants: { KT, FT, G0, EAS_TD, TIRE_LIMIT, LD_CLEAN, S_AIM, S_IGS, CL_TD, S_REF } };
if (typeof module !== 'undefined') module.exports = root.LANDING;
})();
