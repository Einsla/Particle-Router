/* Particle Router - the game: screens, equipment, settings panel, win cinematics, input */
/* view: the 960x600 world is scaled to fit the window left of the equipment column.
   When the settings panel is open the view slides left (and shrinks only if it must) so the goal stays clear of the panel. */
const EQW=106,PW=280;
let panelOpen=false,view=null,dpr=1;
function targetView(){
  const vw=innerWidth,vh=innerHeight,aw=vw-EQW;
  let s=Math.min(aw/W,vh/H),ox=(aw-W*s)/2,oy=(vh-H*s)/2;
  if(panelOpen&&level){
    const edge=vw-EQW-PW-16,gx=missionRight()+12;
    if(ox+gx*s>edge){
      ox=edge-gx*s;
      if(ox<0){s=Math.min(s,edge/gx);ox=0;oy=(vh-H*s)/2}
    }
  }
  return{s,ox,oy};
}
/* the right-most edge of the mission objects (goals, detectors, chambers), kept clear of the settings panel */
function missionRight(){
  let x=0;for(const o of level.missions)if(hasArea(o)){const[w,h]=dims(o),a=frameAng(o);x=Math.max(x,o.x+Math.abs(w/2*Math.cos(a))+Math.abs(h/2*Math.sin(a)))}
  return x||W*0.75;
}
function fitCanvas(){
  dpr=devicePixelRatio||1;
  cv.width=Math.round(innerWidth*dpr);cv.height=Math.round(innerHeight*dpr);
  view=targetView();
}
addEventListener('resize',fitCanvas);

/* ---------- 3b. screens, level loading, equipment column and settings panel ---------- */
let screen='loading';
function showScreen(name){
  screen=name;
  for(const id of['loading','home','game'])$(id).classList.toggle('show',id===name);
  if(name==='home')buildHome();
}
/* progress is remembered per level id, so reordering levels in the editor keeps it */
const levelKey=i=>LEVELS[i]&&(LEVELS[i].id||'level-'+i);
/* levels are numbered by position; the sandbox gets no number */
function levelNum(i){let n=0;for(let k=0;k<=i;k++)if(!LEVELS[k].sandbox)n++;return n}
function levelTitle(i){const l=LEVELS[i];return l.sandbox?l.name:levelNum(i)+'. '+l.name}
function loadSolved(){try{JSON.parse(localStorage.getItem('particle-router-solved')||'[]').forEach(i=>{if(typeof i==='string')solved.add(i)})}catch(e){}}
function saveSolved(){if(TEST)return;try{localStorage.setItem('particle-router-solved',JSON.stringify([...solved]))}catch(e){}}
function buildHome(){
  const g=$('levels'),sb=$('sandboxes');g.innerHTML='';sb.innerHTML='';
  LEVELS.forEach((l,i)=>{
    if(l.sandbox){ // its own section below the levels: free play, nothing to solve
      const c=document.createElement('button');c.className='card sbx';
      c.innerHTML=`<div class="num">\u221e</div><div><div class="ttl">${l.name}</div><div class="sub">Free play: every part, no goal, no time limit.</div></div>`;
      c.onclick=()=>{loadLevel(i);showScreen('game');view=targetView()};
      sb.appendChild(c);return;
    }
    const done=solved.has(levelKey(i)),c=document.createElement('button');c.className='card'+(done?' done':'');
    const num=l.sandbox?'\u221e':levelNum(i),title=l.name;
    const parts=l.sandbox?'All parts':Object.keys(l.limits).map(t=>`<img src="${asset(`assets/parts/${ICON[t]}.svg`)}" title="${PART[t].name}" alt="">`).join('');
    c.innerHTML=`<div class="num">${num}</div><div class="ttl">${title}</div><div class="parts">${parts}</div>${done?'<div class="tick">\u2713</div>':''}`;
    c.onclick=()=>{loadLevel(i);showScreen('game');view=targetView()};
    g.appendChild(c);
  });
}
function loadLevel(i){
  if(level)layouts[L]=items.filter(x=>!x.fixed);
  L=i;level=normMissions(clone(LEVELS[i])); // old single goals become one objective
  items=level.fixed.map(f=>Object.assign({ang:0,s:1},PART[f.type].def,f,{fixed:true})).concat(layouts[i]||[]);
  sel=null;selSrc=false;reset();refreshUI();syncSandboxTargets();buildObjectives();
}
/* mission checklist (top of the board): an icon per objective and a tick once it is done */
let objSig='';
const SPEED_ICON='<svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="10.5" fill="#0d1117" stroke="#ffb347" stroke-width="1.8"/><path d="M5.6 15.5A7 7 0 0 1 9 6.2" fill="none" stroke="#2ea043" stroke-width="2.2" stroke-linecap="round"/><path d="M9 6.2A7 7 0 0 1 15 6.2" fill="none" stroke="#ffd65a" stroke-width="2.2" stroke-linecap="round"/><path d="M15 6.2A7 7 0 0 1 18.4 15.5" fill="none" stroke="#ff6b6b" stroke-width="2.2" stroke-linecap="round"/><path d="M12 13L16.5 7.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="13" r="1.6" fill="#fff"/></svg>';
function buildObjectives(){
  const box=$('objs');objSig='';
  const strip=o=>{ // colour band of a "light an LED" objective, drawn like the light detector's strip
    if(o.type!=='light_led'||o.min==null||o.max==null)return'';
    const st=[0,.25,.5,.75,1].map(f=>wl2rgb(o.min+(o.max-o.min)*f)).join(',');
    return`<i class="band" style="background:linear-gradient(90deg,${st})"></i><small>${o.min}\u2013${o.max} nm</small>`;
  };
  // an achievement board: one star per goal, lit gold once it is done
  const speed=o=>o.type==='reach'&&o.minSpeed?`<i class="spd" title="Must arrive at least this fast">${SPEED_ICON}</i><small>\u2265 ${o.minSpeed}</small>`:'';
  const text=o=>o.type==='light_led'&&o.min!=null?'Make an LED glow':o.type==='reach'&&o.minSpeed?objLabel(Object.assign({},o,{minSpeed:0})):objLabel(o);
  box.innerHTML='<div class="bh">Goals</div>'+level.missions.map((o,i)=>`<div class="obj" data-i="${i}"><b class="star">\u2605</b><span>${text(o)}</span>${strip(o)}${speed(o)}</div>`).join('');
  box.style.display=level.missions.length?'':'none';
}
function updateObjectives(){
  const sig=sim?sim.obj.map(o=>o.done?1:0).join(''):'';
  if(sig===objSig)return;objSig=sig;
  $('objs').querySelectorAll('.obj').forEach((d,i)=>d.classList.toggle('done',!!(sim&&sim.obj[i]&&sim.obj[i].done)));
  const all=sim&&sim.obj.length&&sim.obj.every(o=>o.done);$('objs').classList.toggle('all',!!all);
}
function setMsg(t,c){const m=$('msg');m.textContent=t;m.className=t?c:''}
const ICONS={
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>'
};
function setRunIcon(){$('run').innerHTML=(running?ICONS.pause:ICONS.play)+`<span class="lbl">${running?'Pause':'Run'}</span>`}
function reset(){closeWin();sim=null;running=false;setRunIcon();setMsg('');updateButtons()}
function updateButtons(){
  $('del').disabled=!!sim||!sel||!!sel.fixed;
  $('game').classList.toggle('running',!!sim);
}
function refreshUI(){
  $('lvlname').textContent=levelTitle(L)+(TEST?'  (editor test)':''); // the level brief is no longer shown; the goals board says what to do
  const bar=$('equip');bar.innerHTML='';$('tilelbl').classList.remove('show');
  const types=PALETTE.filter(t=>limit(t));
  for(const t of types){
    const lim=limit(t),b=document.createElement('button');b.className='tile';
    b.title=TIP[t]||'';
    b.innerHTML=`<img src="${asset(`assets/parts/${ICON[t]}.svg`)}" alt=""><span class="cnt">${lim===Infinity?'∞':'×'+(lim-used(t))}</span><span class="lbl">${PART[t].name}</span>`;
    b.disabled=!!sim||used(t)>=lim;
    b.onclick=()=>addItem(t);
    b.onmouseenter=()=>{const r=b.getBoundingClientRect(),l=$('tilelbl');l.textContent=PART[t].name;l.style.left=(r.left-10)+'px';l.style.top=(r.top+r.height/2)+'px';l.classList.add('show')};
    b.onmouseleave=()=>$('tilelbl').classList.remove('show');
    bar.appendChild(b);
  }
  if(level.sandbox){ // the Sandbox can also place targets to aim at
    bar.insertAdjacentHTML('beforeend','<div class="sep">Targets</div>');
    for(const t of SANDBOX_TARGETS){
      const b=document.createElement('button');b.className='tile target';b.title=TIP[t]||'';
      b.innerHTML=`<img src="${asset(`assets/parts/${ICON[t]}.svg`)}" alt=""><span class="cnt">∞</span><span class="lbl">${PART[t].name}</span>`;
      b.disabled=!!sim;b.onclick=()=>addItem(t);
      b.onmouseenter=()=>{const r=b.getBoundingClientRect(),l=$('tilelbl');l.textContent=PART[t].name;l.style.left=(r.left-10)+'px';l.style.top=(r.top+r.height/2)+'px';l.classList.add('show')};
      b.onmouseleave=()=>$('tilelbl').classList.remove('show');
      bar.appendChild(b);
    }
  }
  if(!types.length&&!level.sandbox)bar.innerHTML='<div class="none">No parts in this level</div>';
  rebuildProps();
}
$('equip').addEventListener('scroll',()=>$('tilelbl').classList.remove('show'),{passive:true});
/* Sandbox targets (a goal, an orbit chamber) are placed like parts; they become the Sandbox's goals */
const SANDBOX_TARGETS=['reach','orbit'];
function syncSandboxTargets(){
  if(!level.sandbox)return;
  level.missions=items.filter(i=>SANDBOX_TARGETS.includes(i.type));level.goal=level.missions.find(o=>o.type==='reach')||null;
  buildObjectives();
}
function addItem(t){
  const target=SANDBOX_TARGETS.includes(t);
  if(sim||(!target&&used(t)>=limit(t))||(target&&!level.sandbox))return;
  const it=Object.assign({type:t,x:W/2,y:H/2,ang:0},clone(PART[t].def),target&&t==='reach'?{need:'any'}:{});
  items.push(it);sel=it;selSrc=false;syncSandboxTargets();refreshUI();
}
function removeSel(){
  if(sim||!sel||sel.fixed)return;
  items=items.filter(x=>x!==sel);sel=null;syncSandboxTargets();refreshUI();
}
/* the settings panel opens when a placed part (or the sandbox source) is selected */
function rebuildProps(){
  updateButtons();
  const box=$('props'),panel=$('panel');box.innerHTML='';
  if(selSrc&&level.sandbox){
    const s=level.source;
    box.insertAdjacentHTML('beforeend',`<div class="ph"><img src="${asset(`assets/parts/source.svg`)}" alt=""><h2>Particle source</h2></div><p class="desc">Choose which particle is launched and how fast.</p>`);
    addBtns(box,[...['e','p','n'].map(k=>[k,nucHTML(k)]),['g','light']],s.type,v=>s.type=v);
    if(s.type==='g')addSlider(box,'Wavelength',250,900,5,s.nm||500,v=>v+' nm ('+bandName(v)+')',v=>s.nm=v);
    else addSlider(box,'Speed',50,500,10,s.speed,v=>v,v=>s.speed=v);
    box.insertAdjacentHTML('beforeend','<p class="desc">To aim, drag the round handle at the tip of the arrow. Hold Shift to snap to 15° steps.</p>');
    if(sim)box.querySelectorAll('input,button').forEach(e=>e.disabled=true);
    panelOpen=true;panel.classList.add('open');return;
  }
  if(!sel||sel.fixed){panelOpen=false;panel.classList.remove('open');return}
  const it=sel;
  box.insertAdjacentHTML('beforeend',`<div class="ph"><img src="${asset(`assets/parts/${ICON[it.type]}.svg`)}" alt=""><h2>${PART[it.type].name}</h2></div><p class="desc">${DESC[it.type]}</p>`);
  (PANEL[it.type]||OBJPANEL[it.type])(box,it); // sandbox targets use the objective settings
  if(sim)box.querySelectorAll('input,button').forEach(e=>e.disabled=true);
  panelOpen=true;panel.classList.add('open');
}
function updateReadout(){} // the old live readout is gone from the cleaner panel

function onFinish(kind,text){ // called by the engine when a run ends
  setRunIcon();
  if(kind==='win'){setMsg('');solved.add(levelKey(L));saveSolved();refreshUI();startWinFx(sim.winKind)} // cinematic, then the pop-up
  else setMsg(text,kind);
}

function frame(){
  if(running&&sim&&!sim.done){const n=Math.round(4*speedMul);for(let i=0;i<n&&!sim.done;i++)stepSim(1/240)}
  if(screen==='game'){draw();updateObjectives()}requestAnimationFrame(frame);
}

/* ---------- 5c. win cinematics (full-screen overlay; click to skip) ---------- */
const fxc=$('fx'),fctx=fxc.getContext('2d');
const FXDUR={e:3.8,n:4.8,p:4.8,orbit:10,still:4};
const reducedMotion=()=>!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
let fx=null;
function fxRand(seed){let a=seed;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function buildChain(r){ // generations of nuclei spreading outwards; each is split by a neutron from the nearest nucleus of the previous generation
  const nodes=[{x:0,y:0,gen:0,ts:.85,a:r()*6.28,par:null}],counts=[1,3,5,8,12,16];
  for(let k=1;k<counts.length;k++){
    for(let i=0;i<counts[k];i++){
      const a=(i+r()*.8)/counts[k]*Math.PI*2,rad=k/(counts.length-1)*(.9+r()*.12);
      const x=Math.cos(a)*rad,y=Math.sin(a)*rad;
      let best=null,bd=1e9;for(const nd of nodes)if(nd.gen===k-1){const d=Math.hypot(nd.x-x,nd.y-y);if(d<bd){bd=d;best=nd}}
      nodes.push({x,y,gen:k,ts:.85+k*.28+r()*.08,a:r()*6.28,par:best});
    }
  }
  return nodes;
}
function startWinFx(kind){
  if(kind==='light'||!FXDUR[kind]){fx={kind:'light',done:true};showWin();return} // light missions go straight to the pop-up
  if(kind==='orbit'&&reducedMotion())kind='still';
  const pick=kind==='orbit'||kind==='still'?'orbit':'reach';
  const g=level.missions.find(o=>o.type===pick)||level.missions.find(hasArea)||{x:W/2,y:H/2},r=fxRand(7);
  fx={kind,t0:performance.now(),gx:view.ox+g.x*view.s,gy:view.oy+g.y*view.s,gs:view.s,done:false,
      stars:Array.from({length:170},()=>[r()*2-1,r()*2-1,r()]),puffs:Array.from({length:90},()=>[r(),r(),r(),r()])};
  if(kind==='n')fx.chain=buildChain(r);
  if(kind==='orbit'){fx.th=0;fx.last=0;fx.trail=[]}
  fxc.width=Math.round(innerWidth*dpr);fxc.height=Math.round(innerHeight*dpr);
  fxc.style.display='block';requestAnimationFrame(fxFrame);
}
function fxFrame(){
  if(!fx||fx.done)return;
  const dur=FXDUR[fx.kind],t=Math.min((performance.now()-fx.t0)/1000,dur),Wd=innerWidth,Hd=innerHeight;
  fctx.setTransform(dpr,0,0,dpr,0,0);fctx.clearRect(0,0,Wd,Hd);
  try{({e:fxCRO,n:fxFission,p:fxFusion,orbit:fxOrbit,still:fxOrbitStill})[fx.kind](fctx,t,Wd,Hd)}
  catch(err){console.error('win cinematic error',err);fx.done=true;showWin();return} // never leave the player stuck
  if(t>=dur){fx.done=true;showWin();return}
  requestAnimationFrame(fxFrame);
}
fxc.addEventListener('click',()=>{if(fx&&!fx.done)fx.t0=performance.now()-FXDUR[fx.kind]*1000});

/* electron: zoom into the oscilloscope, old-TV power-on, then a glowing phosphor trace */
function fxCRO(c,t,W,H){
  const e=ease(seg(t,0,.9));
  c.fillStyle=`rgba(5,8,12,${.9*e})`;c.fillRect(0,0,W,H);
  const big=Math.min(W*.72,H*.9/.72),w=lerp(fx.gs*69,big,e),x=lerp(fx.gx,W/2,e),y=lerp(fx.gy,H/2,e),L=croLayout(w);
  drawCRO(c,x,y,w,t,(c2,sx,sy,sw,sh)=>{
    if(t<.9){scopeScreen(c2,sx,sy,sw,sh,t,.45);return}
    c2.fillStyle='#000';c2.fillRect(sx,sy,sw,sh);
    if(t<1.45){ // CRT switching on: a line opens out, then the picture
      const a=seg(t,.9,1.1),b=seg(t,1.1,1.45),lw=sw*a,lh=Math.max(2,sh*b);
      c2.save();c2.shadowColor='#fff';c2.shadowBlur=20;c2.fillStyle=b<1?'#effff3':'#7dff9a';
      c2.fillRect(sx+sw/2-lw/2,sy+sh/2-lh/2,lw,lh);c2.restore();return;
    }
    scopeScreen(c2,sx,sy,sw,sh,t,1);
    c2.fillStyle='rgba(170,255,190,.9)';c2.font=`bold ${Math.max(10,Math.round(sh*.075))}px monospace`;c2.textAlign='left';c2.textBaseline='top';
    c2.fillText('SIGNAL LOCKED  ⁰₋₁e',sx+sw*.05,sy+sh*.05);
    for(let i=0;i<300;i++){c2.fillStyle=`rgba(200,255,210,${Math.random()*.2})`;c2.fillRect(sx+Math.random()*sw,sy+Math.random()*sh,2,2)} // static
    c2.fillStyle='rgba(0,0,0,.28)';for(let yy=sy;yy<sy+sh;yy+=3)c2.fillRect(sx,yy,sw,1.2); // scanlines
    const rb=sy+((t*.35)%1)*sh*1.3-sh*.15,gr=c2.createLinearGradient(0,rb-sh*.08,0,rb+sh*.08); // rolling bar
    gr.addColorStop(0,'rgba(180,255,200,0)');gr.addColorStop(.5,'rgba(180,255,200,.12)');gr.addColorStop(1,'rgba(180,255,200,0)');
    c2.fillStyle=gr;c2.fillRect(sx,rb-sh*.08,sw,sh*.16);
    const vg=c2.createRadialGradient(sx+sw/2,sy+sh/2,sh*.3,sx+sw/2,sy+sh/2,sw*.75); // tube vignette
    vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.75)');c2.fillStyle=vg;c2.fillRect(sx,sy,sw,sh);
    c2.fillStyle=`rgba(0,0,0,${Math.random()*.08})`;c2.fillRect(sx,sy,sw,sh); // flicker
  });
  if(t<.95){ // the electron flies into the screen
    const k=ease(seg(t,.3,.95)),tx=x+L.sx+L.sw/2,ty=y+L.sy+L.sh/2,ex=lerp(x-w*.9,tx,k),ey=lerp(y+L.sy+L.sh/2,ty,k),er=lerp(14,3,k);
    const gg=c.createRadialGradient(ex,ey,0,ex,ey,er*3);gg.addColorStop(0,'#ffffff');gg.addColorStop(.3,COL.e);gg.addColorStop(1,'rgba(79,195,247,0)');
    c.fillStyle=gg;c.beginPath();c.arc(ex,ey,er*3,0,7);c.fill();
  }
}

/* neutron: the nucleus splits, neutrons split the next ones, a flash, then a mushroom cloud */
function fxFission(c,t,W,H){
  const cx=W/2,cy=H/2,M=Math.min(W,H),e=ease(seg(t,0,.8));
  if(t<2.75){
    c.fillStyle=`rgba(5,8,12,${.92*e})`;c.fillRect(0,0,W,H);
    const S=M/420,P=nd=>[cx+nd.x*W*.47,cy+nd.y*H*.45];
    for(const nd of fx.chain){ // neutrons in flight from parent to child
      if(!nd.par||t<nd.par.ts||t>=nd.ts)continue;
      const[ax,ay]=P(nd.par),[bx,by]=P(nd),u=(t-nd.par.ts)/(nd.ts-nd.par.ts);
      nucleon(c,lerp(ax,bx,u),lerp(ay,by,u),Math.max(4,6*S),'n');
    }
    for(const nd of fx.chain){
      let[px,py]=P(nd);
      if(nd.gen===0&&t<.85){px=lerp(fx.gx,cx,e);py=lerp(fx.gy,cy,e)}
      if(t<nd.ts){drawIsotope(c,px,py,nd.gen===0?lerp(fx.gs,S*2.2,e):S*.85,t+nd.a,1.6);continue}
      const dt=t-nd.ts,sz=(nd.gen===0?S*2.2:S*.85);
      if(dt<.5){ // flash ring
        c.strokeStyle=`rgba(255,230,160,${1-dt/.5})`;c.lineWidth=3;c.beginPath();c.arc(px,py,8+dt*M*.22,0,7);c.stroke();
        const fl=c.createRadialGradient(px,py,0,px,py,60*sz);fl.addColorStop(0,`rgba(255,250,220,${.9*(1-dt/.5)})`);fl.addColorStop(1,'rgba(255,200,120,0)');
        c.fillStyle=fl;c.beginPath();c.arc(px,py,60*sz,0,7);c.fill();
      }
      const d=dt*M*.07,al=Math.max(0,1-dt/1.4); // two fragments drifting apart
      c.globalAlpha=al;
      for(const sg of[1,-1]){const fx_=px+Math.cos(nd.a)*d*sg,fy=py+Math.sin(nd.a)*d*sg,fg=c.createRadialGradient(fx_,fy,0,fx_,fy,12*sz);
        fg.addColorStop(0,'#fff3c4');fg.addColorStop(.5,'#ff9646');fg.addColorStop(1,'rgba(255,120,40,0)');c.fillStyle=fg;c.beginPath();c.arc(fx_,fy,12*sz,0,7);c.fill()}
      c.globalAlpha=1;
    }
    if(t<.9){ // the incoming neutron
      const k=ease(seg(t,.3,.85));nucleon(c,lerp(-20,cx,k),cy,7,'n');
    }
  }
  if(t>=2.55){ // after the flash: the cloud
    const u=ease(seg(t,2.6,4.8)),gy=H*.84,capY=lerp(gy-M*.05,H*.3,u),cw=lerp(M*.06,M*.24,u),sw=lerp(M*.035,M*.075,u);
    const sky=c.createLinearGradient(0,0,0,gy);sky.addColorStop(0,'#160a07');sky.addColorStop(1,`rgb(${Math.round(lerp(200,120,u))},${Math.round(lerp(90,45,u))},30)`);
    c.fillStyle=sky;c.fillRect(0,0,W,gy);c.fillStyle='#120a08';c.fillRect(0,gy,W,H-gy);
    const ring=Math.max(0,(t-2.6)*W*.4);c.strokeStyle=`rgba(255,200,140,${Math.max(0,.7-(t-2.6)*.3)})`;c.lineWidth=3;c.beginPath();c.ellipse(cx,gy,ring,ring*.1,0,0,7);c.stroke();
    const puff=(x,y,r,glow)=>{const pg=c.createRadialGradient(x-r*.2,y-r*.3,r*.1,x,y,r);
      const R1=Math.round(lerp(150,255,glow)),G1=Math.round(lerp(110,200,glow)),R2=Math.round(lerp(85,210,glow)),G2=Math.round(lerp(58,95,glow));
      pg.addColorStop(0,`rgba(${R1},${G1},95,1)`);pg.addColorStop(.7,`rgba(${R2},${G2},40,.95)`);pg.addColorStop(1,`rgba(${R2},${G2},40,0)`);c.fillStyle=pg;c.beginPath();c.arc(x,y,r,0,7);c.fill()};
    const P=fx.puffs,glow=1-u*.65;
    for(let i=0;i<22;i++){const p=P[i];puff(cx+(p[0]*2-1)*W*.25*u,gy-p[1]*M*.04,M*(.03+p[2]*.04),glow*.4)} // dust skirt
    for(let i=0;i<26;i++){const p=P[22+i],k=i/26;puff(cx+(p[0]-.5)*sw,lerp(gy,capY,k),sw*(.55+p[1]*.5),glow*.6)} // stem
    for(let i=0;i<42;i++){const p=P[48+i],a=p[0]*Math.PI*2; // cap: a rolling torus of puffs
      puff(cx+Math.cos(a)*cw*(.55+.45*p[1]),capY+Math.sin(a)*cw*.32-p[2]*cw*.25,cw*(.28+.22*p[3]),glow*(Math.sin(a)>0?.9:.55))}
    const core=c.createRadialGradient(cx,capY,0,cx,capY,cw*.7);core.addColorStop(0,`rgba(255,240,180,${.85*glow})`);core.addColorStop(1,'rgba(255,150,60,0)');
    c.fillStyle=core;c.beginPath();c.arc(cx,capY,cw*.7,0,7);c.fill();
  }
  const fl=t<2.55?seg(t,2.3,2.55):1-seg(t,2.55,3.2); // white flash
  if(fl>0){c.fillStyle=`rgba(255,252,240,${fl})`;c.fillRect(0,0,W,H)}
}

/* proton: fusion with the alpha particle, a flash, then zoom out to a star that keeps brightening */
function fxFusion(c,t,W,H){
  const cx=W/2,cy=H/2,M=Math.min(W,H),e=ease(seg(t,0,.8));
  c.fillStyle=t<1.4?`rgba(4,5,10,${.92*e})`:'#04050a';c.fillRect(0,0,W,H);
  const z=ease(seg(t,1.4,3.3)),zf=lerp(3.2,1,z); // zooming out: stars drift in from beyond the screen
  if(t>1.2)for(const[sx,sy,b]of fx.stars){const x=cx+sx*W*.6*zf,y=cy+sy*H*.6*zf;c.fillStyle=`rgba(255,255,255,${(.25+.75*b)*seg(t,1.2,1.8)})`;c.fillRect(x,y,1+b*1.6,1+b*1.6)}
  if(t<1.3){
    const S=lerp(fx.gs,M/160,e),ax=lerp(fx.gx,cx,e),ay=lerp(fx.gy,cy,e),m=ease(seg(t,.95,1.25));
    c.save();c.translate(ax,ay);c.scale(S,S);
    ALPHA.forEach(([bx,by,ty])=>nucleon(c,bx*(1-m),by*(1-m),8,ty));
    const k=ease(seg(t,.35,.95));nucleon(c,lerp(-(ax+40)/S,0,k),0,8,'p');
    c.restore();
  }
  const fl=seg(t,.95,1.2)*(1-seg(t,1.3,2.1)); // fusion flash with spinning rays
  if(fl>0){
    const R=M*(.05+.5*seg(t,.95,1.6)),g=c.createRadialGradient(cx,cy,0,cx,cy,R);
    g.addColorStop(0,`rgba(255,255,255,${fl})`);g.addColorStop(.3,`rgba(255,240,170,${fl*.8})`);g.addColorStop(1,'rgba(255,190,80,0)');
    c.fillStyle=g;c.beginPath();c.arc(cx,cy,R,0,7);c.fill();
    c.strokeStyle=`rgba(255,245,200,${fl*.7})`;c.lineWidth=2;
    for(let i=0;i<14;i++){const a=i/14*Math.PI*2+t*1.5;c.beginPath();c.moveTo(cx+Math.cos(a)*R*.15,cy+Math.sin(a)*R*.15);c.lineTo(cx+Math.cos(a)*R*1.2,cy+Math.sin(a)*R*1.2);c.stroke()}
  }
  if(t>1.4){ // the star
    const R=lerp(M*.012,M*.16,ease(seg(t,1.5,3.3))),B=seg(t,2.8,4.8),cr=R*(2.4+B*3);
    const co=c.createRadialGradient(cx,cy,R*.8,cx,cy,cr);co.addColorStop(0,`rgba(255,210,100,${.55+.3*B})`);co.addColorStop(1,'rgba(255,160,60,0)');
    c.fillStyle=co;c.beginPath();c.arc(cx,cy,cr,0,7);c.fill();
    const sg=c.createRadialGradient(cx-R*.2,cy-R*.2,R*.05,cx,cy,R);sg.addColorStop(0,'#ffffff');sg.addColorStop(.45,'#ffe680');sg.addColorStop(1,'#ff9a2e');
    c.fillStyle=sg;c.beginPath();c.arc(cx,cy,R,0,7);c.fill();
    for(let i=0;i<40;i++){const a=Math.random()*6.28,d=Math.sqrt(Math.random())*R*.9;c.fillStyle=`rgba(255,255,230,${Math.random()*.25})`;c.beginPath();c.arc(cx+Math.cos(a)*d,cy+Math.sin(a)*d,R*.06,0,7);c.fill()} // boiling surface
    if(B>0){ // brighter and brighter: additive light spreading out from the star
      c.save();c.globalCompositeOperation='lighter';
      const bl=c.createRadialGradient(cx,cy,R*.5,cx,cy,Math.max(W,H)*(.4+.8*B));
      bl.addColorStop(0,`rgba(255,250,230,${Math.min(1,1.1*B)})`);bl.addColorStop(.5,`rgba(255,215,120,${.75*B})`);bl.addColorStop(1,`rgba(255,170,60,${.35*B*B})`);
      c.fillStyle=bl;c.fillRect(0,0,W,H);c.restore();
    }
  }
}

/* orbit: a small orbit grows (period grows as r^1.5, like planets), then we zoom out to a planet going round a star */
const ORBIT_CAPTION='Same inverse-square law, bigger scale. Real atoms are fuzzier than planet orbits.';
function orbitCaption(c,W,H,a){
  c.save();c.globalAlpha=a;c.font=`600 ${Math.max(15,Math.round(Math.min(W,H)*.028))}px system-ui,sans-serif`;c.textAlign='center';c.textBaseline='middle';
  const w=Math.min(W*.9,c.measureText(ORBIT_CAPTION).width+40),y=H*.86;
  c.fillStyle='rgba(10,14,22,.75)';rrect(c,W/2-w/2,y-22,w,44,22);c.fill();
  c.fillStyle='#e8ecf3';c.fillText(ORBIT_CAPTION,W/2,y);c.restore();
}
function orbitScene(c,W,H,t,z,th,R,trail){
  // z: 0 = atom look (nucleus + electron), 1 = star + planet; R: orbit radius on screen
  const cx=W/2,cy=H/2,M=Math.min(W,H);
  if(z>0)for(const[sx,sy,b]of fx.stars){c.fillStyle=`rgba(255,255,255,${(.2+.7*b)*z})`;c.fillRect(cx+sx*W*.55,cy+sy*H*.55,1+b*1.5,1+b*1.5)}
  c.strokeStyle=`rgba(154,118,255,${.25*(1-z)+.12})`;c.lineWidth=1;c.setLineDash([4,6]);c.beginPath();c.arc(cx,cy,R,0,7);c.stroke();c.setLineDash([]);
  for(let i=1;i<trail.length;i++){ // fading trail
    const a=i/trail.length,p0=trail[i-1],p1=trail[i];
    c.strokeStyle=z<.5?`rgba(79,195,247,${a*.9})`:`rgba(140,200,255,${a*.9})`;c.lineWidth=2+2*a;
    c.beginPath();c.moveTo(cx+Math.cos(p0[0])*p0[1]*R,cy+Math.sin(p0[0])*p0[1]*R);c.lineTo(cx+Math.cos(p1[0])*p1[1]*R,cy+Math.sin(p1[0])*p1[1]*R);c.stroke();
  }
  const sr=lerp(9,M*.07,z); // centre: a nucleus that becomes a star
  const glow=c.createRadialGradient(cx,cy,sr*.4,cx,cy,sr*(2.2+z));
  glow.addColorStop(0,z<.5?'rgba(255,107,107,.55)':'rgba(255,210,100,.6)');glow.addColorStop(1,'rgba(255,160,60,0)');
  c.fillStyle=glow;c.beginPath();c.arc(cx,cy,sr*(2.2+z),0,7);c.fill();
  const sg=c.createRadialGradient(cx-sr*.3,cy-sr*.3,sr*.1,cx,cy,sr);
  sg.addColorStop(0,'#ffffff');sg.addColorStop(.45,z<.5?'#ff8a8a':'#ffe680');sg.addColorStop(1,z<.5?'#8a2b2b':'#ff9a2e');
  c.fillStyle=sg;c.beginPath();c.arc(cx,cy,sr,0,7);c.fill();
  const px=cx+Math.cos(th)*R,py=cy+Math.sin(th)*R,pr=lerp(5,M*.022,z); // the electron becomes a planet
  const pg=c.createRadialGradient(px-pr*.35,py-pr*.35,pr*.1,px,py,pr);
  pg.addColorStop(0,'#ffffff');pg.addColorStop(.5,z<.5?'#4fc3f7':'#5b9bff');pg.addColorStop(1,z<.5?'#1b5d7a':'#1f3f7a');
  c.save();c.shadowColor='#7fc8ff';c.shadowBlur=12;c.fillStyle=pg;c.beginPath();c.arc(px,py,pr,0,7);c.fill();c.restore();
}
function fxOrbit(c,t,W,H){
  const M=Math.min(W,H),e=ease(seg(t,0,.8));
  c.fillStyle=`rgba(4,6,12,${.97*e})`;c.fillRect(0,0,W,H);
  if(t<.3)return;
  // orbit radius grows from small to large; angular speed falls as r^-1.5, so the period grows as r^1.5
  const u=seg(t,.6,6.5),rr=1+3*ease(u),z=ease(seg(t,5,8)),R=M*.06*rr*lerp(1,.55,z);
  const dt=Math.max(0,Math.min(.05,t-fx.last));fx.last=t;
  fx.th+=dt*5.5*Math.pow(rr,-1.5);
  fx.trail.push([fx.th,1]);if(fx.trail.length>70)fx.trail.shift();
  orbitScene(c,W,H,t,z,fx.th,R,fx.trail);
  if(t<5){c.fillStyle='rgba(220,210,255,.8)';c.font=`${Math.max(12,Math.round(M*.022))}px system-ui,sans-serif`;c.textAlign='center';
    c.fillText(`bigger orbit → longer period (T ∝ r¹·⁵)   r ×${rr.toFixed(1)}   T ×${Math.pow(rr,1.5).toFixed(1)}`,W/2,H*.12)}
  orbitCaption(c,W,H,seg(t,7.4,8.4));
}
function fxOrbitStill(c,t,W,H){ // reduced motion: one still frame, no movement
  c.fillStyle='#04060c';c.fillRect(0,0,W,H);
  const M=Math.min(W,H),R=M*.26,tr=[];for(let i=0;i<40;i++)tr.push([-.9+i*.03,1]);
  orbitScene(c,W,H,0,1,.3,R,tr);orbitCaption(c,W,H,1);
}

/* ---------- 5d. win pop-up ---------- */
const WINSUB={orbit:'The particle circled the chamber: a tiny orbit, like a planet round a star.',still:'The particle circled the chamber: a tiny orbit, like a planet round a star.',
  light:'Mission complete: the light did its job.',e:'The electron reached the oscilloscope: signal locked.',n:'The neutron split the unstable nucleus and set off a chain reaction.',p:'The proton fused with the alpha particle and lit up a star.'};
function showWin(){
  const last=level.sandbox,kind=fx?fx.kind:'p';
  $('wtitle').textContent=last?'Goal reached!':'Level complete!';
  $('wsub').textContent=WINSUB[kind];
  $('wNext').innerHTML=last
    ?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>'
    :'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
  $('wNext').title=last?'Keep building':'Next level';
  $('win').classList.add('show');
}
function closeWin(){$('win').classList.remove('show');fx=null;fxc.style.display='none'}
$('wHome').onclick=()=>{closeWin();reset();sel=null;selSrc=false;refreshUI();showScreen('home')};
$('wNext').onclick=()=>{
  closeWin();
  if(level.sandbox){reset();refreshUI();return}
  if(L+1>=LEVELS.length){showScreen('home');return}
  loadLevel(L+1);view=targetView();
};

/* ---------- 6. input ---------- */
function pos(e){const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left-view.ox)/view.s,y:(e.clientY-r.top-view.oy)/view.s}}
cv.addEventListener('pointerdown',e=>{
  if(sim)return;
  const m=pos(e);
  if(level.sandbox){
    const s=level.source;
    if(selSrc){const h=aimHandle(s);if(Math.hypot(m.x-h.x,m.y-h.y)<11){drag={mode:'aim',o:s};cv.setPointerCapture(e.pointerId);return}} // aim the launch arrow
    if(Math.hypot(m.x-s.x,m.y-s.y)<16){selSrc=true;sel=null;drag={mode:'move',o:s,dx:s.x-m.x,dy:s.y-m.y};rebuildProps();cv.setPointerCapture(e.pointerId);return}
  }
  const hd=hitHandle(m);
  if(hd){
    const[w,h]=dims(sel);
    drag={mode:hd.kind,o:sel,hd,st:{x:sel.x,y:sel.y,ang:frameAng(sel),w,h}};
    cv.setPointerCapture(e.pointerId);return;
  }
  selSrc=false;
  for(let i=items.length-1;i>=0;i--){
    const it=items[i];
    if(!it.fixed&&inside(it,m.x,m.y)){
      const changed=sel!==it;sel=it;drag={mode:'move',o:it,dx:it.x-m.x,dy:it.y-m.y};cv.setPointerCapture(e.pointerId);
      if(changed)rebuildProps();
      return;
    }
  }
  sel=null;rebuildProps(); // clicking empty board closes the panel
});
cv.addEventListener('pointermove',e=>{
  const m=pos(e);
  if(!drag){
    if(sim){cv.style.cursor='default';return}
    const hd=hitHandle(m);
    if(selSrc&&level.sandbox){const h=aimHandle(level.source);if(Math.hypot(m.x-h.x,m.y-h.y)<11){cv.style.cursor='grab';return}}
    cv.style.cursor=hd?cursorFor(sel,hd):(items.some(i=>!i.fixed&&inside(i,m.x,m.y))?'move':'default');
    return;
  }
  const o=drag.o;
  if(drag.mode==='move'){o.x=Math.max(0,Math.min(W,m.x+drag.dx));o.y=Math.max(0,Math.min(H,m.y+drag.dy))}
  else if(drag.mode==='size')resizeDrag(o,drag.hd,m,drag.st);
  else if(drag.mode==='aim'){let a=Math.atan2(m.y-o.y,m.x-o.x);if(e.shiftKey)a=Math.round(a/(Math.PI/12))*Math.PI/12;o.ang=a}
  else if(drag.mode==='rot'){
    let a=Math.atan2(m.y-o.y,m.x-o.x)+Math.PI/2;
    if(e.shiftKey)a=Math.round(a/(Math.PI/12))*Math.PI/12;
    o.ang=a;
  }
});
cv.addEventListener('pointerup',()=>{drag=null});
window.addEventListener('keydown',e=>{
  if(screen!=='game')return;
  if(fx){if(e.key==='Enter'&&fx.done)$('wNext').click();return}
  const tag=e.target.tagName;
  if(tag==='SELECT'||tag==='INPUT')return; // don't hijack keys while a control has focus
  if(e.code==='Space'){e.preventDefault();toggleRun()}
  else if(e.key==='Delete'||e.key==='Backspace')removeSel();
  else if(e.key==='Escape'){sel=null;selSrc=false;rebuildProps()}
  else if((e.key==='r'||e.key==='R')&&sel&&!sel.fixed&&!sim&&!isCirc(sel))sel.ang+=(e.shiftKey?-1:1)*Math.PI/12;
});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(b)b.blur()}); // so Space/Delete keep working after a button click
function toggleRun(){
  if(running){running=false;setRunIcon();return}
  if(sim&&sim.done)reset();
  if(!sim){sim=newSim();refreshUI()}
  running=true;setRunIcon();
}
$('run').onclick=toggleRun;
$('reset').onclick=()=>{reset();refreshUI()};
$('del').onclick=removeSel;
$('homeBtn').onclick=()=>{reset();sel=null;selSrc=false;refreshUI();showScreen('home')};
$('pclose').onclick=()=>{sel=null;selSrc=false;rebuildProps()};
$('speed').onclick=()=>{speedMul=speedMul===1?2:speedMul===2?4:1;$('speed').querySelector('.v').innerHTML=speedMul+'&times;'};

/* loading screen: wait for the art (or 5 s at most), with a short minimum so it doesn't just flash */
/* ---------- levels: from levels.json, or from the level editor's "Test" button ---------- */
const TEST=new URLSearchParams(location.search).has('test');
let testStart=0;
function useLevels(doc){
  if(!doc||!Array.isArray(doc.levels))throw new Error('No levels found in the file.');
  // the Sandbox is built into this page (index.html); an old sandbox entry in a levels file is ignored
  LEVELS=doc.levels.filter(l=>!l.sandbox).concat([clone(SANDBOX_LEVEL)]);
}
async function loadLevels(){
  if(TEST){
    const t=JSON.parse(localStorage.getItem('particle-router-test')||'null');
    if(t){useLevels(t);testStart=Math.min(t.start|0,LEVELS.length-1);return}
  }
  const r=await fetch('levels.json',{cache:'no-store'});
  if(!r.ok)throw new Error('levels.json could not be loaded ('+r.status+').');
  useLevels(await r.json());
}
/* opened by double-clicking index.html: the browser blocks reading levels.json, so explain and offer a manual pick */
async function levelsFailed(err){
  const h=LevelFile.local&&LevelFile.supported?await LevelFile.remembered():null;
  $('loadmsg').innerHTML=LevelFile.local
    ?(h?`Opened from your computer. Click below to load <b>${h.name}</b> (the browser asks once).`
       :'Opened from your computer, so the browser needs you to choose <b>levels.json</b> once (it is in the same folder as this page).'+(LevelFile.supported?' After that it is remembered.':''))
    :'Could not read <b>levels.json</b>.<br><small>'+String(err.message||err)+'</small>';
  $('loadmsg').style.display='block';$('pickLevels').style.display='inline-block';
  $('pickLevels').textContent=h?'Load '+h.name:'Choose levels.json\u2026';
  $('pickLevels').onclick=async()=>{
    try{
      let hh=h&&await LevelFile.allow(h,false)?h:null;
      if(!hh&&LevelFile.supported)hh=await LevelFile.pick();
      if(!hh){$('levelsFile').click();return} // other browsers: a plain file chooser every time
      useLevels(await LevelFile.read(hh));$('loadmsg').style.display='none';$('pickLevels').style.display='none';startGame();
    }catch(e){if(e.name!=='AbortError')$('loadmsg').innerHTML='That file could not be loaded: '+e.message}
  };
}
$('levelsFile').onchange=e=>{
  const f=e.target.files[0];if(!f)return;
  f.text().then(t=>{useLevels(JSON.parse(t));$('loadmsg').style.display='none';$('pickLevels').style.display='none';startGame()})
   .catch(err=>{$('loadmsg').innerHTML='That file is not a valid levels file: '+err.message});
};
function startGame(){
  loadSolved();loadLevel(TEST?testStart:0);
  if(TEST){showScreen('game');view=targetView()}else showScreen('home');
}
function boot(){
  const imgs=Object.values(IMG),t0=performance.now();
  let levelsOk=null;
  loadLevels().then(()=>levelsOk=true,err=>{levelsOk=false;levelsFailed(err)});
  (function tick(){
    const el=performance.now()-t0,frac=Math.min(imgs.filter(i=>i.complete).length/imgs.length,el/1200);
    $('bar').style.width=(frac*(levelsOk===null?.9:1)*100).toFixed(0)+'%';
    if(levelsOk===false)return; // waiting for the player to pick a file
    if((frac>=1||el>5000)&&levelsOk)setTimeout(startGame,250);
    else setTimeout(tick,30);
  })();
}
fitCanvas();frame();boot();
