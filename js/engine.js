/* =====================================================================
   Particle Router - shared engine (used by the game and the level editor)
   1. constants, part registry, art     4. simulation
   2. geometry and handles              5. drawing, goal icons
   3. level state, shared panel controls
   Pages that load this must define: targetView(), fitCanvas(), view, dpr,
   rebuildProps() and onFinish(kind,text).
   ===================================================================== */
/* ---------- 1. constants and part registry ---------- */
const cv=document.getElementById('cv'),ctx=cv.getContext('2d');
const $=id=>document.getElementById(id);
const W=960,H=600;
const MASS={e:1,p:6,n:7,g:0},Q={e:-1,p:1,n:0,g:0}; // g = photon (light): no mass, no charge
const COL={e:'#4fc3f7',p:'#ff6b6b',n:'#9be15d',g:'#ffffff'};
const SYM={e:'e⁻',p:'p⁺',n:'n⁰'};
/* nuclide notation  A over Z, then the symbol:  electron 0/-1 e, proton 1/1 p, neutron 1/0 n, neutrino 0/0 nu */
const NUC={e:['0','−1','e'],p:['1','1','p'],n:['1','0','n'],nu:['0','0','ν'],g:['0','0','γ']};
function nucHTML(k){const[A,Z,x]=NUC[k];return`<span class="nuc"><span class="az"><span>${A}</span><span>${Z}</span></span>${x}</span>`}
/* fill {e} {p} {n} {nu} placeholders in level text with notation */
const withNuc=t=>t.replace(/\{(e|p|n|nu)\}/g,(_,k)=>nucHTML(k));
/* canvas: draw a run of text pieces; a piece {k:'e'} is drawn in notation. y is the vertical middle. */
function richWidth(parts,size,bold){return drawRich(parts,0,0,size,'left',bold,true)}
function drawRich(parts,x,y,size,align='center',bold=false,measureOnly=false){
  const big=`${bold?'bold ':''}${size}px sans-serif`,small=`${bold?'bold ':''}${Math.round(size*.6)}px sans-serif`;
  const pieces=parts.map(pt=>{
    if(typeof pt==='string'){ctx.font=big;return{t:pt,w:ctx.measureText(pt).width}}
    const[A,Z,X]=NUC[pt.k];ctx.font=small;const wa=Math.max(ctx.measureText(A).width,ctx.measureText(Z).width);
    ctx.font=big;const wx=ctx.measureText(X).width;return{A,Z,X,wa,w:wa+1+wx};
  });
  const tot=pieces.reduce((a,b)=>a+b.w,0);if(measureOnly)return tot;
  let cx=align==='center'?x-tot/2:align==='right'?x-tot:x;
  ctx.textBaseline='middle';
  for(const pc of pieces){
    if(pc.t!==undefined){ctx.font=big;ctx.textAlign='left';ctx.fillText(pc.t,cx,y)}
    else{
      ctx.font=small;ctx.textAlign='right';ctx.fillText(pc.A,cx+pc.wa,y-size*.36);ctx.fillText(pc.Z,cx+pc.wa,y+size*.40);
      ctx.font=big;ctx.textAlign='left';ctx.fillText(pc.X,cx+pc.wa+1,y);
    }
    cx+=pc.w;
  }
  return tot;
}
const MU=MASS.p*MASS.e/(MASS.p+MASS.e); // reduced mass for p + e
const PHYS={
  B:12,E:300,CATH:300,                    // field strength constants
  ION:600000,ION_DRAG:1.3,ION_EPS:10,     // ion trap: Coulomb constant, energy loss, softening length
  GAP:100,PLATE:8,                        // capacitor geometry (fixed gap, plate thickness)
  PHOTON_V:600,CARRIER_R:9,DRIFT:22,     // light speed (visual), carrier marker radius, carrier drift speed in a solar cell
  KE_EV:45000,                            // THE speed-to-energy constant: kinetic energy in eV = (1/2) m v^2 / KE_EV  (an electron at 300 px/s has 1 eV)
  HC:1240,                                // h c in eV*nm: a photon of energy E (eV) has wavelength 1240/E nm
  H_EVS:4.136e-15,                        // Planck constant in eV*s (for threshold frequency f0 = phi / h)
  WALL_V0:50,                             // default wall height (eV): high, so an ordinary wall never lets anything through
  BAR_L0:25,                              // wall tunnelling: decay length L = BAR_L0 * sqrt(m_e/m) / sqrt(V0 - E_n)  (px, eV). Electron 200 px/s, V0 4 eV: L = 13 px
  CH_VMIN:30,                             // orbit chamber: drag switches off below this speed (px/s)
  DECAY_U:100,                            // decay region: electron speed in the neutron's own frame (px/s), always thrown out at 90 deg,
                                          //   so its bend is atan(u / v): 21.8 deg at the reference 250 px/s, 33.7 deg at 150, 14.0 deg at 400
  DECAY_REF_V:250,                        // reference neutron speed used for the preview when no neutron reaches the region
  DECAY_RECOIL:0                          // optional EXAGGERATED proton recoil = this x the electron's sideways speed (0 = off; try 0.1 to see it)
};
/* every part type in one place: name, shape, colours and default per-part settings */
const PART={
  B:{name:'B-field',circ:true,col:'#9a76ff',fill:'rgba(150,110,255,.16)',def:{r:70,s:1,dir:1}},
  E:{name:'E-field',col:'#ffd65a',def:{w:160,h:PHYS.GAP+2*PHYS.PLATE,s:1,pol:1}},
  C:{name:'Cathode',col:'#ff9646',fill:'rgba(0,0,0,0)',def:{w:120,h:80,s:1}},
  A:{name:'Anode',col:'#ff5fb0',fill:'rgba(0,0,0,0)',def:{w:120,h:80,s:1}},
  T:{name:'Ion trap',circ:true,col:'#4fc88a',fill:'rgba(80,200,120,.16)',def:{r:60,s:1}},
  V:{name:'Converter',col:'#3cc8c8',fill:'rgba(60,200,200,.22)',def:{w:24,h:140,target:'p'}},
  R:{name:'Solar cell',circ:true,col:'#7fa8ff',fill:'rgba(20,30,60,.45)',def:{r:70,every:0.5,bring:3,gap:2.0}},
  D:{name:'Decay region',circ:true,col:'#9be15d',fill:'rgba(155,225,93,.08)',def:{r:60,side:1}},
  L:{name:'Ideal LED',circ:true,col:'#ffcf5a',fill:'rgba(255,207,90,.07)',def:{r:18,gap:2.0}}, // r: the small region an electron must enter
  P:{name:'Photo plate',col:'#c9d1db',fill:'rgba(201,209,219,.28)',def:{w:22,h:140,mat:'zn',wf:3.0}},
  W:{name:'Wall',col:'#6b7587',fill:'#3b4250',def:{v0:50},minW:4,minH:4}, // v0: barrier height for tunnelling (eV)
  /* mission objects: drawn on the board and edited in the editor, never placed by the player */
  reach:{name:'Goal',circ:true,col:'#ffd65a',def:{r:30,need:'p'}},
  detect_light:{name:'Light detector',col:'#ffffff',def:{w:36,h:120,min:450,max:550}},
  orbit:{name:'Orbit chamber',circ:true,col:'#9a76ff',def:{r:90,need:'e',turns:3,gamma:0.15}},
  light_led:{name:'Light an LED',def:{}}
};
/* one-line tooltips for students */
const TIP={
  B:'Bends charged particles; neutrons go straight.',E:'Pushes charged particles towards the opposite plate.',
  C:'Negative rings: speed up protons, slow electrons.',A:'Positive rings: speed up electrons, slow protons.',
  T:'Traps slow electrons, pushes protons away.',V:'Fictional part: switches the particle type.',
  D:'A neutron splits into a proton and an electron, somewhere along its path inside.',R:'Keeps making electron-hole pairs that drift around.',
  L:'Ideal LED: an electron that enters switches it on. Ideal means no energy is lost as heat, so the glow colour depends on band gap + the electron\u2019s kinetic energy: a faster electron gives bluer light. The LED shows light; it does not send a beam.',
  P:'Light below the threshold frequency ejects nothing, however bright. Above it, the extra energy becomes the electron\u2019s speed.',
  W:'Tiny particles also behave like waves, and waves can leak through a thin wall.'
};
/* metals for the photo plate: work function phi in eV */
const METALS={cs:{name:'Caesium',wf:2.1},na:{name:'Sodium',wf:2.3},zn:{name:'Zinc',wf:4.3},custom:{name:'Custom',wf:null}};
const plateWF=it=>it.mat==='custom'?it.wf:(METALS[it.mat]||METALS.zn).wf;
const PALETTE=['B','E','C','A','T','V','D','R','L','P'];
const MINS=24,MAXS=420;
/* art from assets/ (made by assets/gen_assets.py). If a file is missing the game falls back to the code-drawn look. */
const ICON={B:'b-field',E:'e-field',C:'cathode',A:'anode',T:'ion-trap',V:'converter',D:'decay-region',R:'recombination-zone',L:'led',P:'photo-plate',W:'wall',
  reach:'goal',detect_light:'detector',orbit:'chamber',light_led:'led'};
/* asset version: bump it whenever art changes, so browsers fetch the new files instead of an old cached copy */
const ASSET_V='2026-12-01-1000';
/* ----- levels.json opened straight from the computer (HTML files double-clicked, no server) -----
   Browsers don't let a double-clicked page read other files on its own, so the first time you pick levels.json.
   In Chrome and Edge the page remembers that choice (stored in this browser only), and the editor can save
   straight back into the same file. The game and the editor share the remembered file. */
const LevelFile={
  supported:!!window.showOpenFilePicker,
  local:location.protocol==='file:',
  _db(){return new Promise((ok,no)=>{const r=indexedDB.open('particle-router',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})},
  async remembered(){try{const db=await this._db();return await new Promise(ok=>{const q=db.transaction('files').objectStore('files').get('levels');q.onsuccess=()=>ok(q.result||null);q.onerror=()=>ok(null)})}catch(e){return null}},
  async remember(h){try{const db=await this._db();db.transaction('files','readwrite').objectStore('files').put(h,'levels')}catch(e){}},
  /* ask for access (needs a click); true when allowed */
  async allow(h,write){const mode={mode:write?'readwrite':'read'};try{if(await h.queryPermission(mode)==='granted')return true;return await h.requestPermission(mode)==='granted'}catch(e){return false}},
  async read(h){return JSON.parse(await (await h.getFile()).text())},
  async pick(){const[h]=await showOpenFilePicker({types:[{description:'Particle Router levels',accept:{'application/json':['.json']}}]});await this.remember(h);return h}
};
const asset=path=>path+'?v='+ASSET_V;
const IMG={};
function loadImg(k,src){const i=new Image();i.src=asset(src);IMG[k]=i}
loadImg('bg','assets/background.svg');loadImg('goal','assets/parts/goal.svg');
for(const k in ICON)loadImg('icon-'+k,`assets/parts/${ICON[k]}.svg`);loadImg('icon-src','assets/parts/source.svg');
loadImg('e','assets/particles/electron.svg');loadImg('p','assets/particles/proton.svg');loadImg('n','assets/particles/neutron.svg');
const ready=k=>IMG[k]&&IMG[k].complete&&IMG[k].naturalWidth>0;
const isCirc=it=>!!PART[it.type].circ;

/* ---------- 3. level state ---------- */
let LEVELS=[]; // filled from levels.json
let L=-1,level=null,items=[],layouts={},sel=null,selSrc=false,sim=null,running=false,speedMul=1,drag=null,SEED=20260;
const solved=new Set();

function limit(t){return level.sandbox?Infinity:(level.limits[t]||0)}
function used(t){return items.filter(x=>x.type===t&&!x.fixed).length}
function clone(o){return JSON.parse(JSON.stringify(o))}
/* ---------- missions: a list of objectives per level ----------
   reach        - a particle of the given type reaches the goal circle
   light_led    - an electron enters an Ideal LED, which glows
   detect_light - a photon with a wavelength inside [min, max] nm hits the detector
   orbit        - a particle of the given type turns `turns` full circles inside the chamber
   Old levels have a single `goal`: it becomes one "reach" objective when loaded (the file is not changed). */
const OBJ_TYPES=['reach','light_led','detect_light','orbit'];
const hasArea=o=>o.type!=='light_led';
function normMissions(l){
  if(!Array.isArray(l.missions))l.missions=l.goal?[Object.assign({type:'reach'},clone(l.goal))]:[];
  l.missions=l.missions.filter(o=>OBJ_TYPES.includes(o.type)).map(o=>Object.assign({ang:0},clone(PART[o.type].def),o));
  l.goal=l.missions.find(o=>o.type==='reach')||null; // first goal, for code that needs one
  return l;
}
function objLabel(o){
  if(o.type==='reach')return o.need==='any'?'Get any particle or light to the goal':'Get '+({e:'an electron',p:'a proton',n:'a neutron'})[o.need]+' to the goal'+(o.minSpeed?` (speed \u2265 ${o.minSpeed})`:'');
  if(o.type==='light_led')return o.min!=null&&o.max!=null?`Make an LED glow between ${o.min} and ${o.max} nm`:'Light up an LED with an electron';
  if(o.type==='detect_light')return`Detect light between ${o.min} and ${o.max} nm`;
  if(o.type==='orbit')return`Make ${({e:'an electron',p:'a proton',n:'a neutron'})[o.need]} circle ${o.turns} times in the chamber`;
  return o.type;
}

/* ---------- 2. geometry and handles ---------- */
const frameAng=it=>isCirc(it)?0:it.ang;
function dims(it){return isCirc(it)?[2*it.r,2*it.r]:[it.w,it.h]}
function setDims(it,w,h){if(isCirc(it))it.r=w/2;else{it.w=w;it.h=h}}
function toLocal(g,x,y){const dx=x-g.x,dy=y-g.y,c=Math.cos(-g.ang),s=Math.sin(-g.ang);return[dx*c-dy*s,dx*s+dy*c]}
function inside(it,x,y){
  if(isCirc(it))return Math.hypot(x-it.x,y-it.y)<it.r;
  const[lx,ly]=toLocal(it,x,y);return Math.abs(lx)<=it.w/2&&Math.abs(ly)<=it.h/2;
}
function handles(it){
  const[w,h]=dims(it),a=frameAng(it),c=Math.cos(a),s=Math.sin(a),out=[];
  const P=(lx,ly)=>({x:it.x+lx*c-ly*s,y:it.y+lx*s+ly*c});
  for(const hy of[-1,0,1])for(const hx of[-1,0,1]){
    if(!hx&&!hy)continue;
    if(it.type==='V')continue; // converter: fixed size, rotate only
    if(it.type==='E'&&(hy||!hx))continue; // capacitor: only the length can change
    out.push(Object.assign({kind:'size',hx,hy},P(hx*w/2,hy*h/2)));
  }
  if(!isCirc(it))out.push(Object.assign({kind:'rot'},P(0,-h/2-34)));
  return out;
}
function hitHandle(m){
  if(!sel||sel.fixed||sim)return null;
  const hs=handles(sel);
  for(let i=hs.length-1;i>=0;i--)if(Math.hypot(hs[i].x-m.x,hs[i].y-m.y)<10)return hs[i];
  return null;
}
function cursorFor(it,h){
  if(h.kind==='rot')return'grab';
  const a=Math.atan2(h.hy,h.hx)+frameAng(it);
  const d=(((a*180/Math.PI)%180)+180)%180;
  return['ew-resize','nwse-resize','ns-resize','nesw-resize'][Math.round(d/45)%4];
}
/* anchored resize: the handle opposite the dragged one stays fixed, like Word/Canva */
function resizeDrag(it,hd,m,st){
  const[lx,ly]=toLocal(st,m.x,m.y),hx=hd.hx,hy=hd.hy;
  const ax=-hx*st.w/2,ay=-hy*st.h/2;
  let nw=hx?hx*(lx-ax):st.w,nh=hy?hy*(ly-ay):st.h;
  if(isCirc(it)){
    const s=hx&&hy?Math.max(nw,nh):(hx?nw:nh);nw=nh=s;
  }else if(hx&&hy){
    const k=Math.max(nw/st.w,nh/st.h);nw=st.w*k;nh=st.h*k;
  }
  nw=Math.max(PART[it.type].minW||MINS,Math.min(MAXS,nw));nh=Math.max(PART[it.type].minH||MINS,Math.min(MAXS,nh)); // walls may be very thin
  if(isCirc(it))nh=nw;
  const cx=hx?ax+hx*nw/2:0,cy=hy?ay+hy*nh/2:0;
  const c=Math.cos(st.ang),s=Math.sin(st.ang);
  it.x=st.x+cx*c-cy*s;it.y=st.y+cx*s+cy*c;
  setDims(it,nw,nh);
}

/* ---------- 3b. shared panel controls (part descriptions and settings widgets) ---------- */
/* which particles each part acts on (shown as icons in the settings panel): e electron, p proton, n neutron, g light */
const AFFECTS={B:'ep',E:'ep',C:'ep',A:'ep',T:'ep',V:'epn',D:'n',L:'e',P:'g',R:'ep',W:'epng'};
const PARTICLE={e:['electron','Electron'],p:['proton','Proton'],n:['neutron','Neutron'],g:['light','Light']};
function affectsHTML(t){
  const a=AFFECTS[t];if(!a)return'';
  return`<div class="aff"><span>Affects</span><div>${[...a].map(k=>`<span class="chip c${k}" title="${PARTICLE[k][1]}"><img src="${asset(`assets/particles/${PARTICLE[k][0]}.svg`)}" alt="${PARTICLE[k][1]}"><small>${PARTICLE[k][1]}</small></span>`).join('')}</div></div>`;
}
const DESC={
  B:'A magnetic field. Charged particles curve inside it without changing speed; neutrons pass straight through.',
  E:'Two charged plates. Charged particles are pushed towards the opposite plate, and touching a plate absorbs them.',
  C:'Cathode rings (negative). They pull positive charge along: protons speed up, electrons slow down. A particle slowed to a stop is caught.',
  A:'Anode rings (positive). They pull negative charge along: electrons speed up, protons slow down. A particle slowed to a stop is caught.',
  T:'A positive ion core. Slow electrons are trapped, protons are pushed away and neutrons ignore it.',
  V:'Fictional part (not real physics): it simply switches the particle to another type. Momentum is kept, so a heavier particle comes out slower.',
  D:'A neutron that enters splits into a proton and an electron. Charge in = charge out: 0 = (+1) + (\u22121). The electron is always thrown out sideways, so it always bends; how much depends only on the neutron\u2019s speed (a faster neutron bends it less). Where it splits is random: any point on the neutron\u2019s path inside the circle is equally likely, so it can split at a different place each run. A smaller circle makes the split point more certain. Protons and electrons pass through.',
  L:'Ideal LED: an electron that enters switches it on. Ideal means no energy is lost as heat, so the glow colour depends on band gap + the electron\u2019s kinetic energy: a faster electron gives bluer light. The LED shows light; it does not send a beam.',
  P:'A metal plate. Light that hits it may knock out an electron (the photoelectric effect). Light below the threshold frequency ejects nothing, however bright. Above it, the extra energy becomes the electron\u2019s speed.',
  reach:'A goal. The mission object is reached when the right kind of particle gets inside.',
  detect_light:'A light detector. It catches light; light inside its colour band counts, other light is just absorbed.',
  orbit:'An orbit chamber. It has a little drag inside. Place a magnetic field over it so the particle circles round: count the turns.',
  R:'A crystal of atoms that keeps making electron–hole pairs, like a solar cell. An electron that meets a hole: both vanish and light comes out. Ideal crystal, no heat lost: light energy = band gap + the electron’s kinetic energy, so a faster electron gives bluer light. A proton that meets an electron absorbs it and becomes a neutron.'
};
function addSlider(box,label,min,max,step,val,fmt,onch){
  const d=document.createElement('label');d.className='sl';
  d.innerHTML=`<span>${label} <b></b></span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}">`;
  const inp=d.querySelector('input'),b=d.querySelector('b');b.textContent=fmt(val);
  inp.oninput=()=>{const v=+inp.value;b.textContent=fmt(v);onch(v)};
  box.appendChild(d);
}
function addBtns(box,opts,cur,onpick){
  const r=document.createElement('div');r.className='row';
  opts.forEach(([v,label])=>{const b=document.createElement('button');b.innerHTML=label;if(v===cur)b.className='on';b.onclick=()=>{onpick(v);rebuildProps()};r.appendChild(b)});
  box.appendChild(r);
}
function strengthSlider(box,it,label){addSlider(box,label,0.2,2.5,0.1,it.s,v=>v.toFixed(1),v=>{it.s=v})}
/* per-part controls: every placed part keeps its own settings */
const PANEL={
  B:(box,it)=>{addBtns(box,[[1,'⊙ out of page'],[-1,'⊗ into page']],it.dir,v=>it.dir=v);strengthSlider(box,it,'Strength')},
  E:(box,it)=>{addBtns(box,[[1,'upper plate +'],[-1,'upper plate −']],it.pol,v=>it.pol=v);strengthSlider(box,it,'Plate charge')},
  C:(box,it)=>strengthSlider(box,it,'Strength'),
  A:(box,it)=>strengthSlider(box,it,'Strength'),
  D:(box,it)=>{
    addBtns(box,[[-1,'electron goes left'],[1,'electron goes right']],it.side||1,v=>it.side=v);
    box.insertAdjacentHTML('beforeend',`<p class="desc">${nucHTML('n')} \u2192 ${nucHTML('p')} + ${nucHTML('e')}<br>Left or right is seen from the neutron, looking where it is going. The electron is thrown out sideways at u = ${PHYS.DECAY_U} px/s (in the neutron's own frame), so it bends by tan\u202f\u03b8 = u / v: about ${(Math.atan(PHYS.DECAY_U/150)*180/Math.PI).toFixed(0)}\u00b0 for a neutron at 150 px/s, ${(Math.atan(PHYS.DECAY_U/250)*180/Math.PI).toFixed(0)}\u00b0 at 250 and ${(Math.atan(PHYS.DECAY_U/400)*180/Math.PI).toFixed(0)}\u00b0 at 400. The proton keeps the neutron's velocity${PHYS.DECAY_RECOIL?', plus a small sideways recoil that is exaggerated so you can see it':''}.</p>`);
  },
  T:(box,it)=>strengthSlider(box,it,'Core charge'),
  V:(box,it)=>addBtns(box,['e','p','n'].map(k=>[k,'\u2192 '+nucHTML(k)]),it.target,v=>it.target=v),
  W:(box,it)=>{
    addSlider(box,'Wall height V\u2080',0.5,PHYS.WALL_V0,0.5,wallV0(it),v=>v>=PHYS.WALL_V0?v.toFixed(0)+' eV (solid)':v.toFixed(1)+' eV',v=>{it.v0=v});
    box.insertAdjacentHTML('beforeend',`<p class="desc">${TIP.W} Thickness t = the wall\u2019s thinner side (${wallAxis(it).t.toFixed(0)} px). A particle tunnels through if t is no more than its leak distance L = ${PHYS.BAR_L0} \u00d7 \u221a(m\u2091/m) / \u221a(V\u2080 \u2212 E) px; otherwise the wall absorbs it. Lower V\u2080 and make the wall thin (a few px) to allow tunnelling; at ${PHYS.WALL_V0} eV it is an ordinary solid wall.</p>`);
  },
  L:(box,it)=>{
    addSlider(box,'Band gap (lowest light energy)',1.5,3.2,0.1,it.gap,v=>v.toFixed(1)+' eV',v=>{it.gap=v});
    box.insertAdjacentHTML('beforeend',`<p class="desc">A resting electron gives ${(PHYS.HC/it.gap).toFixed(0)} nm (${bandName(PHYS.HC/it.gap)}).</p>`);
  },
  P:(box,it)=>{
    addBtns(box,Object.entries(METALS).map(([k,m])=>[k,m.name+(m.wf?` ${m.wf} eV`:'')]),it.mat,v=>{it.mat=v;if(v==='custom'&&!it.wf)it.wf=3});
    if(it.mat==='custom')addSlider(box,'Work function \u03c6',1,6,0.1,it.wf,v=>v.toFixed(1)+' eV',v=>{it.wf=v;rebuildProps()});
    const phi=plateWF(it),f0=phi/PHYS.H_EVS,l0=PHYS.HC/phi;
    box.insertAdjacentHTML('beforeend',`<p class="desc">\u03c6 = ${phi.toFixed(1)} eV<br>threshold frequency f\u2080 = \u03c6 / h = ${sciHz(f0)}<br>threshold wavelength \u03bb\u2080 = 1240 / \u03c6 = ${l0.toFixed(0)} nm<br>Light with a shorter wavelength than \u03bb\u2080 knocks out electrons.</p>`);
  },
  R:(box,it)=>{
    const sl=(label,min,max,step,key,fmt)=>addSlider(box,label,min,max,step,it[key],fmt,v=>{it[key]=v});
    sl('New pair every',0.2,2,0.1,'every',v=>v.toFixed(1)+' s');
    sl('Carriers a particle brings in',1,5,1,'bring',v=>v.toFixed(0));
    sl('Band gap (lowest light energy)',1.5,3.2,0.1,'gap',v=>v.toFixed(1)+' eV');
  }
};

/* settings for mission objects (used by the level editor) */
const OBJPANEL={
  reach:(box,o)=>{
    addBtns(box,[['e',nucHTML('e')],['p',nucHTML('p')],['n',nucHTML('n')],['any','any']],o.need,v=>o.need=v);
    addSlider(box,'Minimum speed',0,600,10,o.minSpeed||0,v=>v?v.toFixed(0)+' px/s':'none',v=>{o.minSpeed=v});
  },
  light_led:(box,o)=>{
    const band=o.min!=null&&o.max!=null;
    addBtns(box,[['none','No colour requirement'],['band','Colour band']],band?'band':'none',v=>{if(v==='band'){o.min=440;o.max=480}else{delete o.min;delete o.max}rebuildProps()});
    if(band){
      addSlider(box,'Shortest wavelength',300,900,5,o.min,v=>v.toFixed(0)+' nm',v=>{o.min=Math.min(v,o.max)});
      addSlider(box,'Longest wavelength',300,900,5,o.max,v=>v.toFixed(0)+' nm',v=>{o.max=Math.max(v,o.min)});
    }
    box.insertAdjacentHTML('beforeend',`<p class="desc">${band?'Done when an electron makes an Ideal LED glow inside this colour band.':'Done when any Ideal LED lights up.'}</p>`);
  },
  detect_light:(box,o)=>{
    addSlider(box,'Shortest wavelength',300,900,5,o.min,v=>v.toFixed(0)+' nm',v=>{o.min=Math.min(v,o.max)});
    addSlider(box,'Longest wavelength',300,900,5,o.max,v=>v.toFixed(0)+' nm',v=>{o.max=Math.max(v,o.min)});
  },
  orbit:(box,o)=>{
    addBtns(box,[['e',nucHTML('e')],['p',nucHTML('p')]],o.need,v=>o.need=v);
    addSlider(box,'Turns needed',1,10,1,o.turns,v=>v.toFixed(0),v=>{o.turns=v});
    addSlider(box,'Drag \u03b3',0,1,0.01,o.gamma,v=>v.toFixed(2)+' /s',v=>{o.gamma=v});
  }
};
/* 1.04e15 -> "1.04 × 10¹⁵ Hz" */
function sciHz(f){const e=Math.floor(Math.log10(f)),sup=String(e).split('').map(d=>'\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079'[+d]).join('');return`${(f/Math.pow(10,e)).toFixed(2)} \u00d7 10${sup} Hz`}
function wavelength(it){return PHYS.HC/it.gap}
/* minimum entry speed for an electron crossing the trap along a diameter to stay free */
function trapThreshold(it){
  const m=MASS.e,R=it.r,e2=PHYS.ION_EPS*PHYS.ION_EPS,phiE=1/Math.sqrt(R*R+e2);
  function escapes(v0){
    let x=-R,v=v0;const dt=0.0005;
    for(let n=0;n<200000&&x<R;n++){
      const r2=x*x+e2,a=-PHYS.ION*it.s*x/(m*Math.pow(r2,1.5))-PHYS.ION_DRAG*v;
      v+=a*dt;x+=v*dt;
      if(v<=0)return false;
      if(0.5*v*v-PHYS.ION*it.s*(1/Math.sqrt(x*x+e2)-phiE)/m<0)return false;
    }
    return x>=R;
  }
  let lo=10,hi=4000;
  if(!escapes(hi))return hi;
  for(let i=0;i<18;i++){const mid=(lo+hi)/2;if(escapes(mid))hi=mid;else lo=mid}
  return hi;
}

/* ---------- 4. simulation ----------
   A run holds a LIST of particles: electrons, protons, neutrons and photons (light).
   Each has a role, used for drawing: "main" particles (the kinds the mission is about) are bright, extras are faded.
   Missions: every objective latches once satisfied; the run is won when all are satisfied.
   It fails on timeout, or when no particles are left while an objective is still open.
   Particles that leave the board are simply removed. Everything is deterministic except where a neutron splits
   inside a decay region, which is random along its path (like real radioactive decay). */
function rngInit(){let a=SEED>>>0;return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function wl2rgb(w){
  if(w<400)return'#d7b8ff'; // ultraviolet: invisible, shown as pale violet
  if(w>750)return'#7a2a2a'; // infrared: invisible, shown as dark red
  let r=0,g=0,b=0;
  if(w<440){r=-(w-440)/40;b=1}else if(w<490){g=(w-440)/50;b=1}else if(w<510){g=1;b=-(w-510)/20}
  else if(w<580){r=(w-510)/70;g=1}else if(w<645){r=1;g=-(w-645)/65}else r=1;
  const c=v=>Math.round(255*Math.min(1,Math.max(0,v)));
  return`rgb(${c(r)},${c(g)},${c(b)})`;
}
/* ideal recombination (no heat lost): light energy = band gap + the electron's kinetic energy */
function keEV(p){return 0.5*MASS[p.type]*(p.vx*p.vx+p.vy*p.vy)/PHYS.KE_EV}
const nmOf=E=>PHYS.HC/E;
const bandName=nm=>nm<400?'ultraviolet':nm>750?'infrared':nm<450?'violet':nm<495?'blue':nm<570?'green':nm<590?'yellow':nm<620?'orange':'red';

let PID=0;
function makeParticle(type,x,y,vx,vy,role){
  return{id:++PID,type,x,y,vx,vy,role,trail:[{x,y,c:COL[type]}],inV:new Set(),inD:new Set(),inL:new Set(),inP:new Set(),inX:new Set(),
    inY:new Map(),turn:new Map(),alive:true,bound:false,boundT:0,carriers:null,inR:new Map()};
}
/* bright (main) if the mission is about this kind of particle; light and other extras are drawn faded */
const roleFor=type=>{
  if(type==='g')return'effect';
  const m=level.missions.filter(o=>o.type==='reach'||o.type==='orbit');
  return!m.length||m.some(o=>o.need===type||o.need==='any')?'main':'effect';
};
function newSim(){
  const s=level.source,regs=new Map();PID=0;
  for(const it of items)if(it.type==='R')regs.set(it,{next:0,k:0,carriers:[]});
  let first;
  if(s.type==='g'){ // a light source: a photon of the chosen wavelength
    first=makeParticle('g',s.x,s.y,PHYS.PHOTON_V*Math.cos(s.ang),PHYS.PHOTON_V*Math.sin(s.ang),'main');
    first.nm=s.nm||500;first.E=PHYS.HC/first.nm;first.col=wl2rgb(first.nm);first.trail=[{x:s.x,y:s.y,c:first.col}];
  }else first=makeParticle(s.type,s.x,s.y,s.speed*Math.cos(s.ang),s.speed*Math.sin(s.ang),'main');
  return{t:0,n:0,done:null,rng:rngInit(),regs,walls:items.filter(i=>i.type==='W'),parts:[first],
    flashes:[],labels:[],nPh:0,deadMsg:'',lingerUntil:0,winner:null,lastLight:null,lastDecay:null,
    obj:level.missions.map(()=>({done:false,acc:0})),ledLit:new Map(),ledFired:false,lastReach:null};
}
/* the page decides what a win or a failure looks like (a hidden preview run never reports) */
function finish(kind,text){sim.done=kind;running=false;if(!sim.probe)onFinish(kind,text)}
/* change a particle's type; it becomes main if it is now the type the goal needs */
function setType(p,type){p.type=type;p.trail.push({x:p.x,y:p.y,c:COL[type]});if(p.role!=='main'&&roleFor(type)==='main')p.role='main'}
/* a particle stops. Effects vanish quietly; for a main particle remember why, and let the scene play on a moment */
function kill(p,why,linger){
  p.alive=false;
  if(p.role==='main'){sim.deadMsg=why;sim.lingerUntil=Math.max(sim.lingerUntil,sim.t+(linger||0.6))}
}
/* light from a recombination: flies straight on in the electron's direction, ignores fields, stops at walls */
/* light: a photon particle with energy E (eV) and wavelength 1240/E nm, flying straight at constant speed */
function emitPhoton(x,y,dirx,diry,E){
  const l=Math.hypot(dirx,diry)||1,nm=nmOf(E),col=wl2rgb(nm);
  const ph=makeParticle('g',x,y,PHYS.PHOTON_V*dirx/l,PHYS.PHOTON_V*diry/l,'effect');
  ph.nm=nm;ph.E=E;ph.col=col;ph.trail=[{x,y,c:col}];sim.parts.push(ph);
  sim.flashes.push({x,y,col,age:0});sim.nPh++;
  return ph;
}
/* a short caption that floats up from where something happened */
function popLabel(x,y,parts,col){sim.labels.push({x,y,parts,col:col||'#ffffff',age:0})}
/* solar cell: a new electron-hole pair at a fixed interval, forever (no limit), at fixed positions - no randomness */
function spawnPair(it,reg){
  const k=reg.k++,a=k*2.39996,rr=Math.sqrt(((k*0.618034)%1)*0.85+0.1)*(it.r-PHYS.CARRIER_R),d=k*1.7+0.6;
  const x=it.x+rr*Math.cos(a),y=it.y+rr*Math.sin(a),ux=Math.cos(d),uy=Math.sin(d);
  reg.carriers.push({kind:'e',x,y,vx:ux*PHYS.DRIFT,vy:uy*PHYS.DRIFT,age:0}); // electron and hole drift apart
  reg.carriers.push({kind:'h',x,y,vx:-ux*PHYS.DRIFT,vy:-uy*PHYS.DRIFT,age:0});
}
/* things that move on their own: carriers, light, flashes, captions */
function updateWorld(dt){
  for(const[it,reg]of sim.regs){
    while(sim.t>=reg.next){spawnPair(it,reg);reg.next+=it.every}
    for(const c of reg.carriers){ // drift, bouncing off the edge of the cell
      c.x+=c.vx*dt;c.y+=c.vy*dt;c.age+=dt;
      const dx=c.x-it.x,dy=c.y-it.y,d=Math.hypot(dx,dy),lim=it.r-PHYS.CARRIER_R*0.6;
      if(d>lim){const nx=dx/d,ny=dy/d,dot=c.vx*nx+c.vy*ny;c.vx-=2*dot*nx;c.vy-=2*dot*ny;c.x=it.x+nx*lim;c.y=it.y+ny*lim}
    }
  }
  sim.flashes=sim.flashes.filter(f=>{f.age+=dt;return f.age<0.5});
  sim.labels=sim.labels.filter(l=>{l.age+=dt;return l.age<1.6});
}
/* forces from every part under the particle, then move it. Returns false if the particle stopped. */
function integrate(p,dt){
  if(p.type==='g'){ // light: no forces, straight line at constant speed, stopped by walls
    if(sim.walls.some(w=>inside(w,p.x,p.y))){kill(p,'Light absorbed by a wall');return false}
    p.x+=p.vx*dt;p.y+=p.vy*dt;
    if(sim.n%3===0&&p.trail.length<2000)p.trail.push({x:p.x,y:p.y,c:p.col});
    return true;
  }
  const q=Q[p.type],m=MASS[p.type],GAP=PHYS.GAP,PT=PHYS.PLATE;
  let ax=0,ay=0,kB=0,damp=0,slowedBy=null;
  for(const it of items){
    if(it.type==='E'){
      const[lx,ly]=toLocal(it,p.x,p.y),al=Math.abs(ly);
      if(Math.abs(lx)<=it.w/2){
        if(al>=GAP/2&&al<=GAP/2+PT){kill(p,'Hit a capacitor plate');return false}
        if(al<GAP/2){const a=q*PHYS.E*it.s*it.pol/m;ax+=-a*Math.sin(it.ang);ay+=a*Math.cos(it.ang)}
      }
      continue;
    }
    if(!inside(it,p.x,p.y))continue;
    if(it.type==='W'){if(p.inY.get(it)==='over')continue;kill(p,'Absorbed by a wall');return false} // tunnelling is handled in wallStep
    if(it.type==='B')kB+=q*PHYS.B*it.s*it.dir/m;
    else if((it.type==='C'||it.type==='A')&&q!==0){
      // cathode (-) speeds up positive particles and slows negative ones; anode (+) does the opposite
      const sp=Math.hypot(p.vx,p.vy)||1,a=(it.type==='C'?1:-1)*PHYS.CATH*it.s*q/m;
      ax+=a*p.vx/sp;ay+=a*p.vy/sp;
      if(a<0)slowedBy=it;
    }
    else if(it.type==='T'&&q!==0){
      // softened Coulomb force from the central positive ion core: a = q*Q*d / (m*(r^2+eps^2)^1.5)
      const e2=PHYS.ION_EPS*PHYS.ION_EPS,dx=p.x-it.x,dy=p.y-it.y,r2=dx*dx+dy*dy+e2,f=q*PHYS.ION*it.s/(m*Math.pow(r2,1.5));
      ax+=f*dx;ay+=f*dy;
      if(p.type==='e'){
        damp+=PHYS.ION_DRAG; // energy loss to the ions
        const phi=-PHYS.ION*it.s*(1/Math.sqrt(r2)-1/Math.sqrt(it.r*it.r+e2))/m;
        if(!p.bound&&0.5*(p.vx*p.vx+p.vy*p.vy)+phi<0){p.bound=true;p.boundT=sim.t} // free -> bound
      }
    }
  }
  for(const o of level.missions) // orbit chamber: light drag dv/dt = -gamma v, switched off below a minimum speed
    if(o.type==='orbit'&&Math.hypot(p.x-o.x,p.y-o.y)<o.r&&Math.hypot(p.vx,p.vy)>PHYS.CH_VMIN)damp+=o.gamma;
  p.vx+=(ax-damp*p.vx)*dt;p.vy+=(ay-damp*p.vy)*dt;
  if(kB){const th=kB*dt,c=Math.cos(th),s=Math.sin(th),vx=p.vx;p.vx=vx*c-p.vy*s;p.vy=vx*s+p.vy*c} // exact rotation: B never changes speed
  const sp=Math.hypot(p.vx,p.vy);if(sp>900){p.vx*=900/sp;p.vy*=900/sp}
  if(slowedBy&&sp<6){kill(p,`Slowed to a stop and caught by the ${PART[slowedBy.type].name.toLowerCase()}`);return false}
  const x0=p.x,y0=p.y;
  p.x+=p.vx*dt;p.y+=p.vy*dt;
  wallStep(p,x0,y0);
  if(sim.n%3===0&&p.trail.length<6000)p.trail.push({x:p.x,y:p.y,c:COL[p.type]});
  return true;
}
/* ----- walls and quantum tunnelling -----
   Every wall is a barrier of height V0 (eV). Its thickness t is its thinner side; only the motion straight
   into that side counts: E_n = 1/2 m v_n^2.
   E_n < V0: decay length L = BAR_L0 * sqrt(m_e/m) / sqrt(V0 - E_n). If t <= L the particle tunnels through with the
   same energy and direction; otherwise the wall absorbs it, as walls always did. Lighter particles have longer L,
   so an electron can tunnel through a wall that stops a proton.
   E_n > V0: the particle goes over the top, slower while inside. Ordinary walls are "solid" (V0 = WALL_V0 = 50 eV):
   they absorb everything, exactly as before. Light is always absorbed by walls. */
function fromLocal(it,lx,ly){const c=Math.cos(it.ang),s=Math.sin(it.ang);return[it.x+lx*c-ly*s,it.y+lx*s+ly*c]}
function decayLength(m,En,V0){return V0<=En?Infinity:PHYS.BAR_L0*Math.sqrt(MASS.e/m)/Math.sqrt(V0-En)}
const wallV0=it=>it.v0===undefined?PHYS.WALL_V0:it.v0;
/* thickness direction: across the thinner side of the wall */
function wallAxis(it){
  const thinX=it.w<=it.h,a=it.ang+(thinX?0:Math.PI/2);
  return{t:thinX?it.w:it.h,nx:Math.cos(a),ny:Math.sin(a),thinX};
}
function wallStep(p,x0,y0){
  for(const it of items){
    if(it.type!=='W')continue;
    const m=MASS[p.type],st=p.inY.get(it),ax=wallAxis(it),nx=ax.nx,ny=ax.ny,V0=wallV0(it);
    let now=inside(it,p.x,p.y);
    if(!now&&!st){ // a fast particle could step right over a very thin wall: check whether its path crossed it
      const a0=toLocal(it,x0,y0),a1=toLocal(it,p.x,p.y),i=ax.thinX?0:1,j=1-i,half=ax.t/2,len=(ax.thinX?it.h:it.w)/2;
      if((a0[i]<-half&&a1[i]>half)||(a0[i]>half&&a1[i]<-half)){
        const u=(Math.sign(a0[i])*half-a0[i])/(a1[i]-a0[i]),c=a0[j]+u*(a1[j]-a0[j]);
        if(Math.abs(c)<=len){const e=ax.thinX?fromLocal(it,Math.sign(a0[i])*(half-0.01),c):fromLocal(it,c,Math.sign(a0[i])*(half-0.01));p.x=e[0];p.y=e[1];now=true}
      }
    }
    if(now&&!st){
      const l0=toLocal(it,x0,y0),l1=toLocal(it,p.x,p.y),side=(ax.thinX?l0[0]:l0[1])<0?-1:1,along=ax.thinX?l1[1]:l1[0];
      const vn=p.vx*nx+p.vy*ny,En=0.5*m*vn*vn/PHYS.KE_EV;
      const out=d=>ax.thinX?fromLocal(it,d,along):fromLocal(it,along,d);
      if(V0>=PHYS.WALL_V0){kill(p,'Absorbed by a wall');return} // a solid wall (the default) absorbs everything, as before
      if(En>V0){ // over the top: slower inside
        const vin=Math.sign(vn)*Math.sqrt(2*(En-V0)*PHYS.KE_EV/m);p.vx+=(vin-vn)*nx;p.vy+=(vin-vn)*ny;
        p.inY.set(it,'over');
      }else{
        const L=decayLength(m,En,V0);
        if(ax.t<=L){ // tunnels: reappears on the far side, same energy and direction
          [p.x,p.y]=out(-side*(ax.t/2+2));p.trail.push({x:p.x,y:p.y,c:COL[p.type],jump:true});
        }else{ // too thick for this particle: absorbed, as walls always did
          kill(p,'Absorbed by a wall');return;
        }
      }
    }else if(!now&&st==='over'){ // left after going over the top: energy comes back
      const vn=p.vx*nx+p.vy*ny,vout=Math.sign(vn||1)*Math.sqrt(vn*vn+2*V0*PHYS.KE_EV/m);
      p.vx+=(vout-vn)*nx;p.vy+=(vout-vn)*ny;p.inY.delete(it);
    }
  }
}
/* converter (a deliberate fiction): switches the particle's type on entry, momentum conserved */
function applyConverters(p){
  for(const it of items){
    if(it.type!=='V'||p.type==='g')continue; // light passes through the converter
    const ins=inside(it,p.x,p.y);
    if(ins&&!p.inV.has(it)){
      p.inV.add(it);
      if(it.target!==p.type){const k=MASS[p.type]/MASS[it.target];p.vx*=k;p.vy*=k;setType(p,it.target)}
    }else if(!ins)p.inV.delete(it);
  }
}

/* ----- decay region: neutron -> proton + electron (charge 0 = (+1) + (-1)) -----
   The electron is always thrown out at 90 deg to the neutron's motion (to its left or right), at speed u in the neutron's frame.
   Lab frame: v_e = v_n + u * (sideways unit vector), so its bend is tan(theta) = u / v_n: it depends only on the neutron's speed.
   Proton: keeps v_n, plus an optional sideways recoil (exaggerated for visibility, PHYS.DECAY_RECOIL; set 0 to switch off). */
function decayPhi(it){return(it.side===-1?-1:1)*Math.PI/2} // always sideways: +90 deg = to the neutron's right, -90 deg = left
/* what a neutron with velocity (vx,vy) turns into in a region tilted by phi */
function decayProducts(vx,vy,phi){
  const sp=Math.hypot(vx,vy)||1,dx=vx/sp,dy=vy/sp,c=Math.cos(phi),s=Math.sin(phi);
  const ex=dx*c-dy*s,ey=dx*s+dy*c,U=PHYS.DECAY_U;          // ejection direction: motion turned by phi
  const nx=-dy,ny=dx,side=U*Math.sin(phi)*PHYS.DECAY_RECOIL; // sideways recoil of the proton, opposite to the electron
  const evx=vx+U*ex,evy=vy+U*ey;
  return{e:{vx:evx,vy:evy},p:{vx:vx-side*nx,vy:vy-side*ny},theta:Math.atan2(dx*evy-dy*evx,dx*evx+dy*evy)};
}
function applyDecay(p){
  for(const it of items){
    if(it.type!=='D')continue;
    const ins=inside(it,p.x,p.y);
    if(ins&&!p.inD.has(it)){
      p.inD.add(it);
      if(p.type!=='n')continue; // protons and electrons pass through
      if(sim.decayHits&&!sim.decayHits.has(it))sim.decayHits.set(it,{x:p.x,y:p.y,vx:p.vx,vy:p.vy}); // for the centre glyph
      // a neutron flies straight, so its path inside the circle is a chord; it splits at a random point on that chord,
      // every point equally likely, so each run it may split somewhere else
      const sp=Math.hypot(p.vx,p.vy);
      if(sp>0){
        const ux=p.vx/sp,uy=p.vy/sp,dx=p.x-it.x,dy=p.y-it.y,b=ux*dx+uy*dy,c=dx*dx+dy*dy-it.r*it.r;
        const chord=Math.max(0,-b+Math.sqrt(Math.max(0,b*b-c)));
        p.decayAt={it,x0:p.x,y0:p.y,d:Math.random()*chord};
      }
    }
    const g=p.decayAt;
    if(p.type==='n'&&g&&g.it===it&&(!ins||Math.hypot(p.x-g.x0,p.y-g.y0)>=g.d)){p.decayAt=null;splitNeutron(p,it)}
    else if(!ins)p.inD.delete(it);
  }
}
/* n -> p + e at the neutron's current position */
function splitNeutron(p,it){
  const phi=decayPhi(it),vn=Math.hypot(p.vx,p.vy),out=decayProducts(p.vx,p.vy,phi),wasMain=p.role==='main';
  p.vx=out.p.vx;p.vy=out.p.vy;setType(p,'p');if(wasMain)p.role='main'; // the proton carries on as the main particle
  const e=makeParticle('e',p.x,p.y,out.e.vx,out.e.vy,roleFor('e'));e.inD.add(it);sim.parts.push(e);
  sim.lastDecay={phi,theta:out.theta,vn};
}
/* where neutrons will enter each decay region, from a hidden run of the current layout (for the dashed preview) */
let decayPreview={key:'',at:0,hits:new Map()};
function probeDecays(){
  const saved=sim,savedRun=running,hits=new Map(),nD=items.filter(i=>i.type==='D').length;
  try{sim=newSim();sim.probe=true;sim.decayHits=hits;let n=0;while(!sim.done&&hits.size<nD&&n++<240*20)stepSim(1/240)}
  finally{sim=saved;running=savedRun}
  return hits;
}
function decayHitFor(it){
  const key=JSON.stringify([level.source,items.map(i=>[i.type,i.x,i.y,i.w,i.h,i.r,i.ang,i.s,i.dir,i.pol,i.target,i.every,i.bring,i.gap,i.side,i.v0,i.mat,i.wf])]);
  const now=performance.now();
  if(key!==decayPreview.key&&now-decayPreview.at>120){decayPreview={key,at:now,hits:probeDecays()}}
  return decayPreview.hits.get(it);
}

/* ----- Ideal LED: an electron that enters recombines at once. No energy is lost as heat, so
   light energy = band gap + the electron's kinetic energy at entry, wavelength = 1240 / energy (nm) ----- */
function applyLED(p){
  for(const it of items){
    if(it.type!=='L')continue;
    const ins=inside(it,p.x,p.y);
    if(ins&&!p.inL.has(it)){
      p.inL.add(it);
      if(p.type!=='e')continue; // only electrons light it
      const ke=keEV(p),E=it.gap+ke,nm=nmOf(E);
      // an indicator: it glows in this colour but sends no beam (the solar cell and light sources still emit light)
      sim.ledLit.set(it,{t:sim.t,nm});sim.ledFired=true;
      sim.lastLight={gap:it.gap,ke,E,nm};
      level.missions.forEach((o,i)=>{ // "light an LED", optionally with a colour band
        if(o.type!=='light_led')return;
        if(o.min==null||o.max==null||(nm>=o.min&&nm<=o.max)){sim.obj[i].done=true;return}
        if(!sim.obj[i].done)popLabel(it.x,it.y-it.r-26,[`glowing ${bandName(nm)} (${nm.toFixed(0)} nm), wanted ${o.min}\u2013${o.max} nm`],'#ffb4a8');
      });
      kill(p,`The electron lit the LED: glowing ${bandName(nm)} (${nm.toFixed(0)} nm)`,1.0);return;
    }else if(!ins)p.inL.delete(it);
  }
}
/* ----- photo plate (photoelectric effect): a photon is absorbed; if its energy >= the work function phi,
   one electron comes out of the lit face, straight out along the plate's normal, with
   kinetic energy = photon energy - phi. Below the threshold nothing comes out, however many photons arrive. ----- */
function applyPlate(p){
  for(const it of items){
    if(it.type!=='P'||!inside(it,p.x,p.y))continue;
    if(p.type!=='g'){kill(p,'Absorbed by the metal plate');return}
    const phi=plateWF(it),E=p.E,nx=Math.cos(it.ang),ny=Math.sin(it.ang);
    const side=(p.vx*nx+p.vy*ny)>0?-1:1,ly=toLocal(it,p.x,p.y)[1]; // the lit face looks back towards the light
    kill(p,'Light absorbed by the plate');
    if(E>=phi){
      const ke=E-phi,v=Math.sqrt(2*ke*PHYS.KE_EV/MASS.e),[ex,ey]=fromLocal(it,side*(it.w/2+3),ly);
      const e=makeParticle('e',ex,ey,side*nx*v,side*ny*v,roleFor('e'));sim.parts.push(e);
    }
    return;
  }
}
/* ----- light detector (a mission object): absorbs photons; one inside the band ticks its objective ----- */
function applyDetectors(p){
  if(p.type!=='g')return;
  level.missions.forEach((o,i)=>{
    if(o.type!=='detect_light'||!p.alive||!inside(o,p.x,p.y))return;
    const ok=p.nm>=o.min&&p.nm<=o.max;
    if(ok)sim.obj[i].done=true;
    kill(p,'Light absorbed by the detector');
  });
}
/* ----- objectives that depend on where a particle is: goals and orbit chambers ----- */
function wrapAng(a){while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a}
function trackObjectives(p){
  level.missions.forEach((o,i)=>{
    const st=sim.obj[i];
    if(p.type==='g'){ // light only counts for an "any" goal (the black hole), which swallows it
      if(o.type==='reach'&&o.need==='any'&&p.alive&&Math.hypot(p.x-o.x,p.y-o.y)<o.r){
        if(!st.done){st.done=true;sim.lastReach=p;popLabel(o.x,o.y-o.r,['light captured \u2713'],'#b9f0cd')}
        kill(p,'Light fell into the black hole');
      }
      return;
    }
    if(o.type==='reach'){
      if(!st.done&&(o.need==='any'||o.need===p.type)&&Math.hypot(p.x-o.x,p.y-o.y)<o.r&&Math.hypot(p.vx,p.vy)>=(o.minSpeed||0)){
        st.done=true;sim.lastReach=p;popLabel(o.x,o.y-o.r,['goal reached ✓'],'#b9f0cd');
      }
    }else if(o.type==='orbit'&&o.need===p.type){
      // add up how far the direction of motion turns while inside: N full turns = N x 360 degrees (works for spirals too)
      const inn=Math.hypot(p.x-o.x,p.y-o.y)<o.r,a=Math.atan2(p.vy,p.vx),tr=p.turn.get(i);
      if(inn){
        const acc=(tr?tr.acc+Math.abs(wrapAng(a-tr.a)):0);p.turn.set(i,{a,acc});
        st.acc=Math.max(st.acc,acc);
        if(!st.done&&acc>=o.turns*2*Math.PI)st.done=true; // the tick badge on the chamber shows it is done
      }else if(tr)p.turn.set(i,{a:NaN,acc:tr.acc});
      if(tr&&isNaN(tr.a)&&inn)p.turn.set(i,{a,acc:tr.acc});
    }
  });
}
/* the period of circling in a chamber: T = 2 pi m / (|q| B), from the B-fields over its centre */
function chamberPeriod(o){
  const q=Q[o.need];if(!q)return null;
  let B=0;for(const it of items)if(it.type==='B'&&Math.hypot(o.x-it.x,o.y-it.y)<it.r)B+=PHYS.B*it.s*it.dir;
  return B?2*Math.PI*MASS[o.need]/(Math.abs(q)*Math.abs(B)):null;
}
/* contact rules inside a solar cell, plus the carrier meter that drains 1 per second */
function reactInZones(p,dt){
  for(const[it,reg]of sim.regs){
    if(!inside(it,p.x,p.y))continue;
    const touch=kind=>reg.carriers.findIndex(c=>c.kind===kind&&Math.hypot(c.x-p.x,c.y-p.y)<PHYS.CARRIER_R+8);
    if(p.type==='e'){ // electron + hole: both vanish, light comes out
      const i=touch('h');
      if(i>=0){
        const ke=keEV(p),E=it.gap+ke,nm=nmOf(E); // energy is conserved: nothing goes to heat
        reg.carriers.splice(i,1);emitPhoton(p.x,p.y,p.vx,p.vy,E);
        sim.lastLight={gap:it.gap,ke,E,nm};
        kill(p,`The electron met a hole and became ${bandName(nm)} light: ${it.gap.toFixed(1)} eV band gap + ${ke.toFixed(2)} eV kinetic energy = ${E.toFixed(2)} eV (${nm.toFixed(0)} nm)`,1.4);
        return;
      }
    }else if(p.type==='p'){ // proton absorbs an electron and becomes a neutron (momentum kept)
      const i=touch('e');
      if(i>=0){
        reg.carriers.splice(i,1);
        p.vx*=MASS.p/MASS.n;p.vy*=MASS.p/MASS.n;setType(p,'n');p.carriers=null;
        return;
      }
    }
    if(Q[p.type]===0)continue; // neutral particles carry no charge carriers
    if(p.carriers===null)p.carriers=it.bring; // a charged particle brings its carriers in with it
    const acc=(p.inR.get(it)||0)+dt;
    if(acc>=1){ // every full second inside: lose 1 carrier and use up 1 carrier of the cell
      p.inR.set(it,acc-1);p.carriers--;
      const j=reg.carriers.findIndex(c=>c.kind===(p.type==='e'?'h':'e'));
      if(j>=0)reg.carriers.splice(j,1);else if(reg.carriers.length)reg.carriers.shift();
      if(p.carriers<=0){kill(p,'Used up all its charge carriers in the solar cell');return}
    }else p.inR.set(it,acc);
  }
}
/* per particle: goal, board edge and trap */
function checkParticle(p){
  const edge=p.role==='main'?30:0; // extras (and light) are removed right at the board edge
  if(p.x<-edge||p.x>W+edge||p.y<-edge||p.y>H+edge){kill(p,'Left the play area');return}
  if(p.bound&&sim.t-p.boundT>1.2)kill(p,'Electron trapped!');
}
function stepSim(dt){
  if(sim.done)return;
  updateWorld(dt);
  for(const p of sim.parts.slice()){ // a copy: decays, LEDs and plates add particles during the loop
    if(!p.alive||!integrate(p,dt))continue;
    applyConverters(p);applyDecay(p);
    if(p.alive)applyLED(p);
    if(p.alive)applyPlate(p);
    if(p.alive)applyDetectors(p);
    if(p.alive)reactInZones(p,dt);
    if(p.alive){trackObjectives(p);checkParticle(p)}
  }
  level.missions.forEach((o,i)=>{if(o.type==='light_led'&&o.min==null&&sim.ledFired)sim.obj[i].done=true}); // no colour band: any lit LED
  sim.t+=dt;sim.n++;
  if(sim.obj.length&&sim.obj.every(o=>o.done)&&!level.sandbox){ // mission complete (the sandbox just ticks its targets and keeps running)
    sim.winKind=level.missions.some(o=>o.type==='orbit')?'orbit':sim.lastReach?sim.lastReach.type:'light';
    sim.winner=sim.lastReach;finish('win','Mission complete!');return;
  }
  if(!sim.parts.some(p=>p.alive)){ // nothing left on the board: let the last effects show briefly, then say why
    if(sim.t>=sim.lingerUntil)level.sandbox?finish('end','Simulation finished: '+(sim.deadMsg||'no particles left')):finish('fail',sim.deadMsg||'No particles left');
    return;
  }
  if(sim.t>45&&!level.sandbox)finish('fail','Timed out'); // the sandbox has no goal and no time limit
}

/* ---------- 5. drawing ---------- */
function drawCap(it){
  const g=PHYS.GAP/2,PT=PHYS.PLATE,L=it.w/2,dy=it.pol;
  ctx.save();ctx.translate(it.x,it.y);ctx.rotate(it.ang);
  ctx.save();ctx.beginPath();ctx.rect(-L,-g,it.w,PHYS.GAP);ctx.clip();
  ctx.strokeStyle='#ffd65a';ctx.lineWidth=1.5;
  for(let x=-L+22;x<L;x+=44)for(let y=-g+16;y<g;y+=34){
    const tip=y+10*dy;
    ctx.beginPath();ctx.moveTo(x,y-10*dy);ctx.lineTo(x,tip);
    ctx.moveTo(x-5,tip-5*dy);ctx.lineTo(x,tip);ctx.lineTo(x+5,tip-5*dy);ctx.stroke();
  }
  ctx.restore();
  const upCol=dy>0?'#ff6b6b':'#4fc3f7',lowCol=dy>0?'#4fc3f7':'#ff6b6b';
  ctx.fillStyle=upCol;ctx.fillRect(-L,-g-PT,it.w,PT);
  ctx.fillStyle=lowCol;ctx.fillRect(-L,g,it.w,PT);
  ctx.font='bold 13px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for(let x=-L+16;x<L;x+=30){
    ctx.fillStyle=upCol;ctx.fillText(dy>0?'+':'\u2212',x,-g-PT-9);
    ctx.fillStyle=lowCol;ctx.fillText(dy>0?'\u2212':'+',x,g+PT+9);
  }
  ctx.restore();
}
/* converter: two steel balls with a live electric arc between them, tinted by the target particle.
   The arc is purely visual (Math.random), so it never affects the seeded simulation. */
const arcCache=new WeakMap();
function arcPath(it,len){
  const now=performance.now();let c=arcCache.get(it);
  if(!c||now-c.t>55){ // re-jag the bolt ~18 times a second
    const mk=amp=>{const pts=[];const n=12;for(let i=0;i<=n;i++){const e=(i===0||i===n)?0:1;pts.push([(Math.random()*2-1)*amp*e,-len/2+len*i/n])}return pts};
    c={t:now,main:mk(7),side:mk(11),flick:0.75+Math.random()*0.25};arcCache.set(it,c);
  }
  return c;
}
function steelBall(x,y,r,glowCol){
  ctx.save();ctx.shadowColor=glowCol;ctx.shadowBlur=14;
  const g=ctx.createRadialGradient(x-r*0.35,y-r*0.4,r*0.1,x,y,r);
  g.addColorStop(0,'#ffffff');g.addColorStop(0.35,'#c9d1db');g.addColorStop(0.75,'#6f7a88');g.addColorStop(1,'#2e343d');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.restore();
}
function drawConverter(it){
  const col=COL[it.target],R=13,yb=it.h/2-R,len=2*(yb-R+3),c=arcPath(it,len);
  ctx.save();ctx.translate(it.x,it.y);ctx.rotate(it.ang);
  // soft halo along the arc
  const halo=ctx.createLinearGradient(-16,0,16,0);
  halo.addColorStop(0,'rgba(0,0,0,0)');halo.addColorStop(0.5,col+'33');halo.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=halo;ctx.fillRect(-16,-yb,32,2*yb);
  const bolt=(pts,w,a,blur)=>{
    ctx.globalAlpha=a;ctx.shadowColor=col;ctx.shadowBlur=blur;ctx.lineWidth=w;ctx.lineJoin='round';ctx.lineCap='round';
    ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
  };
  ctx.strokeStyle=col;bolt(c.side,1.5,0.45*c.flick,8);
  ctx.strokeStyle=col;bolt(c.main,4,0.8*c.flick,18);
  ctx.strokeStyle='#ffffff';bolt(c.main,1.6,c.flick,6);
  ctx.globalAlpha=1;ctx.shadowBlur=0;
  steelBall(0,-yb,R,col);steelBall(0,yb,R,col);
  ctx.rotate(-it.ang); // keep the target symbol upright on the top ball
  const tx=Math.sin(it.ang)*yb,ty=-Math.cos(it.ang)*yb;
  ctx.fillStyle='#1b2028';
  drawRich([{k:it.target}],tx,ty+1,9,'center',true);
  ctx.restore();
}
/* crystal of atoms: a square lattice, each atom bonded to its neighbours by a pair of shared electrons */
function drawLattice(R){
  const d=30,n=Math.ceil(R/d)+1;
  ctx.strokeStyle='rgba(190,210,255,.10)';ctx.lineWidth=2;
  for(let i=-n;i<=n;i++){ctx.beginPath();ctx.moveTo(i*d,-n*d);ctx.lineTo(i*d,n*d);ctx.moveTo(-n*d,i*d);ctx.lineTo(n*d,i*d);ctx.stroke()} // bonds
  ctx.fillStyle='rgba(79,195,247,.22)'; // the two bonding electrons on every bond
  for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){
    const x=i*d,y=j*d;
    ctx.beginPath();ctx.arc(x+d/2,y-2.5,1.6,0,7);ctx.arc(x+d/2,y+2.5,1.6,0,7);ctx.fill();
    ctx.beginPath();ctx.arc(x-2.5,y+d/2,1.6,0,7);ctx.arc(x+2.5,y+d/2,1.6,0,7);ctx.fill();
  }
  for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){ // atoms: an electron cloud with a small nucleus
    const x=i*d,y=j*d;if(Math.hypot(x,y)>R+8)continue;
    ctx.fillStyle='rgba(120,150,220,.16)';ctx.beginPath();ctx.arc(x,y,8,0,7);ctx.fill();
    ctx.strokeStyle='rgba(190,210,255,.18)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,8,0,7);ctx.stroke();
    ctx.fillStyle='rgba(255,140,140,.45)';ctx.beginPath();ctx.arc(x,y,2.4,0,7);ctx.fill();
  }
}
/* decay region: dashed zone, a split glyph, the charge note, and a dashed preview of the electron's path */
function drawDecay(it){
  const phi=decayPhi(it),col=PART.D.col,r=it.r,t=performance.now()/1000;
  // the radioactive sign: dark disc, hazard-stripe rim, a slowly turning trefoil, green outline
  ctx.save();ctx.translate(it.x,it.y);
  const rg=ctx.createRadialGradient(0,0,0,0,0,r);rg.addColorStop(0,'rgba(40,58,28,.55)');rg.addColorStop(1,'rgba(17,24,12,.35)');
  ctx.fillStyle=rg;ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.fill();
  const band=Math.min(7,r*0.13),n=Math.max(12,Math.round(r/5)*2);
  ctx.fillStyle='rgba(255,210,63,.75)';
  for(let k=0;k<n;k+=2){const a0=k/n*2*Math.PI,a1=(k+1)/n*2*Math.PI;ctx.beginPath();ctx.arc(0,0,r,a0,a1);ctx.arc(0,0,r-band,a1,a0,true);ctx.closePath();ctx.fill()}
  ctx.rotate(t*0.25);ctx.fillStyle='rgba(255,210,63,.26)';
  const ri=r*0.24,ro=r*0.74;
  for(const c of[Math.PI/2,Math.PI*7/6,Math.PI*11/6]){ctx.beginPath();ctx.arc(0,0,ro,c-Math.PI/6,c+Math.PI/6);ctx.arc(0,0,ri,c+Math.PI/6,c-Math.PI/6,true);ctx.closePath();ctx.fill()}
  ctx.beginPath();ctx.arc(0,0,r*0.16,0,7);ctx.fill();
  ctx.rotate(-t*0.25);ctx.strokeStyle='rgba(155,225,93,.9)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.stroke();
  ctx.restore();
  const hit=sim?null:decayHitFor(it);
  const vx=hit?hit.vx:PHYS.DECAY_REF_V,vy=hit?hit.vy:0,sp=Math.hypot(vx,vy)||1,dx=vx/sp,dy=vy/sp;
  const out=decayProducts(vx,vy,phi),el=Math.hypot(out.e.vx,out.e.vy)||1;
  // split glyph at the centre: neutron -> proton (straight on) + electron (at phi)
  const gx=it.x-dx*8,gy=it.y-dy*8,arrow=(ux,uy,len,c)=>{
    const tx=gx+ux*len,ty=gy+uy*len;
    ctx.strokeStyle=c;ctx.fillStyle=c;ctx.lineWidth=2.2;ctx.beginPath();ctx.moveTo(gx,gy);ctx.lineTo(tx,ty);ctx.stroke();
    ctx.beginPath();ctx.moveTo(tx+ux*5,ty+uy*5);ctx.lineTo(tx-uy*3.5,ty+ux*3.5);ctx.lineTo(tx+uy*3.5,ty-ux*3.5);ctx.closePath();ctx.fill();
  };
  arrow(dx,dy,20,COL.p);arrow(out.e.vx/el,out.e.vy/el,20,COL.e);nucleon(ctx,gx,gy,6,'n');
}
/* Ideal LED: a dome on two legs; it glows in the colour of the light it just made */
function drawLED(it){
  const t=sim?sim.t:0,on=sim&&sim.ledLit.get(it),lit=on?Math.max(0,1-(t-on.t)/2.5):0;
  const col=on?wl2rgb(on.nm):wl2rgb(PHYS.HC/it.gap),r=it.r; // each LED keeps the colour of its own electron
  const s=0.7; // the LED body is a fixed size; its legs sit on the detection region, the dome above
  ctx.save();ctx.translate(it.x,it.y-34*s);
  if(lit){ // a bright burst in the colour of the light it just made
    const R=60+20*lit,g=ctx.createRadialGradient(0,0,0,0,0,R);
    g.addColorStop(0,'rgba(255,255,255,'+(.9*lit)+')');g.addColorStop(.25,col);g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.globalAlpha=Math.min(1,1.2*lit);ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,R,0,7);ctx.fill();ctx.globalAlpha=1;
  }
  ctx.translate(0,12*s);
  ctx.strokeStyle='#aab3bf';ctx.lineWidth=3*s;ctx.beginPath();ctx.moveTo(-8*s,10*s);ctx.lineTo(-8*s,34*s);ctx.moveTo(8*s,10*s);ctx.lineTo(8*s,28*s);ctx.stroke();
  ctx.fillStyle='#8b939e';ctx.fillRect(-17*s,6*s,34*s,6*s);
  ctx.beginPath();ctx.moveTo(-14*s,6*s);ctx.lineTo(-14*s,-12*s);ctx.arc(0,-12*s,14*s,Math.PI,0);ctx.lineTo(14*s,6*s);ctx.closePath();
  if(lit){ctx.shadowColor=col;ctx.shadowBlur=25*lit}
  ctx.globalAlpha=.35+.65*lit;ctx.fillStyle=col;ctx.fill();ctx.globalAlpha=1;ctx.shadowBlur=0;
  if(lit){ctx.fillStyle='rgba(255,255,255,'+(.7*lit)+')';ctx.beginPath();ctx.arc(0,-12*s,7*s,0,7);ctx.fill()}
  ctx.strokeStyle='rgba(255,255,255,.7)';ctx.lineWidth=1.5;ctx.stroke();
  ctx.restore();
  drawLEDBand(it,on);
  // the detection region, round the legs: an electron has to enter this small circle
  ctx.save();ctx.fillStyle=PART.L.fill;ctx.beginPath();ctx.arc(it.x,it.y,r,0,7);ctx.fill();
  ctx.setLineDash([4,4]);ctx.strokeStyle='rgba(255,207,90,.8)';ctx.lineWidth=1.4;ctx.stroke();ctx.restore();
}
/* when the mission wants a colour, a small strip beside the LED shows the wanted band (short wavelengths at the top).
   No words: after the LED lights, a marker shows where its glow fell, with a tick if it is inside the band. */
function drawLEDBand(it,on){
  const o=level.missions.find(m=>m.type==='light_led'&&m.min!=null&&m.max!=null);if(!o)return;
  const x=it.x+18,y0=it.y-50,h=40,w=8;
  ctx.save();
  for(let k=0;k<h;k++){ctx.fillStyle=wl2rgb(o.min+(o.max-o.min)*k/(h-1));ctx.fillRect(x,y0+k,w,1.2)}
  const inBand=on&&on.nm>=o.min&&on.nm<=o.max;
  ctx.strokeStyle=inBand?'#2ea043':'rgba(255,255,255,.75)';ctx.lineWidth=inBand?2:1;ctx.strokeRect(x-.5,y0-.5,w+1,h+1);
  if(on){ // marker at the glow's wavelength (pinned to the end of the strip if outside the band)
    const f=(on.nm-o.min)/(o.max-o.min),my=y0+Math.max(-6,Math.min(h+6,f*h));
    ctx.fillStyle=wl2rgb(on.nm);ctx.strokeStyle='#fff';ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(x+w+2,my);ctx.lineTo(x+w+9,my-4);ctx.lineTo(x+w+9,my+4);ctx.closePath();ctx.fill();ctx.stroke();
    if(inBand){ctx.strokeStyle='#2ea043';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-1,y0+h+7);ctx.lineTo(x+3,y0+h+11);ctx.lineTo(x+10,y0+h+3);ctx.stroke()}
  }
  ctx.restore();
}
/* photo plate: a metal slab; light comes in, electrons may come out of the lit face */
function drawPlate(it){
  const phi=plateWF(it);
  ctx.save();ctx.translate(it.x,it.y);ctx.rotate(it.ang);
  const g=ctx.createLinearGradient(-it.w/2,0,it.w/2,0);g.addColorStop(0,'#59616d');g.addColorStop(.5,'#d6dde6');g.addColorStop(1,'#59616d');
  ctx.fillStyle=g;ctx.fillRect(-it.w/2,-it.h/2,it.w,it.h);ctx.strokeStyle='#eef2f7';ctx.lineWidth=1;ctx.strokeRect(-it.w/2,-it.h/2,it.w,it.h);
  ctx.strokeStyle='rgba(40,46,55,.45)';for(let y=-it.h/2+8;y<it.h/2;y+=10){ctx.beginPath();ctx.moveTo(-it.w/2+3,y);ctx.lineTo(it.w/2-3,y+3);ctx.stroke()}
  ctx.rotate(-it.ang);
  ctx.restore();
}
/* wall tunnelling glow: which particle will meet the wall next, and could it leak through? */
function barrierProbe(it){
  // before a run: the source particle as launched; during a run: the nearest particle that is not light
  let type,vx,vy;
  if(!sim){const s=level.source;if(s.type==='g')return null;type=s.type;vx=Math.cos(s.ang)*s.speed;vy=Math.sin(s.ang)*s.speed}
  else{let best=null,bd=1e9;for(const p of sim.parts){if(!p.alive||p.type==='g')continue;const d=Math.hypot(p.x-it.x,p.y-it.y);if(d<bd){bd=d;best=p}}
    if(!best)return null;type=best.type;vx=best.vx;vy=best.vy}
  const ax=wallAxis(it),vn=vx*ax.nx+vy*ax.ny,m=MASS[type],En=0.5*m*vn*vn/PHYS.KE_EV,V0=wallV0(it);
  return{type,En,L:decayLength(m,En,V0),t:ax.t,tunnel:En<V0&&ax.t<=decayLength(m,En,V0)};
}
/* drawn on top of the normal wall: a soft glow and a leaking wave when the next particle can tunnel through */
function drawWallTunnel(it){
  const pr=barrierProbe(it),V0=wallV0(it),ax=wallAxis(it);
  if(pr&&pr.tunnel){
    const t=performance.now()/1000,ang=Math.atan2(ax.ny,ax.nx),half=ax.t/2;
    ctx.save();ctx.translate(it.x,it.y);ctx.rotate(it.ang);
    ctx.shadowColor='#7fd8ff';ctx.shadowBlur=18+6*Math.sin(t*3);ctx.strokeStyle='rgba(127,216,255,.9)';ctx.lineWidth=2;
    ctx.strokeRect(-it.w/2,-it.h/2,it.w,it.h);ctx.fillStyle='rgba(127,216,255,.22)';ctx.fillRect(-it.w/2,-it.h/2,it.w,it.h);ctx.restore();
    ctx.save();ctx.translate(it.x,it.y);ctx.rotate(ang);ctx.globalAlpha=.55;ctx.beginPath(); // a wave that fades inside the wall and leaks out
    for(let x=-half-26;x<=half+26;x+=2){const a=x<-half?7:7*Math.exp(-(Math.min(x,half)+half)/pr.L),y=a*Math.sin(x*.45-t*4);x===-half-26?ctx.moveTo(x,y):ctx.lineTo(x,y)}
    ctx.strokeStyle='#bfe9ff';ctx.lineWidth=1.5;ctx.stroke();ctx.restore();
  }
}
/* mission objects: goals, light detectors and orbit chambers, each with a tick when done */
function drawTick(x,y){
  ctx.save();ctx.fillStyle='#2ea043';ctx.beginPath();ctx.arc(x,y,10,0,7);ctx.fill();
  ctx.strokeStyle='#fff';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(x-4.5,y);ctx.lineTo(x-1,y+3.5);ctx.lineTo(x+5,y-4);ctx.stroke();ctx.restore();
}
function drawDetector(o){
  ctx.save();ctx.translate(o.x,o.y);ctx.rotate(o.ang);
  ctx.fillStyle='#161b24';ctx.fillRect(-o.w/2,-o.h/2,o.w,o.h);
  const sw=Math.max(6,o.w*.45),x0=-o.w/2+3; // the colour strip of the accepted band
  for(let i=0;i<o.h-8;i++){const nm=o.min+(o.max-o.min)*i/Math.max(1,o.h-9);ctx.fillStyle=wl2rgb(nm);ctx.fillRect(x0,-o.h/2+4+i,sw,1.2)}
  ctx.strokeStyle='#ffffff';ctx.lineWidth=1.5;ctx.strokeRect(-o.w/2,-o.h/2,o.w,o.h);
  ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(x0+sw+2,-o.h/2+4,o.w-sw-8,o.h-8);
  ctx.restore();
  const[tx,ty]=fromLocal(o,0,-o.h/2-12),[bx,by]=fromLocal(o,0,o.h/2+12);
  ctx.fillStyle='#ffffff';drawRich([`${o.min} nm`],tx,ty,10,'center',true);drawRich([`${o.max} nm`],bx,by,10,'center',true);
}
function drawChamber(o,i){
  const st=sim?sim.obj[i]:null,t=performance.now()/1000;
  ctx.save();
  const g=ctx.createRadialGradient(o.x,o.y,o.r*.2,o.x,o.y,o.r);g.addColorStop(0,'rgba(154,118,255,.03)');g.addColorStop(1,'rgba(154,118,255,.16)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,7);ctx.fill();
  ctx.strokeStyle='#9a76ff';ctx.lineWidth=2;ctx.stroke();
  ctx.setLineDash([3,7]);ctx.lineDashOffset=-t*8;ctx.strokeStyle='rgba(154,118,255,.5)';ctx.beginPath();ctx.arc(o.x,o.y,o.r-7,0,7);ctx.stroke();ctx.setLineDash([]);
  ctx.restore();
  // no words: the particle that must orbit sits at the centre, and a thin arc on the rim fills up as it turns
  const turns=st?Math.min(o.turns,st.acc/(2*Math.PI)):0,sz=26;
  if(turns>0){ctx.save();ctx.strokeStyle=COL[o.need];ctx.lineWidth=3;ctx.lineCap='round';ctx.globalAlpha=.85;
    ctx.beginPath();ctx.arc(o.x,o.y,o.r+5,-Math.PI/2,-Math.PI/2+2*Math.PI*turns/o.turns);ctx.stroke();ctx.restore()}
  ctx.save();ctx.globalAlpha=.9;
  if(ready(o.need))ctx.drawImage(IMG[o.need],o.x-sz/2,o.y-sz/2,sz,sz);
  else{ctx.fillStyle=COL[o.need];ctx.beginPath();ctx.arc(o.x,o.y,sz/2-3,0,7);ctx.fill()}
  ctx.restore();
}
function drawMissions(){
  level.missions.forEach((o,i)=>{
    if(o.type==='reach')drawGoal(o);
    else if(o.type==='detect_light')drawDetector(o);
    else if(o.type==='orbit')drawChamber(o,i);
    else return;
    if(sim&&sim.obj[i].done){const[w,h]=dims(o);drawTick(o.x+w/2-4,o.y-h/2+4)}
  });
}
function drawItem(it){
  if(it.type==='E'){drawCap(it);return}
  if(it.type==='V'){drawConverter(it);return}
  if(it.type==='D'){drawDecay(it);return}
  if(it.type==='L'){drawLED(it);return}
  if(it.type==='P'){drawPlate(it);return}
  const part=PART[it.type],col=part.col;
  ctx.save();ctx.translate(it.x,it.y);
  ctx.fillStyle=part.fill;ctx.strokeStyle=col;ctx.lineWidth=2;
  if(isCirc(it)){
    ctx.beginPath();ctx.arc(0,0,it.r,0,7);ctx.fill();ctx.stroke();ctx.clip();
    ctx.fillStyle=col;ctx.strokeStyle=col;ctx.lineWidth=1.5;
    if(it.type==='B'){
      for(let x=-it.r+16;x<it.r;x+=28)for(let y=-it.r+16;y<it.r;y+=28){
        if(Math.hypot(x,y)>it.r-8)continue;
        ctx.beginPath();ctx.arc(x,y,6,0,7);ctx.stroke();
        if(it.dir>0){ctx.beginPath();ctx.arc(x,y,1.8,0,7);ctx.fill()}
        else{ctx.beginPath();ctx.moveTo(x-4,y-4);ctx.lineTo(x+4,y+4);ctx.moveTo(x+4,y-4);ctx.lineTo(x-4,y+4);ctx.stroke()}
      }
    }else if(it.type==='R'){drawLattice(it.r)
    }else{ // ion trap: inward arrows
      ctx.strokeStyle='rgba(120,230,160,.55)';ctx.lineWidth=1.2;
      for(let k=0;k<12;k++){
        ctx.save();ctx.rotate(k*Math.PI/6);
        const r0=it.r*0.85,r1=it.r*0.38;
        ctx.beginPath();ctx.moveTo(r0,0);ctx.lineTo(r1,0);ctx.moveTo(r1+7,-4);ctx.lineTo(r1,0);ctx.lineTo(r1+7,4);ctx.stroke();
        ctx.restore();
      }
      ctx.setLineDash([4,5]);ctx.beginPath();ctx.arc(0,0,it.r*0.6,0,7);ctx.stroke();ctx.setLineDash([]);
    }
  }else{
    ctx.rotate(it.ang);ctx.beginPath();ctx.rect(-it.w/2,-it.h/2,it.w,it.h);ctx.fill();
    if(it.type!=='C'&&it.type!=='A')ctx.stroke(); // cathode/anode: no fill, no border, just the ring electrodes
    ctx.clip();
    ctx.fillStyle=col;ctx.strokeStyle=col;ctx.lineWidth=1.5;
    if(it.type==='C'||it.type==='A'){ // a row of charged ring electrodes around a beam axis
      const an=it.type==='A',hw=it.w/2,hh=it.h/2,ry=Math.max(6,hh-6),n=Math.max(2,Math.floor((it.w-16)/22));
      ctx.setLineDash([6,6]);ctx.strokeStyle=an?'rgba(255,190,225,.5)':'rgba(255,226,160,.5)';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(-hw,0);ctx.lineTo(hw,0);ctx.stroke();ctx.setLineDash([]);
      for(let k=0;k<n;k++){
        const x=-hw+8+(k+0.5)*(it.w-16)/n,gl=0.45+0.55*k/Math.max(1,n-1);
        ctx.lineWidth=5;ctx.strokeStyle=an?`rgba(120,20,70,${gl})`:`rgba(138,58,16,${gl})`;
        ctx.beginPath();ctx.ellipse(x,0,5,ry,0,Math.PI/2,Math.PI*1.5);ctx.stroke(); // back half
        ctx.lineWidth=4;ctx.strokeStyle=an?`rgba(255,${95+Math.round(60*gl)},${176+Math.round(40*gl)},${gl})`:`rgba(255,${150+Math.round(60*gl)},${70+Math.round(60*gl)},${gl})`;
        ctx.beginPath();ctx.ellipse(x,0,5,ry,0,-Math.PI/2,Math.PI/2);ctx.stroke(); // front half
        ctx.fillStyle=an?'#ffc2e2':'#ffd2b0';ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'; // ring charge
        if(k<n-1){ctx.save();ctx.translate(x+(it.w-16)/n/2,-ry+9);ctx.rotate(-it.ang);ctx.font='bold 13px sans-serif';ctx.fillText(an?'+':'\u2212',0,0);ctx.restore()} // sign in the gap between rings
      }
    }else if(it.type==='W'){
      ctx.strokeStyle='rgba(255,255,255,.12)';
      for(let k=-600;k<600;k+=14){ctx.beginPath();ctx.moveTo(k,-300);ctx.lineTo(k+400,300);ctx.stroke()}
    }
  }
  ctx.restore();
  if(it.type==='W')drawWallTunnel(it);
  ctx.textAlign='center';ctx.textBaseline='middle';
  if(it.type==='T'){ // positive ion core
    const gr=ctx.createRadialGradient(it.x,it.y,2,it.x,it.y,24);
    gr.addColorStop(0,'rgba(255,107,107,.9)');gr.addColorStop(1,'rgba(255,107,107,0)');
    ctx.fillStyle=gr;ctx.beginPath();ctx.arc(it.x,it.y,24,0,7);ctx.fill();
    ctx.fillStyle='#ff6b6b';ctx.beginPath();ctx.arc(it.x,it.y,8,0,7);ctx.fill();
    ctx.fillStyle='#0d1117';ctx.font='bold 13px sans-serif';ctx.fillText('+',it.x,it.y+1);
  }
}
function drawSelection(it){
  const[w,h]=dims(it),hs=handles(it);
  ctx.save();ctx.translate(it.x,it.y);ctx.rotate(frameAng(it));
  ctx.setLineDash([5,4]);ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.strokeRect(-w/2,-h/2,w,h);
  ctx.restore();
  ctx.setLineDash([]);ctx.lineWidth=1.5;
  for(const hd of hs){
    if(hd.kind==='rot'){
      const a0=frameAng(it),top={x:it.x+Math.sin(a0)*h/2,y:it.y-Math.cos(a0)*h/2};
      ctx.strokeStyle='#fff';ctx.beginPath();ctx.moveTo(top.x,top.y);ctx.lineTo(hd.x,hd.y);ctx.stroke();
    }
  }
  for(const hd of hs){
    ctx.fillStyle='#fff';ctx.strokeStyle='#4a86d4';ctx.lineWidth=2;
    if(hd.kind==='size'){ctx.fillRect(hd.x-5,hd.y-5,10,10);ctx.strokeRect(hd.x-5,hd.y-5,10,10)}
    else{ctx.beginPath();ctx.arc(hd.x,hd.y,7,0,7);ctx.fill();ctx.stroke()}
  }
}
function drawCarriers(){
  for(const reg of sim.regs.values())for(const c of reg.carriers){
    const col=c.kind==='e'?COL.e:COL.p;
    ctx.globalAlpha=Math.min(1,c.age*4);ctx.fillStyle='#0d1430';ctx.strokeStyle=col;ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(c.x,c.y,PHYS.CARRIER_R-2,0,7);ctx.fill();ctx.stroke();
    ctx.fillStyle=col;ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(c.kind==='e'?'−':'+',c.x,c.y+0.5);ctx.globalAlpha=1;
  }
}
function drawLabels(){
  for(const l of sim.labels){
    ctx.globalAlpha=Math.max(0,1-Math.max(0,l.age-0.9)/0.7);
    const y=l.y-22-l.age*18,w=richWidth(l.parts,12,true)+14;
    ctx.fillStyle='rgba(13,17,23,.8)';rrect(ctx,l.x-w/2,y-10,w,20,8);ctx.fill();
    ctx.fillStyle=l.col;drawRich(l.parts,l.x,y,12,'center',true);ctx.globalAlpha=1;
  }
}
/* one particle: trail, sprite (extra "effect" particles drawn fainter and smaller), and its carrier meter */
function drawParticle(p){
  if(p.type==='g'){
    const tr=p.trail,n=tr.length;
    ctx.save();ctx.strokeStyle=p.col;ctx.lineWidth=2.5;ctx.globalAlpha=.8;ctx.setLineDash([6,4]);ctx.shadowColor=p.col;ctx.shadowBlur=6;
    ctx.beginPath();ctx.moveTo(tr[0].x,tr[0].y);for(let i=1;i<n;i++)ctx.lineTo(tr[i].x,tr[i].y);if(p.alive)ctx.lineTo(p.x,p.y);ctx.stroke();ctx.restore();
    if(p.alive){ctx.save();ctx.shadowColor=p.col;ctx.shadowBlur=16;ctx.fillStyle=p.col;ctx.beginPath();ctx.arc(p.x,p.y,7,0,7);ctx.fill(); // coloured glow
      ctx.shadowBlur=0;ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(p.x,p.y,3,0,7);ctx.fill();ctx.restore()}             // bright core
    return;
  }
  const fx=p.role==='effect';
  ctx.save();ctx.globalAlpha=fx?.6:1;ctx.lineWidth=fx?1.6:2.5;ctx.lineCap='round';if(fx)ctx.setLineDash([5,4]);
  for(let i=1;i<p.trail.length;i++){ctx.strokeStyle=p.trail[i].c;ctx.beginPath();ctx.moveTo(p.trail[i-1].x,p.trail[i-1].y);ctx.lineTo(p.trail[i].x,p.trail[i].y);ctx.stroke()}
  if(p.alive&&p.trail.length){const l=p.trail[p.trail.length-1];ctx.strokeStyle=COL[p.type];ctx.beginPath();ctx.moveTo(l.x,l.y);ctx.lineTo(p.x,p.y);ctx.stroke()}
  ctx.restore();
  if(!p.alive)return;
  const sz=fx?20:28;ctx.globalAlpha=fx?.85:1;
  if(ready(p.type))ctx.drawImage(IMG[p.type],p.x-sz/2,p.y-sz/2,sz,sz);
  else{ctx.beginPath();ctx.arc(p.x,p.y,sz/4,0,7);ctx.fillStyle=COL[p.type];ctx.fill()}
  ctx.globalAlpha=1;drawMeter(p);
}
/* carrier meter above a charged particle inside a solar cell: one pip per carrier left */
function drawMeter(p){
  if(p.carriers===null||!p.alive)return;
  const max=Math.max(p.carriers,...[...sim.regs.keys()].map(r=>r.bring)),w=max*7+4,x0=p.x-w/2,y0=p.y-24;
  ctx.fillStyle='rgba(13,17,23,.8)';rrect(ctx,x0,y0-4,w,8,3);ctx.fill();
  for(let i=0;i<max;i++){ctx.fillStyle=i<p.carriers?'#9fc0ff':'rgba(159,192,255,.18)';ctx.fillRect(x0+3+i*7,y0-2,5,4)}
}
function drawLight(){
  for(const f of sim.flashes){
    ctx.globalAlpha=1-f.age/0.5;ctx.strokeStyle=f.col;ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(f.x,f.y,6+f.age*90,0,7);ctx.stroke();ctx.globalAlpha=1;
  }
}
function draw(){
  if(!view)fitCanvas();
  const tv=targetView(),k=0.2; // ease towards the target view
  view.s+=(tv.s-view.s)*k;view.ox+=(tv.ox-view.ox)*k;view.oy+=(tv.oy-view.oy)*k;
  const cw=cv.width,ch=cv.height;
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#0b1018';ctx.fillRect(0,0,cw,ch);
  if(ready('bg')){ // cover the whole screen with the background art
    const sc=Math.max(cw/W,ch/H);ctx.drawImage(IMG.bg,(cw-W*sc)/2,(ch-H*sc)/2,W*sc,H*sc);
  }
  ctx.setTransform(dpr*view.s,0,0,dpr*view.s,dpr*view.ox,dpr*view.oy);
  if(!ready('bg')){
    ctx.strokeStyle='rgba(255,255,255,.04)';ctx.lineWidth=1;
    for(let x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}
    for(let y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
  }
  items.slice().sort((a,b)=>(a.type==='W'||a.type==='T'?1:0)-(b.type==='W'||b.type==='T'?1:0)).forEach(drawItem);
  if(sel&&!sim&&!sel.fixed&&items.includes(sel))drawSelection(sel);
  drawMissions();
  const s=level.source;
  const scol=s.type==='g'?wl2rgb(s.nm||500):COL[s.type];
  ctx.beginPath();ctx.arc(s.x,s.y,11,0,7);ctx.fillStyle=scol;ctx.fill();
  if(selSrc){ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke()}
  drawLaunchArrow(s);
  if(selSrc&&!sim)drawAimHandle(s);
  if(s.type==='g'){ctx.save();ctx.shadowColor=scol;ctx.shadowBlur=14;ctx.fillStyle=scol;ctx.beginPath();ctx.arc(s.x,s.y,9,0,7);ctx.fill();ctx.restore();
  }
  else if(ready(s.type))ctx.drawImage(IMG[s.type],s.x-16,s.y-16,32,32);
  else{ctx.fillStyle='#0d1117';drawRich([{k:s.type}],s.x,s.y,10,'center',true)}
  if(!sim)return;
  drawCarriers();
  for(const p of sim.parts)if(p.role==='effect')drawParticle(p); // effects underneath, main particles on top
  for(const p of sim.parts)if(p.role==='main')drawParticle(p);
  drawLight();drawLabels();
  // bottom-right readout (the buttons sit bottom-left)
  const live=sim.parts.filter(p=>p.alive&&p.type!=='g'),mains=live.filter(p=>p.role==='main'),line=[];
  mains.forEach((p,i)=>{if(i)line.push('   ');line.push({k:p.type},` speed ${Math.hypot(p.vx,p.vy).toFixed(0)}`)});
  if(!mains.length&&live.length)line.push('extras only');
  line.push(`   t ${sim.t.toFixed(1)}s`);
  ctx.fillStyle='#d7dde5';drawRich(line,W-12,H-17,12,'right');
  const extra=[],fxN=live.length-mains.length;
  if(fxN)extra.push(`${fxN} extra particle${fxN>1?'s':''} (faded)`);
  if(extra.length)drawRich([extra.join('   ')],W-12,H-36,12,'right');
}

/* ---------- 5b. goal icons ----------
   electron goal: an oscilloscope (CRO) with a live trace
   neutron goal:  an unstable U-235 nucleus that vibrates
   proton goal:   an alpha particle (He-4) at rest
   "any" goal (sandbox): the round target                                    */
NUC.alpha=['4','2','He'];NUC.U=['235','92','U'];
const clamp01=x=>x<0?0:x>1?1:x,ease=x=>{x=clamp01(x);return x*x*(3-2*x)},seg=(t,a,b)=>clamp01((t-a)/(b-a)),lerp=(a,b,u)=>a+(b-a)*u;
function rrect(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}
function nucleon(c,x,y,r,type){
  const g=c.createRadialGradient(x-r*.35,y-r*.4,r*.1,x,y,r);
  g.addColorStop(0,'#ffffff');g.addColorStop(.45,COL[type]);g.addColorStop(1,type==='p'?'#8a2b2b':'#3f6b22');
  c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,7);c.fill();
}
const ISO=[];for(let i=0;i<15;i++){const a=i*2.39996,r=5*Math.sqrt(i+.3);ISO.push([r*Math.cos(a),r*Math.sin(a),i%3===0?'p':'n'])}
function drawIsotope(c,x,y,s,t,amp){
  c.save();c.translate(x,y);c.scale(s,s);
  const halo=c.createRadialGradient(0,0,6,0,0,36);
  halo.addColorStop(0,`rgba(190,255,120,${.35+.15*Math.sin(t*7)})`);halo.addColorStop(1,'rgba(190,255,120,0)');
  c.fillStyle=halo;c.beginPath();c.arc(0,0,36,0,7);c.fill();
  const w=Math.sin(t*11);c.scale(1+.08*w,1-.08*w); // the whole nucleus wobbles like a liquid drop
  ISO.forEach(([bx,by,ty],i)=>nucleon(c,bx+amp*Math.sin(t*31+i*1.7),by+amp*Math.cos(t*27+i*2.3),6,ty));
  c.restore();
}
const ALPHA=[[-5.5,-5,'n'],[5.5,-5,'p'],[-5.5,5,'p'],[5.5,5,'n']];
function drawAlpha(c,x,y,s,t){
  c.save();c.translate(x,y);c.scale(s,s);
  const halo=c.createRadialGradient(0,0,4,0,0,30);
  halo.addColorStop(0,`rgba(255,230,150,${.3+.08*Math.sin(t*2)})`);halo.addColorStop(1,'rgba(255,230,150,0)');
  c.fillStyle=halo;c.beginPath();c.arc(0,0,30,0,7);c.fill();
  ALPHA.forEach(([bx,by,ty])=>nucleon(c,bx,by,8,ty));
  c.restore();
}
function croLayout(w){const h=w*.72;return{h,sx:-w*.44,sy:-h*.34,sw:w*.62,sh:h*.62}}
function drawCRO(c,x,y,w,t,paintScreen){
  const L=croLayout(w),h=L.h;
  c.save();c.translate(x,y);
  c.fillStyle='#2b313b';c.fillRect(-w*.4,h*.5-2,w*.12,h*.08);c.fillRect(w*.28,h*.5-2,w*.12,h*.08); // feet
  const g=c.createLinearGradient(0,-h/2,0,h/2);g.addColorStop(0,'#6b7587');g.addColorStop(1,'#353c48');
  c.fillStyle=g;rrect(c,-w/2,-h/2,w,h,w*.08);c.fill();c.strokeStyle='#9aa6b5';c.lineWidth=Math.max(1,w*.02);c.stroke();
  c.fillStyle='#14181f';rrect(c,L.sx-w*.03,L.sy-w*.03,L.sw+w*.06,L.sh+w*.06,w*.06);c.fill(); // bezel
  c.save();rrect(c,L.sx,L.sy,L.sw,L.sh,w*.05);c.clip();paintScreen(c,L.sx,L.sy,L.sw,L.sh,t);c.restore();
  for(const ky of[-h*.22,0]){ // knobs
    const kx=w*.33,kr=w*.065,kg=c.createRadialGradient(kx-kr*.3,ky-kr*.3,kr*.1,kx,ky,kr);
    kg.addColorStop(0,'#ffffff');kg.addColorStop(.5,'#c9d1db');kg.addColorStop(1,'#4b5567');
    c.fillStyle=kg;c.beginPath();c.arc(kx,ky,kr,0,7);c.fill();
    c.strokeStyle='#1b2028';c.lineWidth=Math.max(1,w*.012);c.beginPath();c.moveTo(kx,ky);c.lineTo(kx+kr*.7*Math.cos(t*.7+ky),ky+kr*.7*Math.sin(t*.7+ky));c.stroke();
  }
  c.fillStyle='#ffd65a';c.fillRect(w*.26,h*.2,w*.06,h*.08);c.fillStyle='#ff6b6b';c.fillRect(w*.35,h*.2,w*.06,h*.08);
  c.restore();
}
function scopeScreen(c,x,y,w,h,t,bright=1){
  c.fillStyle='#03180c';c.fillRect(x,y,w,h);
  c.strokeStyle='rgba(125,255,154,.15)';c.lineWidth=Math.max(.5,w*.006);
  for(let i=1;i<8;i++){c.beginPath();c.moveTo(x+w*i/8,y);c.lineTo(x+w*i/8,y+h);c.stroke()}
  for(let i=1;i<6;i++){c.beginPath();c.moveTo(x,y+h*i/6);c.lineTo(x+w,y+h*i/6);c.stroke()}
  c.save();c.shadowColor='#7dff9a';c.shadowBlur=Math.max(3,w*.06);c.strokeStyle=`rgba(170,255,190,${bright})`;c.lineWidth=Math.max(1.2,w*.02);
  c.beginPath();
  for(let i=0;i<=60;i++){const u=i/60,px=x+u*w,py=y+h/2+Math.sin(u*Math.PI*4+t*5)*h*.28*(.85+.15*Math.sin(t*3));i?c.lineTo(px,py):c.moveTo(px,py)}
  c.stroke();c.restore();
}
/* the source's aim handle sits just past the arrow tip; drag it to turn the arrow */
function aimHandle(s){const d=17+9+s.speed/30+7+12;return{x:s.x+Math.cos(s.ang)*d,y:s.y+Math.sin(s.ang)*d}}
function drawAimHandle(s){
  const h=aimHandle(s),t=17+9+s.speed/30+7;
  ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.setLineDash([3,3]);
  ctx.beginPath();ctx.arc(s.x,s.y,Math.hypot(h.x-s.x,h.y-s.y),0,7);ctx.globalAlpha=.25;ctx.stroke();ctx.globalAlpha=1;ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(s.x+Math.cos(s.ang)*t,s.y+Math.sin(s.ang)*t);ctx.lineTo(h.x,h.y);ctx.stroke();
  ctx.fillStyle='#fff';ctx.strokeStyle='#4a86d4';ctx.lineWidth=2;ctx.beginPath();ctx.arc(h.x,h.y,7,0,7);ctx.fill();ctx.stroke();
  ctx.restore();
}
/* the source's launch direction: a short headed arrow just outside the sprite */
function drawLaunchArrow(s){
  const c=Math.cos(s.ang),sn=Math.sin(s.ang),r0=17,len=9+s.speed/30,tip=r0+len+7,hw=5.5;
  const col=s.type==='g'?wl2rgb(s.nm||500):COL[s.type];
  ctx.save();ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=2.5;ctx.lineCap='round';
  ctx.shadowColor=col;ctx.shadowBlur=6;
  ctx.beginPath();ctx.moveTo(s.x+c*r0,s.y+sn*r0);ctx.lineTo(s.x+c*(r0+len),s.y+sn*(r0+len));ctx.stroke();
  const bx=s.x+c*(r0+len),by=s.y+sn*(r0+len);
  ctx.beginPath();ctx.moveTo(s.x+c*tip,s.y+sn*tip);ctx.lineTo(bx-sn*hw,by+c*hw);ctx.lineTo(bx+sn*hw,by-c*hw);ctx.closePath();ctx.fill();
  ctx.restore();
}
/* "any" goal: a black hole with a tilted, swirling accretion disk */
function drawBlackHole(c,x,y,r,t){
  const rx=r*1.3,ry=r*.36,hr=r*.46;
  c.save();
  const glow=c.createRadialGradient(x,y,hr,x,y,r*1.7);
  glow.addColorStop(0,'rgba(255,170,90,.35)');glow.addColorStop(.5,'rgba(150,90,255,.12)');glow.addColorStop(1,'rgba(150,90,255,0)');
  c.fillStyle=glow;c.beginPath();c.arc(x,y,r*1.7,0,7);c.fill();
  const disk=c.createLinearGradient(x-rx,y,x+rx,y); // one side brighter, as the disk spins towards us
  disk.addColorStop(0,'rgba(255,120,40,.55)');disk.addColorStop(.5,'rgba(255,200,120,.9)');disk.addColorStop(1,'rgba(255,245,220,1)');
  const half=(a0,a1)=>{c.strokeStyle=disk;c.lineWidth=r*.2;c.beginPath();c.ellipse(x,y,rx,ry,-.18,a0,a1);c.stroke()};
  const clumps=front=>{for(let i=0;i<10;i++){const a=t*1.8+i*.628,sa=Math.sin(a);if((sa>0)!==front)continue;
    const ca=Math.cos(a),px=x+ca*rx*Math.cos(-.18)-sa*ry*Math.sin(-.18),py=y+ca*rx*Math.sin(-.18)+sa*ry*Math.cos(-.18);
    c.fillStyle=`rgba(255,240,210,${.5+.5*(ca+1)/2})`;c.beginPath();c.arc(px,py,r*.06,0,7);c.fill()}};
  half(Math.PI,Math.PI*2);clumps(false); // far side of the disk, behind the hole
  c.save();c.shadowColor='rgba(255,210,150,.9)';c.shadowBlur=r*.35; // photon ring
  c.strokeStyle='rgba(255,225,170,.95)';c.lineWidth=Math.max(1.5,r*.06);c.beginPath();c.arc(x,y,hr*1.12,0,7);c.stroke();c.restore();
  c.fillStyle='#000';c.beginPath();c.arc(x,y,hr,0,7);c.fill(); // event horizon
  c.strokeStyle='rgba(255,200,140,.45)';c.lineWidth=r*.07;c.beginPath();c.arc(x,y-hr*.15,hr*1.35,Math.PI*1.08,Math.PI*1.92);c.stroke(); // disk light bent over the top
  half(0,Math.PI);clumps(true); // near side, in front of the hole
  c.restore();
}
function drawGoal(g){
  const t=performance.now()/1000,need=g.need;
  if(need==='any'){
    ctx.save();ctx.setLineDash([5,5]);ctx.strokeStyle='#ffd65a';ctx.globalAlpha=.45;ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(g.x,g.y,g.r+6,0,7);ctx.stroke();ctx.restore();
    drawBlackHole(ctx,g.x,g.y,g.r,t);
    ctx.fillStyle='#d7dde5';drawRich(['any particle or light'],g.x,g.y+g.r+20,11,'center');
    if(g.minSpeed)drawSpeedBadge(g.x+g.r+18,g.y-g.r-4,g.minSpeed);
    return;
  }
  // faint catch ring in the required particle's colour
  ctx.save();ctx.setLineDash([5,5]);ctx.strokeStyle=COL[need];ctx.globalAlpha=.5;ctx.lineWidth=1.5;
  ctx.beginPath();ctx.arc(g.x,g.y,g.r+6,0,7);ctx.stroke();ctx.restore();
  let label=null;
  if(need==='e')drawCRO(ctx,g.x,g.y,g.r*2.3,t,scopeScreen);
  else if(need==='n'){drawIsotope(ctx,g.x,g.y,1,t,1.4);label='U'}
  else{drawAlpha(ctx,g.x,g.y,1,t);label='alpha'}
  if(label){ctx.fillStyle='#d7dde5';drawRich([{k:label}],g.x,g.y+g.r+20,11,'center')}
  if(g.minSpeed)drawSpeedBadge(g.x+(need==='e'?g.r*1.25:g.r)+18,g.y-(need==='e'?g.r*0.9:g.r)-4,g.minSpeed);
}
/* minimum-speed badge: a small speedometer with the needle near the top, and the speed needed (px/s) under it */
function drawSpeedBadge(x,y,v){
  const t=performance.now()/1000,r=13;
  ctx.save();
  ctx.fillStyle='rgba(13,17,23,.88)';ctx.strokeStyle='#ffb347';ctx.lineWidth=1.8;
  ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.stroke();
  ctx.lineWidth=2.2;ctx.lineCap='round'; // dial: green to red arc
  const a0=Math.PI*0.8,a1=Math.PI*2.2,seg=[['#2ea043',a0,a0+(a1-a0)*.45],['#ffd65a',a0+(a1-a0)*.45,a0+(a1-a0)*.75],['#ff6b6b',a0+(a1-a0)*.75,a1]];
  for(const[c,s,e]of seg){ctx.strokeStyle=c;ctx.beginPath();ctx.arc(x,y+1.5,r-4.5,s,e);ctx.stroke()}
  const na=a0+(a1-a0)*(0.8+0.04*Math.sin(t*6)); // needle near the top, trembling a little
  ctx.strokeStyle='#ffffff';ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x,y+1.5);ctx.lineTo(x+Math.cos(na)*(r-5),y+1.5+Math.sin(na)*(r-5));ctx.stroke();
  ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(x,y+1.5,1.8,0,7);ctx.fill();
  ctx.font='bold 10px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='top';
  ctx.lineWidth=3;ctx.strokeStyle='rgba(13,17,23,.9)';ctx.strokeText('\u2265'+v,x,y+r+3);ctx.fillStyle='#ffb347';ctx.fillText('\u2265'+v,x,y+r+3);
  ctx.restore();
}

