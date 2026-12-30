/* STARLAB Shuttle Re-Entry: app shell, Python runner, FBD builder, test bench, engineering brief. */
{
const M = window.MISSION, F = window.FLIGHT;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PYODIDE = new URL('py/', document.baseURI).href;
const RED = '#d71920';

/* ───────── state ───────── */
const KEY = 'starlab-reentry-v1';
const blank = () => ({ name:'', period:'', code:{}, passed:[], fails:{}, hints:{}, hintNotes:{}, written:{}, fbd:{}, bench:{}, brief:{ a:{}, scores:{}, done:false }, ach:{}, unsaved:0, lastSaved:0, updated:0 });
let S = blank();
try { const raw = localStorage.getItem(KEY); if (raw) S = Object.assign(blank(), JSON.parse(raw)); } catch(e) {}
let dbDoc = null, dbTimer = 0, dbBusy = false, dbAgain = false;
function save(){
  S.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e) {}
  if (dbDoc){ clearTimeout(dbTimer); dbTimer = setTimeout(pushDb, 1500); }
}
async function pushDb(){
  if (dbBusy){ dbAgain = true; return; }
  dbBusy = true;
  try { await dbDoc.set({ json: JSON.stringify(S), updated: S.updated }); } catch(e) {}
  dbBusy = false; if (dbAgain){ dbAgain = false; pushDb(); }
}
(async () => {
  try {
    if (!window.claude?.use) return;
    const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!d || !u) return;
    const id = await u.id(); if (!id) return;
    const doc = d.collection('data/users/' + id).doc('reentry');
    const snap = await doc.get();
    if (snap.exists && !(snap.metadata && snap.metadata.fromCache)){
      const r = snap.data();
      if (r && r.updated > (S.updated || 0)){ try { S = Object.assign(blank(), JSON.parse(r.json)); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e) {} fillWho(); route(); } catch(e) {} }
    }
    dbDoc = doc;
    if (S.updated && (!snap.exists || (snap.data()?.updated || 0) < S.updated)) pushDb();
  } catch(e) {}
})();
const passed = i => !!S.passed[i];
const allSteps = () => M.steps.every((_, i) => passed(i));
const benchPassed = () => !!S.bench.passed;
const codeOf = i => (S.code[i] != null) ? S.code[i] : M.steps[i].starter;

/* ───────── badges ───────── */
const BADGES = [
  { id:'fbd', name:'Free Body', desc:'Built a correct free-body diagram', g:'M0-12v24M-12 0h24' },
  { id:'brick', name:'Flying Brick', desc:'Found the Shuttle\'s lift-to-drag ratio', g:'M-11-6h22v12h-22z' },
  { id:'claim', name:'Myth Tester', desc:'Tested the "drag dominates" claim', g:'M-6-8a6 6 0 1 1 6 8v3M0 9v1' },
  { id:'apparent', name:'Apparent Weight', desc:'Found what the crew really feels', g:'M-10 10h20M0 10v-16M-6-2l6-6 6 6' },
  { id:'integrator', name:'Integrator', desc:'Integrated the flight to within 1% of the real range', g:'M-11 8C-6 8-6-8 0-8s6 16 11 16' },
  { id:'heat', name:'Heat Shield', desc:'Found the nose temperature at peak heating', g:'M0-12c6 6 6 10 0 14-6-4-6-8 0-14zM-8 9h16' },
  { id:'flight', name:'Flight Test', desc:'Verified the model on the test bench', g:'M0-13l4 9h9l-7 6 3 10-9-6-9 6 3-10-7-6h9z' },
  { id:'patch', name:'Mission Patch', desc:'Submitted the engineering brief', g:'M0-12a12 12 0 1 0 .1 0' },
];
const STEP_BADGE = { 0:'fbd', 3:'brick', 4:'claim', 5:'apparent', 6:'integrator', 8:'heat' };
const badgeSVG = (b, on) => `<svg viewBox="-20 -20 40 40" aria-hidden="true"><path d="M0-19l16.5 9.5v19L0 19-16.5 9.5v-19z" fill="${on ? RED : '#888'}"/><path d="${b.g}" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function award(id){
  if (S.ach[id]) return; S.ach[id] = Date.now(); save();
  const b = BADGES.find(x => x.id === id); toast(badgeSVG(b, true), 'Badge earned: ' + b.name, b.desc);
}
function toast(svg, title, text){
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = svg + `<div><b></b><span></span></div>`; t.querySelector('b').textContent = title; t.querySelector('span').textContent = text;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 5200);
}
function patchSVG(on, cls = 'patch'){
  const c = on ? RED : '#6b6b6b', f = on ? '#0a0a0a' : '#2b2b2b';
  return `<svg class="${cls}" viewBox="-60 -60 120 120" role="img" aria-label="Shuttle Re-Entry mission patch${on ? '' : ' (not yet earned)'}">
<defs><path id="rp1" d="M-42 0a42 42 0 1 1 84 0a42 42 0 1 1-84 0"/><path id="rp2" d="M-44 6a44 44 0 0 0 88 0"/></defs>
<circle r="58" fill="${c}"/><circle r="53" fill="none" stroke="#fff" stroke-width="1" opacity=".6"/><circle r="34" fill="${f}"/>
<text font-family="Space Grotesk, sans-serif" font-weight="700" font-size="10.5" fill="#fff" letter-spacing="1.2"><textPath href="#rp1" startOffset="25%" text-anchor="middle">SHUTTLE RE-ENTRY</textPath></text>
<text font-family="Space Grotesk, sans-serif" font-weight="700" font-size="9" fill="#fff" opacity=".9" letter-spacing="1.5"><textPath href="#rp2" startOffset="50%" text-anchor="middle">STARLAB · STS</textPath></text>
<g opacity="${on ? 1 : .55}"><path d="M-30 20a40 40 0 0 1 60 0" fill="none" stroke="#6fa8ff" stroke-width="2" opacity=".7"/>
<path d="M-24-18C-8-14 6-4 16 14" fill="none" stroke="${RED}" stroke-width="3" stroke-dasharray="3 3"/>
<g transform="translate(4 0) rotate(28)"><path d="M14 0L-8-3-12-10-14-10-12 0-14 10-12 10-8 3z" fill="#fff"/><path d="M-12 0l-4-5v10z" fill="#ccc"/></g></g></svg>`;
}

/* ───────── Python ───────── */
let py = null, pyErr = null, sink = null;
const pyReady = (async () => {
  const pill = $('#pyPill'), txt = $('#pyText');
  try {
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = PYODIDE + 'pyodide.js'; s.onload = res; s.onerror = () => rej(new Error('script')); document.head.appendChild(s); });
    txt.textContent = 'Starting Python…';
    py = await loadPyodide({ indexURL: PYODIDE, stdLibURL: PYODIDE + 'python_stdlib.wasm' });
    py.setStdout({ batched: s => { if (sink) sink.push(s); } });
    py.setStderr({ batched: s => { if (sink) sink.push(s); } });
    pill.className = 'pill ready'; txt.textContent = 'Python ready';
    document.querySelectorAll('[data-needs-py]').forEach(b => b.disabled = false);
  } catch (e) {
    pyErr = e; pill.className = 'pill err'; txt.textContent = 'Python failed to load';
    const r = document.querySelector('.result'); if (r){ r.className = 'result no'; r.innerHTML = '<b>Python could not load.</b>Check your internet connection and reload the page.'; }
  }
})();
function newNS(){ const ns = py.globals.get('dict')(); py.runPython(window.PRELUDE, { globals: ns }); py.runPython(M.lib, { globals: ns }); return ns; }
const run = (code, ns, filename) => py.runPython(code, { globals: ns, filename });
function lastErr(e){
  const msg = String(e && e.message || e), lines = msg.trim().split('\n');
  const ln = [...msg.matchAll(/File "<(step|exec)>", line (\d+)/g)].pop();
  return { last: lines[lines.length - 1], line: ln ? +ln[2] : null, full: msg };
}
function friendly(info, code){
  const { last, line } = info, at = line ? ` on line ${line}` : '';
  const src = line && code ? code.split('\n')[line - 1] : null, show = src ? `<br><code>${esc(src.trim())}</code>` : '';
  let m;
  if (/^CheckFailed: /.test(last)) return { title: 'Not quite yet', body: esc(last.replace(/^CheckFailed: /, '')) };
  if (/IndentationError/.test(last)) return { title: 'Indentation problem' + at, body: 'Code inside a <code>def</code>, <code>for</code> or <code>if</code> must be indented 4 spaces more than the line that opens it, and lines in the same block must line up.' + show };
  if (/SyntaxError/.test(last)) return { title: 'Python can\'t read this' + at, body: 'Look for a missing colon, an unclosed bracket or quote, or <code>=</code> where <code>==</code> was meant. ' + esc(last.replace(/^SyntaxError: /, '')) + show };
  if ((m = last.match(/NameError: name '(.+?)' is not defined/))) return { title: `Python doesn't know "${esc(m[1])}"` + at, body: 'Check the spelling (capitals matter). If it comes from an earlier step, make sure that step is complete.' + show };
  if (/math domain error/.test(last)) return { title: 'Math domain error' + at, body: 'A square root got a negative number, or a log got zero or less. Check the order of the values.' + show };
  if (/ZeroDivisionError/.test(last)) return { title: 'Division by zero' + at, body: 'Something you divide by is 0. Is a variable still at its starting value?' + show };
  if (/IndexError/.test(last)) return { title: 'List index out of range' + at, body: 'A list is shorter than expected, often because an append is outside the loop.' + show };
  if ((m = last.match(/TypeError: (.+)/))) return { title: 'Type error' + at, body: esc(m[1]) + '.' + show };
  return { title: 'Python error' + at, body: esc(last) + show };
}
function buildUpTo(idx){
  const ns = newNS(), old = sink; sink = [];
  try { for (let i = 0; i < idx; i++) if (!M.steps[i].kind) run(codeOf(i), ns, '<earlier>'); }
  finally { sink = old; }
  return ns;
}

/* ───────── routing ───────── */
let view = { sec: 'overview' }, sim = null, cm = null;
function go(h){ if (location.hash !== '#' + h) location.hash = h; else route(); }
window.addEventListener('hashchange', route);
function sections(){
  const s = [{ k: 'overview', label: 'Overview', ok: true }];
  M.steps.forEach((st, i) => s.push({ k: 's' + (i + 1), label: String(i + 1), title: st.title, ok: i === 0 || passed(i - 1), passed: passed(i) }));
  s.push({ k: 'bench', label: 'Test bench', ok: allSteps(), passed: benchPassed() });
  s.push({ k: 'brief', label: 'Engineering brief', ok: allSteps() && benchPassed(), passed: !!S.brief.done });
  return s;
}
function route(){
  const h = location.hash.slice(1) || 'overview';
  if (sim){ sim.dispose(); sim = null; }
  if (h === 'teacher') return showTeacher();
  $('#teacher').hidden = true; $('#mission').hidden = false;
  const secs = sections();
  let cur = secs.find(s => s.k === h); if (!cur || !cur.ok) cur = secs[0];
  view = { sec: cur.k };
  $('#mTabs').innerHTML = secs.map(s => `<button class="tab ${s.k === cur.k ? 'on' : ''} ${s.passed ? 'passed' : ''}" role="tab" aria-selected="${s.k === cur.k}" ${s.ok ? '' : 'disabled'} data-k="${s.k}" title="${esc(s.title || s.label)}${s.ok ? '' : ' (locked)'}">${s.k[0] === 's' ? `<span class="dot">${s.passed ? '✓' : s.label}</span><span class="ph">${esc(s.title)}</span>` : (s.passed ? '✓ ' : '') + s.label}</button>`).join('');
  document.querySelectorAll('#mTabs .tab').forEach(b => b.onclick = () => go(b.dataset.k));
  const on = document.querySelector('#mTabs .tab.on'); on && on.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (cur.k === 'overview') renderOverview();
  else if (cur.k === 'bench') renderBench();
  else if (cur.k === 'brief') renderBrief();
  else renderStep(+cur.k.slice(1) - 1);
  window.scrollTo(0, 0);
}
function refreshTabs(){
  const secs = sections();
  document.querySelectorAll('#mTabs .tab').forEach(b => { const s = secs.find(x => x.k === b.dataset.k); if (!s) return; b.disabled = !s.ok; b.classList.toggle('passed', !!s.passed); if (s.passed && b.querySelector('.dot')) b.querySelector('.dot').textContent = '✓'; });
}
function fillWho(){ $('#nameIn').value = S.name || ''; $('#periodIn').value = S.period || ''; }
fillWho();
$('#nameIn').addEventListener('input', e => { S.name = e.target.value.slice(0, 60); save(); });
$('#periodIn').addEventListener('input', e => { S.period = e.target.value.slice(0, 12); save(); });
$('#homeBtn').onclick = () => go('overview');

/* ───────── overview ───────── */
function dataTable(cols){
  const all = { alt: ['Altitude (m)', i => F.alt[i].toLocaleString()], rho: ['ρ (kg/m³)', i => String(F.rho[i])], v: ['V (m/s)', i => F.v[i].toLocaleString()], n: ['Normal load N (N)', i => Math.round(F.normal[i]).toLocaleString()] };
  return `<div class="scroll"><table class="data"><thead><tr>${cols.map(c => `<th>${all[c][0]}</th>`).join('')}</tr></thead><tbody>${F.alt.map((_, i) => `<tr>${cols.map(c => `<td>${all[c][1](i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function refDrawer(open){
  return `<details class="ref"${open ? ' open' : ''}><summary>Flight data and re-entry profile</summary>
    <p class="ap">From 79 km to 10 km: the most intense part of re-entry. Constants: m = 104,000 kg, C_D = 0.9, A = 250 m², flight-path angle γ = 2°. The densities are model values chosen to keep this simplified model consistent, so they differ from the standard atmosphere below about 40 km.</p>
    ${dataTable(['alt', 'rho', 'v', 'n'])}
    <figure class="fig1"><img src="img/image5.png" alt="Shuttle re-entry profile: altitude versus range, with speeds from 7,300 m/s at 79 km down to 300 m/s near the runway"><figcaption>The re-entry profile your data points come from. In step 7 you check your model against its range of about 4,900 km.</figcaption></figure></details>`;
}
function renderOverview(){
  const first = sections().find(s => s.ok && !s.passed && s.k !== 'overview');
  $('#lesson').innerHTML = `<div class="kicker">STARLAB · Flight dynamics · About 2 class periods</div>
    <h2>Bring a 100-tonne glider home from orbit</h2>
    <p>The Space Shuttle came home without engines. It hit the atmosphere at 7,700 m/s, about 300 km up, and had to shed all of its energy as heat on the way to a runway 300 feet wide, with exactly one chance to land.</p>
    <p>That energy is enormous: kinetic plus gravitational potential energy comes to about <b>3.2 × 10¹² J</b>, enough to heat an average home for about 31 years.</p>
    <p>Where does it go? Not mostly into friction, as people often say. A <b>shock wave</b> forms in front of the Shuttle, and air slamming through it is compressed and heated to thousands of degrees. That hot gas heats the vehicle, and the Shuttle's drag carries the energy away into the atmosphere.</p>
    <p>To fly that energy off, the Shuttle pitched its nose up 40° and glided on its broad belly. This is <b>lifting re-entry</b>: it banked back and forth to control its descent over about 45 minutes and more than 6,400 km.</p>
    <h3>What you'll do</h3>
    <ol><li>Build the free-body diagram.</li><li>Calculate gravity, drag and lift from real-profile flight data.</li><li>Test a famous claim: is drag really the dominant force?</li><li>Find the g-load the crew actually feels.</li><li>Integrate the flight interval by interval and check it against NASA's trajectory figure.</li><li>Calculate the heating, then the temperature of the heat shield.</li><li>Fly your model on the 3D test bench and write an engineering brief.</li></ol>
    <div class="row" style="margin-top:16px"><button class="btn primary" id="startBtn">${first ? (first.k === 's1' ? 'Start step 1' : 'Continue: ' + (first.title || first.label)) : 'Review your work'}</button></div>`;
  $('#startBtn').onclick = () => go(first ? first.k : 's1');
  const got = Object.keys(S.ach).length;
  $('#pane').innerHTML = `<div class="ovpane"><div class="ovtop">${patchSVG(!!S.brief.done)}<div><b>${S.brief.done ? 'Mission complete' : 'Earn the mission patch'}</b><span>${S.brief.done ? 'Your brief and badges are saved.' : 'Complete all nine steps, pass the flight test, and submit your engineering brief.'}</span></div></div>
    <h3>Badges <span class="ap">${got} of ${BADGES.length}</span></h3>
    <div class="badges">${BADGES.map(b => `<div class="badge ${S.ach[b.id] ? 'on' : ''}">${badgeSVG(b, !!S.ach[b.id])}<div><b>${b.name}</b>${b.desc}</div></div>`).join('')}</div>
</div>`;
}

/* ───────── FBD builder ───────── */
const FBD_TRUE = { gravity: { on: true, ang: 270 }, drag: { on: true, ang: 178 }, lift: { on: true, ang: 88 }, thrust: { on: false } };
const FBD_COLOR = { gravity: '#8fa0bf', drag: RED, lift: '#111', thrust: '#c58a00' };
function renderFBD(i){
  const st = M.steps[i];
  const fb = Object.assign({ gravity: { on: false, ang: 0 }, drag: { on: false, ang: 0 }, lift: { on: false, ang: 0 }, thrust: { on: false, ang: 0 } }, S.fbd);
  $('#pane').innerHTML = `<div class="fbdpane"><div class="fbdfig"><svg id="fbdSvg" viewBox="-200 -150 400 300" role="img" aria-label="Free-body diagram of the Shuttle"></svg></div>
    <div class="fbdctl">${['gravity', 'drag', 'lift', 'thrust'].map(k => `<div class="fctl" style="--fc:${FBD_COLOR[k]}"><label class="tog"><input type="checkbox" id="on_${k}" ${fb[k].on ? 'checked' : ''}> ${k[0].toUpperCase() + k.slice(1)}</label>
      <input type="range" id="ang_${k}" min="0" max="359" step="1" value="${fb[k].ang || 0}" aria-label="${k} direction in degrees"><output id="o_${k}">${fb[k].ang || 0}°</output></div>`).join('')}
    <div class="row" style="margin-top:6px"><button class="btn go" id="fbdCheck">Check my diagram</button></div>
    <div class="result info" id="result" style="border-radius:8px;margin-top:10px">${passed(i) ? '<b>Verified ✓</b>Your free-body diagram is correct.' : '<b>Your turn.</b>Switch on the forces that act, then rotate each arrow.'}</div></div></div>`;
  const draw = () => {
    const svg = $('#fbdSvg');
    let h = `<defs>${Object.entries(FBD_COLOR).map(([k, c]) => `<marker id="ah_${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5 0 10z" fill="${c}"/></marker>`).join('')}<marker id="ah_v" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5 0 10z" fill="#999"/></marker></defs>`;
    h += `<line x1="-190" y1="0" x2="190" y2="0" stroke="#bbb" stroke-dasharray="4 5"/><text x="150" y="-6" font-size="11" fill="#888">horizontal</text>`;
    const vr = -2 * Math.PI / 180;
    h += `<line x1="0" y1="0" x2="${150 * Math.cos(vr)}" y2="${-150 * Math.sin(vr)}" stroke="#999" stroke-width="2" stroke-dasharray="6 4" marker-end="url(#ah_v)"/><text x="118" y="22" font-size="12" fill="#777">velocity (−2°)</text>`;
    h += `<g transform="rotate(${-(40 - 2)})"><path d="M44 0 L-30 -7 L-40 -26 L-46 -26 L-42 -6 L-46 0 L-42 6 L-46 26 L-40 26 L-30 7 Z" fill="#f2f2f2" stroke="#222" stroke-width="1.5"/><path d="M44 0 L-30 7 L-40 26 L-46 26 L-42 6 Z" fill="#222" opacity=".85"/></g>`;
    h += `<text x="-190" y="-130" font-size="12" fill="#777">Shuttle at 40° angle of attack</text>`;
    ['gravity', 'drag', 'lift', 'thrust'].forEach(k => {
      if (!$('#on_' + k).checked) return;
      const a = +$('#ang_' + k).value * Math.PI / 180, L = 110;
      const x = L * Math.cos(a), y = -L * Math.sin(a);
      h += `<line x1="0" y1="0" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${FBD_COLOR[k]}" stroke-width="4" marker-end="url(#ah_${k})"/>`;
      h += `<text x="${(x * 1.18).toFixed(1)}" y="${(y * 1.18 + 4).toFixed(1)}" font-size="13" font-weight="700" fill="${FBD_COLOR[k]}" text-anchor="middle" style="paint-order:stroke;stroke:#fff;stroke-width:4px">${k[0].toUpperCase() + k.slice(1)}</text>`;
    });
    h += `<circle r="4" fill="${RED}"/>`;
    svg.innerHTML = h;
  };
  ['gravity', 'drag', 'lift', 'thrust'].forEach(k => {
    const upd = () => { $('#o_' + k).textContent = $('#ang_' + k).value + '°'; S.fbd[k] = { on: $('#on_' + k).checked, ang: +$('#ang_' + k).value }; save(); draw(); };
    $('#on_' + k).addEventListener('change', upd); $('#ang_' + k).addEventListener('input', upd);
  });
  draw();
  $('#fbdCheck').onclick = () => {
    const res = $('#result'), msgs = [];
    const diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    for (const k of ['gravity', 'drag', 'lift']){
      const on = $('#on_' + k).checked, ang = +$('#ang_' + k).value;
      if (!on) msgs.push(`${k[0].toUpperCase() + k.slice(1)} acts on the Shuttle: switch it on.`);
      else if (diff(ang, FBD_TRUE[k].ang) > 4){
        msgs.push({ gravity: 'Gravity points straight down, toward Earth\'s center.', drag: 'Drag points exactly opposite the velocity.', lift: 'Lift is perpendicular to the velocity (90° from it), not to the ground and not to the Shuttle\'s body.' }[k]);
      }
    }
    if ($('#on_thrust').checked) msgs.push('There is no thrust: the Shuttle glides home with no engine power. Switch thrust off.');
    if (msgs.length){ const fl = (S.fails[i] = (S.fails[i] || 0) + 1); save(); res.className = 'result no'; res.innerHTML = `<b>Not quite yet</b>${msgs.map(esc).join('<br>')}`; return; }
    const first = !passed(i); S.passed[i] = true; save();
    res.className = 'result ok'; res.innerHTML = '<b>Verified ✓</b>Gravity 270°, drag 178°, lift 88°, no thrust. Notice that lift tilts 2° from vertical because it is perpendicular to the velocity.';
    $('#nextBtn').hidden = false;
    if (first){ milestone(); award('fbd'); refreshTabs(); }
  };
}

/* ───────── steps ───────── */
function renderStep(i){
  const st = M.steps[i], hintsShown = S.hints[i] || 0, done = passed(i), lastHint = hintsShown === st.hints.length - 1;
  $('#lesson').innerHTML = `<div class="kicker">Step ${i + 1} of ${M.steps.length} · ${st.rigor ? 'Engineering check (required)' : esc(st.phase)}</div><h2>${esc(st.title)}</h2>${st.lesson}${i > 0 ? refDrawer(i === 6) : ''}
    ${st.written ? `<div class="written"><label for="wr">Your explanation</label><p class="ap">${esc(st.written)}</p><textarea id="wr" maxlength="2500" placeholder="Use your numbers. Plain text is fine."></textarea><div class="cnt" id="wrn"></div></div>` : ''}
    <div class="hints" id="hints">${st.hints.slice(0, hintsShown).map((h, k) => `<div class="hint"><b>Hint ${k + 1}${k === st.hints.length - 1 ? ' (the answer)' : ''}</b>${h}</div>`).join('')}</div>
    <div id="gate"></div>
    <div class="row" style="margin-top:14px">${hintsShown < st.hints.length ? `<button class="btn" id="hintBtn">${lastHint ? 'Last hint: show the answer' : `Get a hint (${hintsShown + 1} of ${st.hints.length})`}</button>` : ''}
    <button class="btn primary" id="nextBtn" ${done ? '' : 'hidden'}>${i + 1 < M.steps.length ? 'Next step →' : 'Go to the test bench →'}</button></div>`;
  $('#nextBtn').onclick = () => go(i + 1 < M.steps.length ? 's' + (i + 2) : 'bench');
  const reveal = () => { S.hints[i] = hintsShown + 1; save(); renderStep(i); };
  const hb = $('#hintBtn'); if (hb) hb.onclick = () => {
    if (!lastHint) return reveal();
    $('#gate').innerHTML = `<div class="written gate"><label for="tried">Before the answer: what have you tried, and where are you stuck?</label><textarea id="tried" maxlength="600"></textarea><div class="row" style="justify-content:space-between"><span class="cnt" id="triedn"></span><button class="btn primary" id="triedBtn" disabled>Show the last hint</button></div></div>`;
    hb.hidden = true;
    const t = $('#tried'), b = $('#triedBtn'), n = $('#triedn');
    const upd = () => { const k = t.value.trim().length; b.disabled = k < 40; n.textContent = k < 40 ? `${k} / 40 characters` : 'Thanks. Writing it down often shows you the answer.'; };
    t.addEventListener('input', upd); upd(); t.focus();
    b.onclick = () => { S.hintNotes[i] = t.value.trim(); reveal(); };
  };
  const wr = $('#wr');
  if (wr){
    wr.value = S.written[i] || '';
    const upd = () => { const k = wr.value.trim().length; $('#wrn').textContent = k < 80 ? `${k} / 80 characters minimum` : `${k} characters ✓`; S.written[i] = wr.value; save(); };
    wr.addEventListener('input', upd); upd();
  }
  if (st.kind === 'fbd') return renderFBD(i);
  $('#pane').innerHTML = `<div class="ide"><div class="idebar"><span class="fname">${M.file}  ·  step ${i + 1}</span>
      <button class="btn" id="resetBtn">Reset</button>
      <button class="btn primary" id="runBtn" data-needs-py ${py ? '' : 'disabled'}>Run</button>
      <button class="btn go" id="checkBtn" data-needs-py ${py ? '' : 'disabled'}>Check my work</button></div>
    <div class="editor" id="editor"></div>
    <div class="result ${done ? 'ok' : 'info'}" id="result">${done ? '<b>Verified.</b>This step passed its checks.' : (py ? '<b>Your turn.</b>Edit the code, press <b>Run</b> to try it, then <b>Check my work</b>.' : (pyErr ? '<b>Python could not load.</b>Reload the page.' : '<b>Python is loading…</b>The first load takes 5–20 seconds. You can start reading and editing.'))}</div>
    <div class="console"><span class="lbl">Output</span><span id="out"></span></div></div>`;
  const host = $('#editor'), code = codeOf(i);
  if (window.CodeMirror){
    cm = CodeMirror(host, { value: code, mode: 'python', theme: 'star', lineNumbers: true, indentUnit: 4, tabSize: 4, styleActiveLine: true, viewportMargin: Infinity,
      extraKeys: { Tab: c => c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('    '), 'Shift-Tab': c => c.indentSelection('subtract'), 'Ctrl-Enter': () => doRun(i, false), 'Cmd-Enter': () => doRun(i, false) } });
    cm.on('change', () => { S.code[i] = cm.getValue(); save(); });
    setTimeout(() => cm.refresh(), 30);
  } else {
    const ta = document.createElement('textarea'); ta.className = 'fallback'; ta.value = code; ta.spellcheck = false; host.appendChild(ta);
    cm = { getValue: () => ta.value, setValue: v => ta.value = v };
    ta.addEventListener('input', () => { S.code[i] = ta.value; save(); });
  }
  $('#runBtn').onclick = () => doRun(i, false);
  $('#checkBtn').onclick = () => doRun(i, true);
  $('#resetBtn').onclick = () => { const b = $('#resetBtn'); if (b.dataset.sure){ cm.setValue(st.starter); delete b.dataset.sure; b.textContent = 'Reset'; } else { b.dataset.sure = 1; b.textContent = 'Click again to reset'; setTimeout(() => { const x = $('#resetBtn'); if (x){ delete x.dataset.sure; x.textContent = 'Reset'; } }, 3000); } };
}
async function doRun(i, check){
  if (!py) return;
  const res = $('#result'), out = $('#out'), code = cm.getValue();
  if (cm.eachLine) cm.eachLine(l => cm.removeLineClass(l, 'background', 'cm-error-line'));
  res.className = 'result info'; res.innerHTML = check ? '<b>Running checks…</b>' : '<b>Running…</b>'; out.textContent = '';
  await new Promise(r => setTimeout(r, 20));
  let ns;
  try { ns = buildUpTo(i); } catch (e){ res.className = 'result no'; res.innerHTML = '<b>An earlier step has a problem.</b>Go back and re-check it.'; return; }
  sink = []; let err = null;
  try { run(code, ns, '<step>'); if (check) run(M.steps[i].test, ns, '<check>'); } catch (e){ err = lastErr(e); }
  const printed = sink.join('\n'); sink = null;
  out.textContent = printed || (err ? '' : '(no output)');
  try { ns.destroy(); } catch(e) {}
  if (err){
    if (err.line && !/CheckFailed/.test(err.last) && cm.addLineClass) cm.addLineClass(err.line - 1, 'background', 'cm-error-line');
    const f = friendly(err, code); res.className = 'result no'; res.innerHTML = `<b>${f.title}</b>${f.body}`;
    if (check){ S.fails[i] = (S.fails[i] || 0) + 1; save(); }
    return;
  }
  if (!check){ res.className = 'result info'; res.innerHTML = '<b>Ran without errors.</b>Happy with the output? Press <b>Check my work</b>.'; return; }
  if (M.steps[i].written && (S.written[i] || '').trim().length < 80){
    res.className = 'result no'; res.innerHTML = '<b>Your numbers check out. One more part.</b>Write your explanation in the box under the lesson (at least 80 characters). It goes into your engineering brief appendix.';
    const w = $('#wr'); if (w){ w.scrollIntoView({ block: 'center', behavior: 'smooth' }); w.focus({ preventScroll: true }); }
    return;
  }
  const first = !passed(i); S.passed[i] = true; S.code[i] = code; save();
  res.className = 'result ok'; res.innerHTML = `<b>Verified ✓</b>${i + 1 < M.steps.length ? 'Step complete. The next step is unlocked.' : 'Model complete. The test bench is unlocked.'}`;
  $('#nextBtn').hidden = false;
  if (first){
    milestone();
    toast(`<svg viewBox="-20 -20 40 40"><circle r="18" fill="${RED}"/><path d="M-8 0l6 6 11-12" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>`, `Step ${i + 1} verified`, M.steps[i].title);
    if (STEP_BADGE[i]) award(STEP_BADGE[i]);
    refreshTabs();
  }
}

/* ───────── test bench ───────── */
const REF = (() => { const m = 104000, g = h => 9.81 * (6.371e6 / (6.371e6 + h)) ** 2; const felt = F.normal.map(n => n / (m * 9.81)); return { maxG: Math.max(...felt), range: 4.8666e6, qmax: 526102 }; })();
const CHARTS = [
  { id: 'v', label: 'Velocity', key: 'v', fx: x => x, xl: 'velocity (m/s)' },
  { id: 'q', label: 'Heating rate', key: 'heat', fx: x => x / 1000, xl: 'heating rate (kW/m²)' },
  { id: 'd', label: 'Drag', key: 'drag', fx: x => x / 1000, xl: 'drag (kN)' },
  { id: 'g', label: 'g-load', key: 'felt', fx: x => x, xl: 'felt g-load (g)' },
];
let benchData = null;
function renderBench(){
  const B = S.bench;
  $('#lesson').innerHTML = `<div class="kicker">Test bench · runs your code</div><h2>Fly your model</h2>
    <p>Your Python runs again here and drives the 3D flight. The path comes from <i>your</i> integration (downrange distance) and the data altitudes; altitude is exaggerated 20× so you can see it.</p>
    <p>Arrows are drawn to scale: <b style="color:${RED}">drag</b>, <b>lift</b>, <b style="color:#6f7f9f">weight</b> and the <b style="color:#c58a00">normal load</b> (drag + lift, the force the crew feels). The glow shows the heating rate.</p>
    <div class="ctrl"><label for="c_s">Position along the flight <output id="o_s"></output></label><input type="range" id="c_s" min="0" max="1000" step="1" value="${Math.round((B.s || 0) * 1000)}"></div>
    <label class="tog"><input type="checkbox" id="c_n" checked> Show the normal load arrow</label>
    <div class="row"><button class="btn" id="playBtn" data-needs-py ${py ? '' : 'disabled'}>▶ Play the flight</button><button class="btn signal" id="flyBtn" data-needs-py ${py ? '' : 'disabled'}>Run flight test</button></div>
    <div id="verdict"></div><div class="readouts" id="ros"></div>${refDrawer(false)}`;
  $('#pane').innerHTML = `<div class="bench"><div class="stage" id="stage"></div><div class="chartbox"><div class="ctabs" role="tablist">${CHARTS.map((c, k) => `<button class="ctab ${k === (B.chart || 0) ? 'on' : ''}" data-c="${k}" role="tab">${c.label}</button>`).join('')}</div><div class="ct" id="ctitle"></div><div class="chart"><canvas id="chart"></canvas></div></div></div>`;
  sim = window.SIMS.mount($('#stage'), 'shuttle');
  const C = n => window.SIMS.color(n);
  const draw = () => {
    if (!benchData || !$('#chart')) return;
    const c = CHARTS[S.bench.chart || 0], d = benchData;
    $('#ctitle').textContent = `${c.label} vs altitude (your data)`;
    const pts = d.alt.map((h, k) => [c.fx(d[c.key][k]), h / 1000]);
    const o = { x: { label: c.xl, min: 0 }, y: { label: 'km', min: 0, max: 80 }, series: [{ pts, color: C('--cobalt'), name: 'altitude (km) vs ' + c.label.toLowerCase() }], markers: [] };
    if (c.id === 'g'){ const k = d.felt.indexOf(Math.max(...d.felt)); o.markers.push({ x: d.felt[k], y: d.alt[k] / 1000, color: C('--signal'), label: `peak ${d.felt[k].toFixed(2)} g` }); }
    if (c.id === 'q'){ const k = d.heat.indexOf(Math.max(...d.heat)); o.markers.push({ x: d.heat[k] / 1000, y: d.alt[k] / 1000, color: C('--signal'), label: `peak ${(d.heat[k] / 1000).toFixed(0)} kW/m²` }); }
    if (c.id === 'd'){ const k = d.drag.indexOf(Math.max(...d.drag)); o.markers.push({ x: d.drag[k] / 1000, y: d.alt[k] / 1000, color: C('--signal'), label: `peak ${(d.drag[k] / 1000).toFixed(0)} kN` }); }
    window.SIMS.drawChart($('#chart'), o);
  };
  new ResizeObserver(draw).observe($('#chart'));
  document.querySelectorAll('.ctab').forEach(b => b.onclick = () => { S.bench.chart = +b.dataset.c; save(); document.querySelectorAll('.ctab').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  const setOut = () => { const el = $('#o_s'); if (!el || !benchData) return; const s = +$('#c_s').value / 1000, n = benchData.alt.length; const alt = s >= 1 ? 0 : (() => { const x = s * n, i = Math.min(n - 1, Math.floor(x)), f = x - i; const a = benchData.alt.concat([0]); return a[i] + (a[i + 1] - a[i]) * f; })(); el.textContent = (alt / 1000).toFixed(0) + ' km'; };
  $('#c_s').addEventListener('input', () => { const s = +$('#c_s').value / 1000; S.bench.s = s; sim && sim.scrub(s); setOut(); });
  $('#c_n').addEventListener('change', e => sim && sim.toggleN(e.target.checked));
  $('#playBtn').onclick = () => sim && sim.play();
  const load = () => {
    if (!py || view.sec !== 'bench') return null;
    let d;
    try {
      const ns = buildUpTo(M.steps.length); sink = []; run(window.BENCH_CODE, ns, '<bench>');
      const outp = sink.join('\n').trim().split('\n').pop(); sink = null; try { ns.destroy(); } catch(e) {}
      d = JSON.parse(outp.replace(/\bNaN\b|-?\bInfinity\b/g, 'null'));
    } catch (e){ sink = null; const f = friendly(lastErr(e)); $('#verdict').innerHTML = `<div class="verdict no"><b>${f.title}</b>Your code raised an error on the test bench: ${f.body}</div>`; return null; }
    benchData = d; sim.update(d, { s: S.bench.s || 0 }); draw(); setOut();
    const f0 = (x, n = 0) => Number(x).toLocaleString(undefined, { maximumFractionDigits: n, minimumFractionDigits: n });
    $('#ros').innerHTML = [['Integrated range', f0(d.total_range / 1000) + ' km'], ['Flight time (79→10 km)', f0(d.total_time / 60, 1) + ' min'], ['Peak felt g-load', f0(d.max_g, 2) + ' g at ' + f0(d.alt_max_g / 1000) + ' km'], ['Peak heating', f0(d.q_max / 1000) + ' kW/m² at ' + f0(d.alt_qmax / 1000) + ' km'], ['Nose temperature', f0(d.t_eq) + ' K'], ['L/D (hypersonic)', f0(d.ld[0], 2)]].map(([k, v]) => `<div class="ro"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    return d;
  };
  $('#flyBtn').onclick = () => {
    const d = load(); if (!d) return;
    sim.play();
    const okRange = Math.abs(d.total_range - REF.range) / REF.range < 0.01, okG = Math.abs(d.max_g - REF.maxG) < 0.01, okQ = Math.abs(d.q_max - REF.qmax) / REF.qmax < 0.01;
    const vsFig = Math.abs(d.total_range / 1000 - 4900) / 4900 * 100;
    if (okRange && okG && okQ){
      const first = !S.bench.passed; S.bench.passed = true; S.bench.result = { range: d.total_range, time: d.total_time, maxG: d.max_g, altG: d.alt_max_g, q: d.q_max, altQ: d.alt_qmax, T: d.t_eq, when: Date.now() }; save();
      $('#verdict').innerHTML = `<div class="verdict ok"><b>Flight test passed ✓</b>Your integrated range is within ${vsFig.toFixed(1)}% of the trajectory figure's 4,900 km. Your model is consistent with the real flight. The engineering brief is unlocked.</div>`;
      if (first){ milestone(); award('flight'); refreshTabs(); }
    } else {
      $('#verdict').innerHTML = `<div class="verdict no"><b>Not verified yet</b>${!okRange ? 'Your integrated range doesn\'t match. Re-check step 7.' : !okG ? 'Your peak g-load doesn\'t match. Re-check step 6.' : 'Your peak heating doesn\'t match. Re-check step 8.'}</div>`;
    }
  };
  pyReady.then(() => { if (view.sec === 'bench') load(); });
}

/* ───────── engineering brief ───────── */
function resultsRows(){
  const r = S.bench.result || {};
  return [['Peak felt g-load', r.maxG ? `${r.maxG.toFixed(2)} g at ${(r.altG / 1000).toFixed(0)} km` : '—'], ['Peak heating rate', r.q ? `${(r.q / 1000).toFixed(0)} kW/m² at ${(r.altQ / 1000).toFixed(0)} km` : '—'], ['Integrated range (79 → 10 km)', r.range ? `${(r.range / 1000).toLocaleString(undefined, { maximumFractionDigits: 0 })} km in ${(r.time / 60).toFixed(1)} min` : '—'], ['Equilibrium nose temperature', r.T ? `${r.T.toFixed(0)} K (${(r.T - 273).toFixed(0)} °C)` : '—']];
}
function renderBrief(){
  const BR = S.brief;
  $('#lesson').innerHTML = `<div class="kicker">Engineering brief · one page</div><h2>Brief the flight-dynamics team</h2>
    <p>Summarize your analysis as a professional engineering review for a NASA flight-dynamics team. Keep each section tight: the whole brief should fit on one page. Your results table, a chart and the rubric are added automatically, and your calculations and explanations go into an appendix.</p>
    <form id="bf" class="review">${M.brief.map(b => `<label for="b_${b.id}">${esc(b.title)}</label><div class="ap" style="margin-bottom:6px">${esc(b.prompt)}</div>${b.id === 'results' ? `<div class="scroll"><table class="data small">${resultsRows().map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table></div>` : ''}<textarea id="b_${b.id}" maxlength="1200" rows="4"></textarea><div class="cnt" id="n_${b.id}"></div>`).join('')}
    <h3 style="margin-top:22px">Rubric (self-assessment)</h3><p class="ap">Score yourself honestly; your teacher grades the final version.</p>
    <div class="scroll"><table class="data rub"><thead><tr><th>Category and criteria</th><th>Score</th></tr></thead><tbody>${M.rubric.map(([c, d, p], k) => `<tr><td><b>${esc(c)}</b><div class="ap">${esc(d)}</div></td><td class="nowrap"><input type="number" id="r_${k}" min="0" max="${p}" step="1" inputmode="numeric" aria-label="${esc(c)} score"> / ${p}</td></tr>`).join('')}<tr><td><b>Total</b></td><td class="nowrap"><b id="rtot">0</b> / 100</td></tr></tbody></table></div>
    <div class="row" style="margin-top:16px"><button class="btn primary" type="submit">${BR.done ? 'Update brief' : 'Submit brief'}</button><button class="btn" type="button" id="dlBrief">Download brief (.html → PDF)</button></div><p class="ap" id="bMsg" aria-live="polite"></p></form>`;
  M.brief.forEach(b => { const t = $('#b_' + b.id); t.value = BR.a[b.id] || ''; const upd = () => { const n = t.value.trim().length; const el = $('#n_' + b.id); if (el) el.textContent = n < 80 ? `${n} / 80 characters minimum` : `${n} characters ✓`; BR.a[b.id] = t.value; save(); }; t.addEventListener('input', upd); upd(); });
  const tot = () => { let s = 0; M.rubric.forEach(([, , p], k) => { const v = Math.max(0, Math.min(p, +($('#r_' + k).value || 0))); s += v; }); $('#rtot').textContent = s; };
  M.rubric.forEach(([, , p], k) => { const el = $('#r_' + k); el.value = BR.scores[k] ?? ''; el.addEventListener('input', () => { BR.scores[k] = el.value === '' ? '' : Math.max(0, Math.min(p, +el.value)); save(); tot(); }); });
  tot();
  $('#bf').addEventListener('submit', e => {
    e.preventDefault();
    if (M.brief.some(b => (BR.a[b.id] || '').trim().length < 80)){ $('#bMsg').textContent = 'Each section needs at least 80 characters. Be specific: use your numbers.'; return; }
    if (!S.name.trim()){ $('#bMsg').textContent = 'Add your name at the top of the page first.'; $('#nameIn').focus(); return; }
    const first = !BR.done; BR.done = true; BR.when = Date.now(); save();
    $('#bMsg').textContent = 'Brief saved. Download it to turn it in.';
    if (first){ milestone(); award('patch'); toast(patchSVG(true), 'Mission patch earned', 'Space Shuttle Re-Entry'); refreshTabs(); renderBrief(); $('#bMsg').textContent = 'Brief saved. Download it to turn it in.'; }
  });
  $('#dlBrief').onclick = () => downloadFile(`STARLAB Re-Entry Brief ${clean(S.name) || 'Student'}.html`, briefHTML(), 'text/html', $('#bMsg'));
  $('#pane').innerHTML = `<div class="patchbig"><div>${patchSVG(!!BR.done)}<div class="cap">${BR.done ? 'Mission complete. Download your brief and submit it as a one-page PDF.' : 'Submit your brief to earn the mission patch.'}</div><div class="howpdf"><b>Turning it in as a PDF</b><ol><li>Click <b>Download brief</b>.</li><li>Open the downloaded file in Chrome.</li><li>Press Ctrl+P (⌘P on a Mac), choose <b>Save as PDF</b>, and save.</li></ol></div></div></div>`;
}
const clean = s => String(s || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim();
function chartSVG(d){
  // felt g-load and heating vs altitude, altitude vertical
  const W = 330, H = 190, l = 40, r = 10, t = 10, b = 30, pw = W - l - r, ph = H - t - b;
  const Y = km => t + ph - km / 80 * ph, Xg = g => l + g / 2 * pw, Xq = q => l + q / 600 * pw;
  const pg = d.alt.map((h, k) => `${Xg(d.felt[k]).toFixed(1)},${Y(h / 1000).toFixed(1)}`).join(' ');
  const pq = d.alt.map((h, k) => `${Xq(d.heat[k] / 1000).toFixed(1)},${Y(h / 1000).toFixed(1)}`).join(' ');
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:340px" font-family="Arial" font-size="9">`;
  [0, 20, 40, 60, 80].forEach(km => { s += `<line x1="${l}" x2="${W - r}" y1="${Y(km)}" y2="${Y(km)}" stroke="#ddd"/><text x="${l - 4}" y="${Y(km) + 3}" text-anchor="end" fill="#555">${km}</text>`; });
  s += `<text x="6" y="${t + 8}" fill="#555">km</text>`;
  [0, 0.5, 1, 1.5, 2].forEach(g => { s += `<text x="${Xg(g)}" y="${H - b + 12}" text-anchor="middle" fill="${RED}">${g}</text>`; });
  [0, 200, 400, 600].forEach(q => { s += `<text x="${Xq(q)}" y="${H - 4}" text-anchor="middle" fill="#333">${q}</text>`; });
  s += `<polyline points="${pg}" fill="none" stroke="${RED}" stroke-width="2"/><polyline points="${pq}" fill="none" stroke="#111" stroke-width="1.6" stroke-dasharray="4 3"/>`;
  s += `</svg><div style="font-size:8.5pt;margin-top:2px"><span style="color:${RED}">━ felt g-load (g, red scale)</span> &nbsp; <span>╍ heating (kW/m², black scale)</span></div>`;
  return s;
}
function briefHTML(){
  const name = S.name || 'Student', per = S.period ? `Period ${S.period}` : '', date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const d = benchData || refData();
  const rows = resultsRows();
  const sc = M.rubric.map(([c, , p], k) => `<tr><td>${esc(c)}</td><td style="text-align:right">${S.brief.scores[k] === '' || S.brief.scores[k] == null ? '___' : esc(S.brief.scores[k])} / ${p}</td></tr>`).join('');
  const total = M.rubric.reduce((a, _, k) => a + (+S.brief.scores[k] || 0), 0);
  const sec = id => esc(S.brief.a[id] || '').replace(/\n/g, '<br>');
  const code = M.steps.map((s, i) => s.kind ? '' : `\n# ── Step ${i + 1}: ${s.title} ──\n` + codeOf(i).replace(/\s+$/, '') + '\n').join('');
  const fmt = (x, n = 0) => Number(x).toLocaleString(undefined, { maximumFractionDigits: n, minimumFractionDigits: n });
  const table = `<table class="t"><tr><th>Alt (km)</th><th>V (m/s)</th><th>Drag (kN)</th><th>Lift (kN)</th><th>Weight (kN)</th><th>L/D</th><th>Felt g</th><th>Heating (kW/m²)</th></tr>${d.alt.map((h, k) => `<tr><td>${h / 1000}</td><td>${fmt(d.v[k])}</td><td>${fmt(d.drag[k] / 1000)}</td><td>${fmt(d.lift[k] / 1000)}</td><td>${fmt(d.weight[k] / 1000)}</td><td>${fmt(d.ld[k], 2)}</td><td>${fmt(d.felt[k], 2)}</td><td>${fmt(d.heat[k] / 1000)}</td></tr>`).join('')}</table>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}: Shuttle Re-Entry Engineering Brief</title>
<style>@page{size:letter;margin:0.5in}body{font:10pt/1.35 Arial,Helvetica,sans-serif;color:#111;max-width:7.5in;margin:0 auto;padding:16px}h1{font-size:15pt;margin:0}h2{font-size:10.5pt;margin:9px 0 2px;color:${RED};text-transform:none}.hd{display:flex;justify-content:space-between;align-items:end;border-bottom:3px solid ${RED};padding-bottom:5px;margin-bottom:4px}.hd small{color:#555}p{margin:0 0 3px}.grid{display:grid;grid-template-columns:1fr 340px;gap:12px;align-items:start}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:2px 4px;text-align:left;font-size:9pt}.t td,.t th{font-size:8.5pt;text-align:right}.t td:first-child,.t th:first-child{text-align:left}.pb{break-before:page;margin-top:24px}pre{white-space:pre-wrap;font-size:8pt;background:#f4f4f4;padding:8px}</style></head><body>
<div class="hd"><div><h1>Atmospheric Re-Entry Analysis: Space Shuttle</h1><small>Engineering brief for the flight-dynamics team · STARLAB</small></div><div style="text-align:right"><b>${esc(name)}</b><br><small>${esc(per)} · ${esc(date)}</small></div></div>
<div class="grid"><div>
<h2>1. Mission context</h2><p>${sec('context')}</p>
<h2>2. Methodology</h2><p>${sec('method')}</p>
<h2>3. Results</h2><p>${sec('results')}</p>
<h2>4. Interpretation and implications</h2><p>${sec('interp')}</p>
<h2>5. Conclusions</h2><p>${sec('concl')}</p>
</div><div>
<h2>Key results</h2><table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>
<h2>Felt g-load and heating vs altitude</h2>${chartSVG(d)}
<h2>Rubric</h2><table>${sc}<tr><td><b>Total</b></td><td style="text-align:right"><b>${total || '___'} / 100</b></td></tr></table>
</div></div>
<div class="pb"><h2>Appendix A: Calculated data</h2>${table}
<h2>Appendix B: Explanations</h2>${M.steps.map((s, i) => s.written && S.written[i] ? `<p><b>${esc(s.title.replace(/[?.!]$/, ''))}.</b> ${esc(S.written[i]).replace(/\n/g, '<br>')}</p>` : '').join('')}
<h2>Appendix C: Python model (${M.file})</h2><pre>${esc(code)}</pre></div></body></html>`;
}
function refData(){ return { alt: F.alt, v: F.v, drag: F.alt.map(() => 0), lift: F.alt.map(() => 0), weight: F.alt.map(() => 0), ld: F.alt.map(() => 0), felt: F.normal.map(n => n / (104000 * 9.81)), heat: F.alt.map(() => 0) }; }

/* ───────── downloads, save / load ───────── */
async function downloadFile(filename, data, type, msgEl){
  let ok = false, why = 'The download was blocked. Ask your teacher to allow downloads on this device.';
  if (window.claude?.use){
    try { const dl = await claude.use('downloads'); if (dl){ await dl.save({ filename, data }); ok = true; } else why = 'Saving files isn\'t available here.'; }
    catch (e){ why = 'The save was cancelled, so nothing was saved.'; }
  } else {
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); ok = true; } catch (e) {}
  }
  if (msgEl) msgEl.textContent = ok ? `Saved "${filename}".` : why;
  return ok;
}
function milestone(){ S.unsaved = (S.unsaved || 0) + 1; save(); nag(); }
let nagHidden = false;
function nag(){
  const n = S.unsaved || 0, bar = $('#nag'); if (!bar) return;
  if (n < 1 || nagHidden){ bar.hidden = true; return; }
  bar.hidden = false; $('#nagText').textContent = n === 1 ? 'You have 1 new milestone since you last saved your progress file.' : `You have ${n} new milestones since you last saved your progress file.`;
}
$('#nagSave').onclick = () => saveProgress($('#nagText'));
$('#nagLater').onclick = () => { nagHidden = true; nag(); };
const stamp = t => t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never';
const countSteps = st => (st.passed || []).filter(Boolean).length;
async function saveProgress(msgEl){
  const d = new Date(), ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fn = `STARLAB Re-Entry progress ${clean(S.name) || 'Student'} ${ymd}.json`;
  const data = JSON.stringify({ app: 'starlab-shuttle-reentry', version: 1, savedAt: new Date().toISOString(), state: Object.assign({}, S, { unsaved: 0, lastSaved: Date.now() }) }, null, 1);
  const ok = await downloadFile(fn, data, 'application/json', msgEl);
  if (ok){ S.unsaved = 0; S.lastSaved = Date.now(); save(); nag(); if (msgEl) msgEl.textContent = `Saved "${fn}". Move it to your Google Drive so it's safe.`; }
  const ls = $('#lastSaved'); if (ls) ls.textContent = stamp(S.lastSaved);
}
function openProgress(){
  const box = document.createElement('div'); box.className = 'modal';
  box.innerHTML = `<div class="box narrow" role="dialog" aria-modal="true" aria-label="Save or load progress"><div class="row" style="justify-content:space-between"><h2>Your progress file</h2><button class="btn" id="pgClose">Close</button></div>
    <p class="ap">Your work saves automatically in this browser, but school Chromebooks often erase it when you sign out. Save a progress file at the end of every class, keep it in Google Drive, and load it on any device.</p>
    <div class="pgrid"><div class="ro"><span>On this device</span><b>${countSteps(S)} of ${M.steps.length} steps${S.brief.done ? ' · brief done' : ''}</b></div><div class="ro"><span>Last saved to a file</span><b id="lastSaved">${stamp(S.lastSaved)}</b></div></div>
    <div class="pgcol"><div><h3>Save</h3><button class="btn primary" id="pgSave">Save progress file</button><p class="ap" id="pgSaveMsg" aria-live="polite"></p></div>
    <div><h3>Load</h3><label class="btn" for="pgFile">Choose progress file…</label><input type="file" id="pgFile" accept=".json,application/json" hidden><div id="pgPreview" aria-live="polite"></div></div></div></div>`;
  document.body.appendChild(box);
  const close = () => box.remove();
  $('#pgClose').onclick = close; box.addEventListener('click', e => { if (e.target === box) close(); });
  $('#pgSave').onclick = () => saveProgress($('#pgSaveMsg'));
  $('#pgFile').onchange = async e => {
    const f = e.target.files[0], pv = $('#pgPreview'); if (!f) return;
    let obj; try { obj = JSON.parse(await f.text()); } catch (err) { obj = null; }
    if (!obj || obj.app !== 'starlab-shuttle-reentry' || !obj.state){ pv.innerHTML = '<div class="verdict no"><b>That isn\'t a Re-Entry progress file.</b>Choose a file named "STARLAB Re-Entry progress …".</div>'; return; }
    pv.innerHTML = `<div class="verdict" style="background:var(--panel2)"><b></b><span id="pvLine"></span><div class="row" style="margin-top:10px"><button class="btn primary" id="pgApply">Replace my progress with this file</button></div></div>`;
    pv.querySelector('b').textContent = `${obj.state.name || 'Unnamed engineer'} · saved ${stamp(Date.parse(obj.savedAt))}`;
    $('#pvLine').textContent = `The file has ${countSteps(obj.state)} steps done; this device has ${countSteps(S)}.`;
    $('#pgApply').onclick = () => { S = Object.assign(blank(), obj.state, { unsaved: 0 }); save(); fillWho(); nag(); close(); route(); toast(patchSVG(!!S.brief.done), 'Progress loaded', `${countSteps(S)} steps`); };
  };
}
$('#progBtn').onclick = openProgress;

/* ───────── teacher key ───────── */
let keyHTML = null;
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function decryptKey(pw){
  const K = window.TEACHER_KEY;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(K.salt), iterations: K.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(K.iv) }, key, b64(K.ct)));
}
function showTeacher(){
  view = { sec: 'teacher' }; $('#mission').hidden = true; const root = $('#teacher'); root.hidden = false;
  if (!keyHTML){
    root.innerHTML = `<div class="tklock gut"><div class="tkcard"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
      <h1>Teacher answer key</h1><p class="ap">Every answer, derivation, expected output and model written response, plus grading notes for the brief. Enter the teacher password.</p>
      <form id="tkForm" class="row" style="margin-top:14px"><input id="tkPw" type="password" autocomplete="current-password" placeholder="Teacher password" aria-label="Teacher password" required><button class="btn primary" id="tkGo" type="submit">Open key</button></form>
      <p class="ap" id="tkMsg" aria-live="polite"></p><button class="btn" id="tkBack" type="button">← Back to the mission</button></div></div>`;
    $('#tkBack').onclick = () => go('overview'); $('#tkPw').focus();
    $('#tkForm').addEventListener('submit', async e => {
      e.preventDefault(); const msg = $('#tkMsg');
      if (!window.crypto?.subtle || !window.TEACHER_KEY){ msg.textContent = 'This browser can\'t open the key.'; return; }
      msg.textContent = 'Checking…';
      try { keyHTML = await decryptKey($('#tkPw').value.trim()); showTeacher(); } catch (err){ msg.textContent = 'That password didn\'t work. Passwords are case-sensitive.'; $('#tkPw').select(); }
    });
    return;
  }
  root.innerHTML = `<div class="tkbar gut"><div class="wrap row"><h1>Teacher answer key</h1><span style="flex:1"></span><button class="btn" id="tkHome">← Mission</button><button class="btn" id="tkLock">Lock</button></div></div>
    <div class="tkbody gut"><div class="wrap tkgrid"><nav class="tktoc" aria-label="Contents"><b>Contents</b><ol id="tkToc"></ol></nav><article class="tkdoc" id="tkDoc"></article></div></div>`;
  const doc = $('#tkDoc'); doc.innerHTML = keyHTML;
  doc.querySelectorAll('table').forEach(t => { const w = document.createElement('div'); w.className = 'scroll'; t.parentNode.insertBefore(w, t); w.appendChild(t); });
  doc.querySelectorAll('h2').forEach(h => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = h.textContent; b.onclick = () => h.scrollIntoView({ behavior: 'smooth', block: 'start' }); li.appendChild(b); $('#tkToc').appendChild(li); });
  $('#tkHome').onclick = () => go('overview'); $('#tkLock').onclick = () => { keyHTML = null; showTeacher(); };
}
$('#teacherLink').onclick = e => { e.preventDefault(); go('teacher'); };
$('#tkBtn').onclick = e => { e.preventDefault(); go('teacher'); };

route();
nag();
}
