/* STARLAB 3D test benches (Three.js r128) and a small chart helper. */
(function(){
const T = window.THREE;
const css = n => { const el=document.createElement('span'); el.style.color='var('+n+')'; el.style.display='none'; document.body.appendChild(el); const c=getComputedStyle(el).color; el.remove(); return c || '#888'; };

/* ───────── chart helper ───────── */
function nice(min, max, n){
  const span = max - min || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1,2,2.5,5,10].map(m=>m*mag).find(s=>s>=step0) || step0;
  const lo = Math.floor(min/step)*step, hi = Math.ceil(max/step)*step, out=[];
  for(let v=lo; v<=hi+step*1e-6; v+=step) out.push(+v.toFixed(10));
  return out;
}
function fmtTick(v){ const a=Math.abs(v); if(a>=10000) return (v/1000).toFixed(0)+'k'; if(a>=100||v===0) return v.toFixed(0); if(a>=1) return (+v.toFixed(1)).toString(); return (+v.toPrecision(2)).toString(); }
function drawChart(canvas, o){
  const dpr = Math.min(2, window.devicePixelRatio||1), W = canvas.clientWidth, H = canvas.clientHeight;
  if(!W||!H) return;
  canvas.width = W*dpr; canvas.height = H*dpr;
  const c = canvas.getContext('2d'); c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,W,H);
  const ink = css('--ink'), muted = css('--muted'), line = css('--line'), bg = css('--panel');
  const m = {l:52, r:o.y2?52:16, t:10, b:34};
  const pw = W-m.l-m.r, ph = H-m.t-m.b;
  const all = (ax)=>o.series.filter(s=>(s.axis||'y')===ax).flatMap(s=>s.pts).filter(p=>p[1]!=null&&isFinite(p[1]));
  const xs = o.series.flatMap(s=>s.pts.map(p=>p[0]));
  const xmin = o.x.min ?? Math.min(...xs), xmax = o.x.max ?? Math.max(...xs);
  const rng = (ax, spec)=>{ const ys = all(ax).map(p=>p[1]).concat((o.hlines||[]).filter(h=>(h.axis||'y')===ax).map(h=>h.y)); let lo = spec.min ?? Math.min(...ys), hi = spec.max ?? Math.max(...ys); if(!isFinite(lo)){lo=0;hi=1} if(lo===hi){hi=lo+1} return nice(lo,hi,4); };
  const yt = rng('y', o.y), y2t = o.y2 ? rng('y2', o.y2) : null, xt = nice(xmin, xmax, Math.max(3, Math.floor(pw/90)));
  const X = v => m.l + (v-xt[0])/(xt[xt.length-1]-xt[0]||1)*pw;
  const Y = (v,t=yt) => m.t + ph - (v-t[0])/(t[t.length-1]-t[0]||1)*ph;
  c.font = '12px Inter, system-ui, sans-serif'; c.lineWidth = 1;
  c.strokeStyle = line; c.fillStyle = muted; c.textAlign='right'; c.textBaseline='middle';
  yt.forEach(v=>{ c.beginPath(); c.moveTo(m.l, Y(v)+.5); c.lineTo(m.l+pw, Y(v)+.5); c.stroke(); c.fillText(fmtTick(v), m.l-6, Y(v)); });
  if(y2t){ c.textAlign='left'; y2t.forEach(v=>c.fillText(fmtTick(v), m.l+pw+6, Y(v,y2t))); }
  c.textAlign='center'; c.textBaseline='top';
  const step = xt.length>8 ? 2 : 1;
  xt.forEach((v,i)=>{ if(i%step===0) c.fillText(fmtTick(v), X(v), m.t+ph+6); });
  c.fillStyle = muted; c.textAlign='right'; c.fillText(o.x.label||'', m.l+pw, m.t+ph+20);
  (o.bands||[]).forEach(b=>{ c.fillStyle=b.color; c.fillRect(m.l, Y(b.hi), pw, Y(b.lo)-Y(b.hi)); });
  (o.hlines||[]).forEach(h=>{ const t=(h.axis==='y2')?y2t:yt; c.strokeStyle=h.color; c.setLineDash(h.dash||[5,4]); c.beginPath(); c.moveTo(m.l,Y(h.y,t)); c.lineTo(m.l+pw,Y(h.y,t)); c.stroke(); c.setLineDash([]); if(h.label){ c.fillStyle=h.color; c.textAlign='left'; c.textBaseline='bottom'; c.fillText(h.label, m.l+6, Y(h.y,t)-3);} });
  o.series.forEach(s=>{
    const t = (s.axis==='y2')?y2t:yt; c.strokeStyle = s.color; c.lineWidth = s.width||2; c.setLineDash(s.dash||[]);
    c.beginPath(); let pen=false;
    s.pts.forEach(p=>{ if(p[1]==null||!isFinite(p[1])||p[1]>t[t.length-1]*1.02){pen=false;return;} const px=X(p[0]), py=Y(p[1],t); pen?c.lineTo(px,py):c.moveTo(px,py); pen=true; });
    c.stroke(); c.setLineDash([]);
  });
  (o.markers||[]).forEach(mk=>{ const t=(mk.axis==='y2')?y2t:yt; if(mk.y==null||!isFinite(mk.y)) return; const px=X(mk.x), py=Y(Math.min(mk.y,t[t.length-1]),t);
    c.fillStyle=mk.color; c.strokeStyle=bg; c.lineWidth=2; c.beginPath(); c.arc(px,py,mk.r||5,0,7); c.fill(); c.stroke();
    if(mk.label){ c.font='600 12px Inter, sans-serif'; c.textBaseline='bottom'; c.textAlign = px > m.l+pw*0.7 ? 'right':'left'; c.lineWidth=4; c.strokeStyle=bg; const lx = px + (c.textAlign==='right'?-8:8); c.strokeText(mk.label, lx, py-6); c.fillStyle=mk.color; c.fillText(mk.label, lx, py-6); c.font='12px Inter, sans-serif'; } });
  // legend
  let lx = m.l+8; c.textBaseline='top'; c.textAlign='left';
  o.series.filter(s=>s.name).forEach(s=>{ c.fillStyle=s.color; c.fillRect(lx, m.t+4, 14, 3); c.fillStyle=ink; c.fillText(s.name, lx+18, m.t-2); lx += c.measureText(s.name).width + 34; });
}

/* ───────── shared 3D helpers ───────── */
function seeded(s){ return ()=> (s = s*16807 % 2147483647) / 2147483647; }
function glowTex(inner='rgba(255,240,200,1)', outer='rgba(255,120,20,0)'){
  const cv=document.createElement('canvas'); cv.width=cv.height=128; const c=cv.getContext('2d');
  const g=c.createRadialGradient(64,64,0,64,64,64); g.addColorStop(0,inner); g.addColorStop(.35,'rgba(255,170,60,.7)'); g.addColorStop(1,outer);
  c.fillStyle=g; c.fillRect(0,0,128,128); return new T.CanvasTexture(cv);
}
let earthTexCache=null;
function earthTex(){
  if(earthTexCache) return earthTexCache;
  const cv=document.createElement('canvas'); cv.width=1024; cv.height=512; const c=cv.getContext('2d');
  const g=c.createLinearGradient(0,0,0,512); g.addColorStop(0,'#dfe9f5'); g.addColorStop(.08,'#1d4f91'); g.addColorStop(.5,'#1a5fb0'); g.addColorStop(.92,'#1d4f91'); g.addColorStop(1,'#eef3f8');
  c.fillStyle=g; c.fillRect(0,0,1024,512);
  const r=seeded(7);
  const land=['#3f7d3a','#5d8f3e','#8a7a4a','#6b8c46','#a08b5a'];
  for(let k=0;k<26;k++){ const cx=r()*1024, cy=90+r()*330, n=40+r()*60; c.fillStyle=land[k%land.length];
    for(let i=0;i<n;i++){ c.beginPath(); c.arc(cx+(r()-.5)*170, cy+(r()-.5)*90, 6+r()*26, 0, 7); c.fill(); } }
  c.globalAlpha=.55; c.fillStyle='#fff';
  for(let i=0;i<500;i++){ c.beginPath(); c.ellipse(r()*1024, r()*512, 8+r()*40, 3+r()*8, 0, 0, 7); c.fill(); }
  c.globalAlpha=1;
  earthTexCache = new T.CanvasTexture(cv); return earthTexCache;
}
function makeEarth(R, seg=96){
  const g=new T.Group();
  const m=new T.Mesh(new T.SphereGeometry(R,seg,seg/2), new T.MeshPhongMaterial({map:earthTex(), shininess:12, specular:0x223355}));
  g.add(m);
  const atm=new T.Mesh(new T.SphereGeometry(R*1.025,seg,seg/2), new T.MeshBasicMaterial({color:0x4aa3ff, transparent:true, opacity:.18, side:T.BackSide, blending:T.AdditiveBlending, depthWrite:false}));
  g.add(atm); g.userData.globe=m; return g;
}
function stars(n=1500, R=4000){
  const r=seeded(11), pos=[];
  for(let i=0;i<n;i++){ const u=r()*2-1, th=r()*Math.PI*2, s=Math.sqrt(1-u*u); pos.push(R*s*Math.cos(th), R*u, R*s*Math.sin(th)); }
  const geo=new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos,3));
  return new T.Points(geo, new T.PointsMaterial({color:0xcfd8ff, size:1.6, sizeAttenuation:false}));
}
function line(points, color, opts={}){
  const geo=new T.BufferGeometry().setFromPoints(points);
  const mat = opts.dash ? new T.LineDashedMaterial({color, dashSize:opts.dash, gapSize:opts.dash*.7, transparent:true, opacity:opts.opacity??1}) : new T.LineBasicMaterial({color, transparent:true, opacity:opts.opacity??1});
  const l = opts.loop ? new T.LineLoop(geo, mat) : new T.Line(geo, mat);
  if(opts.dash) l.computeLineDistances();
  return l;
}
function circlePts(r, n=256, y=0){ const p=[]; for(let i=0;i<=n;i++){ const a=i/n*Math.PI*2; p.push(new T.Vector3(r*Math.cos(a), y, r*Math.sin(a))); } return p; }
function disposeTree(o){ o.traverse(x=>{ if(x.geometry) x.geometry.dispose(); if(x.material){ (Array.isArray(x.material)?x.material:[x.material]).forEach(m=>{ if(m.map && m.map!==earthTexCache) m.map.dispose(); m.dispose(); }); } }); }
const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
function sampleTrack(track, tt, keyIdx=0){ // linear interp on rows by column keyIdx
  if(!track.length) return null;
  if(tt<=track[0][keyIdx]) return track[0];
  for(let i=1;i<track.length;i++){ if(track[i][keyIdx]>=tt){ const a=track[i-1], b=track[i], f=(tt-a[keyIdx])/(b[keyIdx]-a[keyIdx]||1); return a.map((v,k)=>typeof v==='number'?lerp(v,b[k],f):v); } }
  return track[track.length-1];
}
function rocketMesh(h1, h2, r=0.6, opts={}){
  const g=new T.Group();
  const white=new T.MeshStandardMaterial({color:0xf2f4f8, roughness:.45, metalness:.1});
  const dark=new T.MeshStandardMaterial({color:0x1b1f2e, roughness:.6});
  const s1=new T.Group(), s2=new T.Group();
  const c1=new T.Mesh(new T.CylinderGeometry(r,r,h1,32), white); c1.position.y=h1/2; s1.add(c1);
  const band=new T.Mesh(new T.CylinderGeometry(r*1.005,r*1.005,h1*0.08,32), dark); band.position.y=h1*0.7; s1.add(band);
  const eng=new T.Mesh(new T.CylinderGeometry(r*.35,r*.6,r*.8,24,1,true), new T.MeshStandardMaterial({color:0x444a5a,metalness:.7,roughness:.35,side:T.DoubleSide})); eng.position.y=-r*.4; s1.add(eng);
  for(let k=0;k<4;k++){ const fin=new T.Mesh(new T.BoxGeometry(0.06, r*1.4, r*1.0), dark); fin.position.set(Math.cos(k*Math.PI/2)*(r+0.3),r*.7,Math.sin(k*Math.PI/2)*(r+0.3)); fin.rotation.y=-k*Math.PI/2; s1.add(fin); }
  const inter=new T.Mesh(new T.CylinderGeometry(r,r,0.5,32), dark); inter.position.y=h1+0.25; s1.add(inter);
  const c2=new T.Mesh(new T.CylinderGeometry(r,r,h2,32), white); c2.position.y=h2/2; s2.add(c2);
  const b2=new T.Mesh(new T.CylinderGeometry(r*1.005,r*1.005,h2*0.06,32), dark); b2.position.y=h2*0.3; s2.add(b2);
  const fair=new T.Mesh(new T.ConeGeometry(r,1.8*r+0.6,32), white); fair.position.y=h2+(1.8*r+0.6)/2; s2.add(fair);
  const eng2=new T.Mesh(new T.CylinderGeometry(r*.2,r*.5,r*.9,24,1,true), new T.MeshStandardMaterial({color:0x8a6a3a,metalness:.8,roughness:.3,side:T.DoubleSide})); eng2.position.y=-r*.45; s2.add(eng2);
  s2.position.y=h1+0.5;
  g.add(s1); g.add(s2); g.userData={s1,s2,h1,h2,r};
  return g;
}
function flame(len=4, r=0.55, color=0xffa030){
  const g=new T.Group();
  const outer=new T.Mesh(new T.ConeGeometry(r, len, 24, 1, true), new T.MeshBasicMaterial({color, transparent:true, opacity:.55, blending:T.AdditiveBlending, depthWrite:false, side:T.DoubleSide}));
  outer.rotation.x=Math.PI; outer.position.y=-len/2; g.add(outer);
  const inner=new T.Mesh(new T.ConeGeometry(r*.55, len*.6, 20, 1, true), new T.MeshBasicMaterial({color:0xfff1c8, transparent:true, opacity:.9, blending:T.AdditiveBlending, depthWrite:false}));
  inner.rotation.x=Math.PI; inner.position.y=-len*.3; g.add(inner);
  const sp=new T.Sprite(new T.SpriteMaterial({map:glowTex(), blending:T.AdditiveBlending, depthWrite:false, transparent:true})); sp.scale.set(r*6,r*6,1); sp.position.y=-r*.5; g.add(sp);
  return g;
}

/* ───────── mount ───────── */
function mount(stageEl, pid){
  const canvas=document.createElement('canvas'); canvas.className='gl'; stageEl.appendChild(canvas);
  const hud=document.createElement('div'); hud.className='hud'; stageEl.appendChild(hud);
  const tip=document.createElement('div'); tip.className='hint3d'; tip.textContent='Drag to orbit · scroll or pinch to zoom'; stageEl.appendChild(tip);
  let renderer;
  try{ if(!T||!T.WebGLRenderer) throw new Error('no three'); renderer=new T.WebGLRenderer({canvas, antialias:true, alpha:false}); }
  catch(e){ hud.innerHTML='<b>3D view unavailable on this device.</b> Results and charts still work.'; return {update(){},play(){},dispose(){canvas.remove();hud.remove();tip.remove();}, hud}; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio||1));
  renderer.outputEncoding = T.sRGBEncoding;
  const scene=new T.Scene(); scene.background=new T.Color(0x000000);
  const camera=new T.PerspectiveCamera(45, 1, 0.05, 50000);
  const controls=new T.OrbitControls(camera, canvas); controls.enableDamping=true; controls.dampingFactor=.08;
  scene.add(new T.HemisphereLight(0xcfe0ff, 0x1a1f33, .55));
  const sun=new T.DirectionalLight(0xffffff, 1.05); sun.position.set(300,200,400); scene.add(sun);
  const ctx={scene,camera,controls,renderer,hud,sun,stageEl};
  const sim = BUILDERS[pid](ctx);
  let raf=0, last=performance.now(), alive=true;
  const resize=()=>{ const w=stageEl.clientWidth, h=stageEl.clientHeight; if(!w||!h) return; renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); };
  const ro=new ResizeObserver(resize); ro.observe(stageEl); resize();
  const loop=(now)=>{ if(!alive) return; const dt=Math.min(.05,(now-last)/1000); last=now; sim.frame && sim.frame(dt, now/1000); controls.update(); renderer.render(scene,camera); raf=requestAnimationFrame(loop); };
  raf=requestAnimationFrame(loop);
  return {
    hud,
    update:(d,p)=>sim.update(d,p),
    play:()=>sim.play && sim.play(),
    scrub:(v)=>sim.scrub && sim.scrub(v),
    toggleN:(v)=>sim.toggleN && sim.toggleN(v),
    dispose(){ alive=false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); disposeTree(scene); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss(); canvas.remove(); hud.remove(); tip.remove(); }
  };
}

const setHud=(hud, rows)=>{ hud.innerHTML = rows.map(([k,v])=>`<div>${k} <b>${v}</b></div>`).join(''); };

/* ───────── builders ───────── */
const BUILDERS = {
/* SPACE SHUTTLE RE-ENTRY: flight path from the student's integration, force arrows to scale */
shuttle(ctx){
  const {scene,camera,controls,hud}=ctx;
  const XS=0.1, YS=2.0;                       // 1 unit = 10 km downrange; altitude exaggerated 20x
  scene.background=new T.Color(0x02030a);
  ctx.sun.position.set(-200,400,300);
  scene.add(stars(1800,3000));
  // ground: dark curved-looking plane with a thin atmosphere glow band
  const ground=new T.Mesh(new T.PlaneGeometry(1400,900), new T.MeshStandardMaterial({color:0x14213b, roughness:1}));
  ground.rotation.x=-Math.PI/2; ground.position.set(240,-0.5,0); scene.add(ground);
  const grid=new T.GridHelper(1400,70,0x2a3a60,0x1c2846); grid.position.set(240,0,0); scene.add(grid);
  const sky=new T.Mesh(new T.PlaneGeometry(1400,180), new T.MeshBasicMaterial({color:0x2a6fd6, transparent:true, opacity:.10, side:T.DoubleSide, depthWrite:false}));
  sky.position.set(240,90,-160); scene.add(sky);
  // runway marker
  const rw=new T.Mesh(new T.BoxGeometry(14,.3,2.2), new T.MeshStandardMaterial({color:0x888888})); scene.add(rw);
  // shuttle model (built along +x, belly down)
  const ship=new T.Group(), body=new T.Group(); ship.add(body);
  const white=new T.MeshStandardMaterial({color:0xf2f2f2, roughness:.5}), black=new T.MeshStandardMaterial({color:0x151515, roughness:.8}), rcc=new T.MeshStandardMaterial({color:0x3c3c40, roughness:.6});
  const fus=new T.Mesh(new T.CylinderGeometry(1.1,1.1,9,20), white); fus.rotation.z=Math.PI/2; body.add(fus);
  const nose=new T.Mesh(new T.SphereGeometry(1.1,20,12,0,Math.PI*2,0,Math.PI/2), rcc); nose.rotation.z=-Math.PI/2; nose.position.x=4.5; nose.scale.set(1,1.6,1); body.add(nose);
  const wingShape=new T.Shape(); wingShape.moveTo(2.5,0); wingShape.lineTo(-4.2,6.2); wingShape.lineTo(-4.6,6.2); wingShape.lineTo(-4.6,-6.2); wingShape.lineTo(-4.2,-6.2); wingShape.lineTo(2.5,0);
  const wing=new T.Mesh(new T.ExtrudeGeometry(wingShape,{depth:.25,bevelEnabled:false}), white); wing.rotation.x=Math.PI/2; wing.position.y=-.6; body.add(wing);
  const belly=new T.Mesh(new T.ExtrudeGeometry(wingShape,{depth:.08,bevelEnabled:false}), black); belly.rotation.x=Math.PI/2; belly.position.y=-.86; belly.scale.set(1.01,1.01,1); body.add(belly);
  const fusBelly=new T.Mesh(new T.BoxGeometry(9,.2,2.0), black); fusBelly.position.y=-1.0; body.add(fusBelly);
  const finShape=new T.Shape(); finShape.moveTo(-1.5,0); finShape.lineTo(-4.6,4); finShape.lineTo(-5.4,4); finShape.lineTo(-4.8,0); finShape.lineTo(-1.5,0);
  const fin=new T.Mesh(new T.ExtrudeGeometry(finShape,{depth:.2,bevelEnabled:false}), white); fin.position.set(0,.9,-.1); body.add(fin);
  body.rotation.z=40*Math.PI/180;              // 40 degree angle of attack relative to the velocity
  const glow=new T.Sprite(new T.SpriteMaterial({map:glowTex('rgba(255,250,235,1)','rgba(255,60,0,0)'), blending:T.AdditiveBlending, transparent:true, depthWrite:false}));
  glow.position.set(.5,-1.6,0); ship.add(glow);
  ship.scale.setScalar(1.3); scene.add(ship);
  // force arrows (world space, not scaled with ship)
  const mk=(c)=>{ const a=new T.ArrowHelper(new T.Vector3(1,0,0), new T.Vector3(), 10, c, 3, 1.6); scene.add(a); return a; };
  const aDrag=mk(0xff3b42), aLift=mk(0xffffff), aW=mk(0x8fa0bf), aN=mk(0xffb020);
  aN.line.material.transparent=true; aN.line.material.opacity=.55;
  let pts=[], curve=null, path=null, data=null, u=1, anim=null, showN=true;
  const FS=24/1e6;                             // 1 MN of force -> 24 units of arrow
  const at=(arr,s)=>{ const n=arr.length-1, x=s*n, i=Math.min(n-1,Math.floor(x)), f=x-i; return arr[i]+(arr[i+1]-arr[i])*f; };
  function place(s){
    if(!curve) return;
    const p=curve.getPoint(s), t=curve.getTangent(Math.min(.999,Math.max(.001,s))).normalize();
    ship.position.copy(p);
    const ang=Math.atan2(t.y, t.x); ship.rotation.set(0,0,ang);
    const k=Math.max(0,Math.min(1,s));
    const D=at(data.drag,k), L=at(data.lift,k), W=at(data.weight,k), q=at(data.heat,k);
    const back=t.clone().negate(), up=new T.Vector3(-t.y,t.x,0).normalize();
    aDrag.position.copy(p); aDrag.setDirection(back); aDrag.setLength(Math.max(.1,D*FS),3,1.6);
    aLift.position.copy(p); aLift.setDirection(up); aLift.setLength(Math.max(.1,L*FS),3,1.6);
    aW.position.copy(p); aW.setDirection(new T.Vector3(0,-1,0)); aW.setLength(W*FS,3,1.6);
    const Nv=back.clone().multiplyScalar(D).add(up.clone().multiplyScalar(L)); const Nm=Nv.length();
    aN.visible=showN && Nm>1; if(Nm>1){ aN.position.copy(p); aN.setDirection(Nv.normalize()); aN.setLength(Nm*FS,3,1.6); }
    const qs=q/5.3e5; glow.visible=qs>.02; const gs=3+qs*9; glow.scale.set(gs,gs,1); glow.material.opacity=Math.min(.85,qs);
    const os=document.getElementById('o_s'); if(os) os.textContent=(at(data.alt,k)/1000).toFixed(0)+' km';
    setHud(hud,[['Altitude', (at(data.alt,k)/1000).toFixed(1)+' km'],['Speed', Math.round(at(data.v,k)).toLocaleString()+' m/s'],['Drag', (D/1e6).toFixed(2)+' MN'],['Lift', (L/1e6).toFixed(2)+' MN'],['Weight', (W/1e6).toFixed(2)+' MN'],['Felt g-load', at(data.felt,k).toFixed(2)+' g'],['Heating', (q/1000).toFixed(0)+' kW/m²']]);
  }
  return {
    update(d0, prm){
      const d=JSON.parse(JSON.stringify(d0)); data=d;
      pts=d.alt.map((h,i)=>new T.Vector3(d.range_km[i]*XS, h/1000*YS, 0));
      const total=d.range_km[d.range_km.length-1];
      pts.push(new T.Vector3(Math.max(total,4890)*XS + 4, 0.4, 0));   // glide to the runway
      ['drag','lift','weight','heat','alt','v','felt'].forEach(k=>{ data[k]=data[k].concat([k==='alt'?0:(k==='weight'?d.weight[d.weight.length-1]:0)]); });
      data.felt[data.felt.length-1]=1.0; data.v[data.v.length-1]=100;
      rw.position.set(pts[pts.length-1].x+4,0.2,0);
      curve=new T.CatmullRomCurve3(pts, false, 'centripetal');
      if(path){ scene.remove(path); disposeTree(path); }
      const cp=curve.getPoints(300), cols=[];
      const g=new T.BufferGeometry().setFromPoints(cp);
      cp.forEach((_,i)=>{ const s=i/300, q=at(data.heat,s)/5.3e5; cols.push(1, 1-q*0.75, 1-q*0.85); });
      g.setAttribute('color', new T.Float32BufferAttribute(cols,3));
      path=new T.Line(g, new T.LineBasicMaterial({vertexColors:true})); scene.add(path);
      u = prm && prm.s!=null ? prm.s : 0; place(u);
      controls.target.copy(ship.position); camera.position.copy(ship.position).add(new T.Vector3(-30,16,60));
    },
    scrub(s){ anim=null; u=s; place(u); },
    toggleN(v){ showN=v; place(u); },
    play(){ if(curve){ anim={t:0}; } },
    frame(dt,t){
      if(anim){ anim.t+=dt; u=Math.min(1,anim.t/14); place(u); if(u>=1) anim=null; const el=document.getElementById('c_s'); if(el) el.value=Math.round(u*1000); }
      if(glow.visible) glow.material.rotation+=dt*.5;
      const want=ship.position.clone().add(new T.Vector3(-30,16,60));
      controls.target.lerp(ship.position,.12); camera.position.lerp(want, anim?.05:.0);
    }
  };
},
};
window.SIMS = { mount, drawChart, color: css };
})();
