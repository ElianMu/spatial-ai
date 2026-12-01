// Vertical-circulation workspace: live simulation, environment designer and gallery.
import {Tower,SPEC,POLICIES,SCENARIOS,presets,defaultTowerGenome,deriveGroups,skyFloor,validTower,mutateTower,describeTower,clone} from './tower-sim.mjs?v=20261201';
import {drawSection,drawSpaceTime,drawCore} from './tower-draw.mjs?v=20261201';
import {renderFindings} from './tower-findings.mjs?v=20261201';

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const params=new URLSearchParams(location.search);
const enc=g=>btoa(unescape(encodeURIComponent(JSON.stringify(g)))),dec=s=>JSON.parse(decodeURIComponent(escape(atob(s))));
const fmtTime=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}`;

// ---------------------------------------------------------------- worker pool ---
let uid=0;
class Pool{constructor(n){this.n=n;this.build();}
 build(){this.workers=Array.from({length:this.n},()=>new Worker(new URL('./tower-worker.mjs?v=20261201',import.meta.url),{type:'module'}));this.free=[...this.workers];this.queue=[];this.jobs=new Map();
  for(const w of this.workers)w.onmessage=e=>{const j=this.jobs.get(e.data.id);if(!j)return;this.jobs.delete(e.data.id);j.res(e.data);this.free.push(w);this.next();};}
 run(genome,trace=false){return new Promise(res=>{this.queue.push({genome,trace,res});this.next();});}
 next(){while(this.free.length&&this.queue.length){const w=this.free.pop(),j=this.queue.shift(),id=++uid;this.jobs.set(id,j);w.postMessage({cmd:'run',id,genome:j.genome,trace:j.trace});}}
 stopAll(){for(const w of this.workers)w.terminate();for(const j of this.jobs.values())j.res(null);for(const j of this.queue)j.res(null);this.build();}}
const pool=new Pool(Math.max(2,Math.min(4,(navigator.hardwareConcurrency||4)-1)));

// ---------------------------------------------------------------- performance text ---
const PART_LABEL={wait:'People: waiting',journey:'People: whole journey',robots:'Robots: trip time',separation:'People and robots kept apart',space:'Usable floor area',cost:'Lift cost'};
export function perfHTML(p,{short=false}={}){if(!p)return '<p class="muted">Simulating…</p>';
 const bars=Object.entries(p.parts).map(([k,v])=>`<div class="pbar"><span>${PART_LABEL[k]} <em>×${p.weights[k]}</em></span><i><b style="width:${Math.round(v*100)}%"></b></i><span>${Math.round(v*100)}</span></div>`).join('');
 const P=p.people,R=p.robots,C=p.conflict,B=p.building;
 if(short)return `<b>${p.score.toFixed(1)}</b> score · people wait <b>${P.awt} s</b> on average (95% under ${P.p95} s) · robot trips <b>${R.meanTrip} s</b> (${R.trips} done) · ${C.sharedPeoplePct}% of people shared a car with a robot · ${B.cars} cars, ${B.shaftsGround} shafts at ground, ${B.efficiency}% usable area, ≈$${B.cost}M lifts`;
 return `<div class="scoreline"><b style="font-size:22px">${p.score.toFixed(1)}</b><span>of 100${p.service<1?` · queue penalty ×${p.service}`:''}</span></div>${bars}
 <div class="goalhead">People (${P.population} in the tower)</div><table class="kv"><tr><td>Trips started / finished</td><td>${P.spawned} / ${P.done}</td></tr><tr><td>Average wait for a car</td><td>${P.awt} s</td></tr><tr><td>95th-percentile wait</td><td>${P.p95} s</td></tr><tr><td>Waited over 60 s</td><td>${P.over60}%</td></tr><tr><td>Average door-to-floor journey</td><td>${P.journey} s</td></tr><tr><td>Delivered in the busiest 5 min</td><td>${P.hc5}% of population</td></tr><tr><td>Still in a queue at the end</td><td>${P.queueEnd}</td></tr></table>
 <div class="goalhead">Robots (${R.count})</div><table class="kv"><tr><td>Lift trips finished</td><td>${R.trips} (${R.tripsPerHour}/h)</td></tr><tr><td>Average trip, call to arrival</td><td>${R.meanTrip} s</td></tr><tr><td>Average wait</td><td>${R.meanWait} s</td></tr><tr><td>Transfers per trip</td><td>${R.transfers}</td></tr><tr><td>Trips on service lifts</td><td>${R.serviceShare}%</td></tr><tr><td>Held back for the peak</td><td>${R.heldMinutes} robot-min</td></tr></table>
 <div class="goalhead">People and robots together</div><table class="kv"><tr><td>People who shared a car with a robot</td><td>${C.sharedPeoplePct}%</td></tr><tr><td>People left behind while a robot rode</td><td>${C.blockedByRobot}</td></tr><tr><td>Robot rides shared with people</td><td>${R.sharedRides}</td></tr></table>
 <div class="goalhead">Building</div><table class="kv"><tr><td>Cars / shafts at ground</td><td>${B.cars} / ${B.shaftsGround}</td></tr><tr><td>Largest core</td><td>${B.coreMax} m²</td></tr><tr><td>Usable office area</td><td>${B.net.toLocaleString()} of ${B.gross.toLocaleString()} m² (${B.efficiency}%)</td></tr><tr><td>Lift installation (illustrative)</td><td>≈ $${B.cost}M</td></tr></table>`;}

// ---------------------------------------------------------------- simulate ---
const P=presets();const state={genome:params.get('g')?dec(params.get('g')):defaultTowerGenome(),tower:null,running:false,frame:0};
function fillForm(g){$('#f-preset').innerHTML=`<option value="">— keep current —</option>`+Object.entries(P).map(([k,v])=>`<option value="${k}">${v.name}</option>`).join('');
 $('#f-tops').value=g.zoneTops.join(', ');$('#f-cars').value=g.cars.join(', ');
 $('#f-sky').innerHTML='<option value="-1">None</option>'+g.zoneTops.slice(0,-1).map((t,i)=>`<option value="${i}">Floor ${t+1} (above zone ${i+1})</option>`).join('');$('#f-sky').value=String(g.sky);
 $('#f-shuttle').value=g.shuttleCars;$('#f-service').value=g.robotCars;$('#f-robots').value=g.robots;$('#f-seed').value=g.seed;
 $('#f-policy').innerHTML=Object.entries(POLICIES).map(([k,v])=>`<option value="${k}" title="${v.why}">${v.label}</option>`).join('');$('#f-policy').value=g.robotPolicy;
 $('#f-scenario').innerHTML=Object.entries(SCENARIOS).map(([k,v])=>`<option value="${k}" title="${v.why}">${v.label}</option>`).join('');$('#f-scenario').value=g.scenario;}
function readForm(){const nums=s=>s.split(/[,\s]+/).filter(Boolean).map(Number);const g={...state.genome,zoneTops:nums($('#f-tops').value),cars:nums($('#f-cars').value),sky:+$('#f-sky').value,shuttleCars:+$('#f-shuttle').value,robotCars:+$('#f-service').value,
 robotPolicy:$('#f-policy').value,robots:+$('#f-robots').value,scenario:$('#f-scenario').value,seed:+$('#f-seed').value||1,name:state.genome.name};
 if(g.sky>=g.zoneTops.length-1)g.sky=-1;if(g.sky<0)g.shuttleCars=0;return g;}
$('#f-preset').onchange=e=>{if(!e.target.value)return;fillForm(clone(P[e.target.value]));};
$('#f-tops').onchange=()=>{const g=readForm();fillForm(g);};
$('#f-apply').onclick=()=>{const g=readForm();if(g.robotPolicy==='dedicated'&&g.robotCars<1){$('#f-error').textContent='Dedicated service lifts need at least one robot service lift.';return;}
 if(g.sky>=0&&g.shuttleCars<1){$('#f-error').textContent='A sky lobby needs at least one shuttle car.';return;}
 if(!validTower(g)){$('#f-error').textContent='Zone tops must rise in steps of at least 3 floors and end at 39; one car count (1–8) per zone.';return;}
 $('#f-error').textContent='';const preset=$('#f-preset').value;if(preset)g.name=P[preset].name;else if(JSON.stringify(g)!==JSON.stringify(state.genome))g.name='Custom design';load(g);};
function load(g,{start=false}={}){state.genome=clone(g);view3d?.build(state.genome);state.tower=new Tower(state.genome);state.running=start;$('#t-start').textContent=start?'Pause':'Start';fillForm(state.genome);
 $('#core-floor').max=g.floors-1;$('#t-scen-label').innerHTML=`<b style="color:#E9EDEA">${g.name??'Design'}</b> · ${SCENARIOS[g.scenario].label} · ${describeTower(g).zones}, ${describeTower(g).sky}, ${describeTower(g).robots}`;
 history.replaceState(null,'',`?g=${enc(state.genome)}${params.get('ws')?`&ws=${params.get('ws')}`:''}`);renderSim(true);}
function renderSim(all=false){const t=state.tower,snap=t.snapshot();if(viewMode==='3d'&&view3d)view3d.update(snap);else drawSection($('#c-section'),state.genome,snap);$('#t-clock').textContent=fmtTime(t.time);
 if(all||state.frame%6===0)drawSpaceTime($('#c-st'),state.genome,t.trace,{window:t.time<600?null:900});
 if(all||state.frame%20===0){$('#t-perf').innerHTML=t.time<60?'<p class="muted">Press Start: measures appear after the first simulated minute.</p>':perfHTML(snap.score);$('#t-score').textContent=t.time<60?'–':snap.score.score.toFixed(1);}
 if(all)drawCore($('#c-core'),state.genome,+$('#core-floor').value);}
$('#core-floor').oninput=()=>drawCore($('#c-core'),state.genome,+$('#core-floor').value);
$('#t-start').onclick=()=>{if(state.tower.time>=SPEC.duration)load(state.genome);state.running=!state.running;$('#t-start').textContent=state.running?'Pause':'Start';};
$('#t-reset').onclick=()=>load(state.genome);
let last=performance.now();
function loop(now){const dt=Math.min(.1,(now-last)/1000);last=now;state.frame++;
 if(state.running&&activeWs==='sim'){const t=state.tower,steps=Math.round(+$('#t-speed').value*dt/SPEC.dt);for(let i=0;i<steps&&t.time<SPEC.duration;i++)t.update(SPEC.dt);
  if(t.time>=SPEC.duration){state.running=false;$('#t-start').textContent='Run again';renderSim(true);}else renderSim();}
 cyoaTick(dt);requestAnimationFrame(loop);}

// ---------------------------------------------------------------- 3D view ---
let view3d=null,viewMode=params.get('view')==='section'?'section':'3d';
const SECTION_NOTE='Amber bars: people waiting · teal dots: robots waiting / working · teal outline: robot aboard',V3D_NOTE=$('#view-note').textContent;
async function setView(mode){viewMode=mode;$$('#view-seg button').forEach(b=>b.classList.toggle('active',b.dataset.view===mode));
 if(mode==='3d'&&!view3d){try{const m=await import('./tower-3d.mjs?v=20261201b');view3d=m.createTowerView($('#v3d'));view3d.build(state.genome);}
  catch(e){console.warn('3D view unavailable',e);$('#view-seg [data-view="3d"]').disabled=true;viewMode=mode='section';$$('#view-seg button').forEach(b=>b.classList.toggle('active',b.dataset.view==='section'));}}
 $('#v3d').hidden=mode!=='3d';$('.sim-grid').classList.toggle('wide3d',mode==='3d');$('#c-section').hidden=mode==='3d';$('#view-note').textContent=mode==='3d'?V3D_NOTE:SECTION_NOTE;renderSim(true);}
$$('#view-seg button').forEach(b=>b.onclick=()=>setView(b.dataset.view));

// ---------------------------------------------------------------- workspaces ---
let activeWs='sim';
function showWs(ws){activeWs=ws;$$('.rail button').forEach(b=>b.classList.toggle('active',b.dataset.ws===ws));$$('.ws').forEach(s=>s.classList.toggle('active',s.id===`ws-${ws}`));
 if(ws==='sim')requestAnimationFrame(()=>renderSim(true));if(ws==='gallery')renderGallery();if(ws==='method')renderMethod();if(ws==='findings')renderFindings($('#findings'));if(ws==='designer')requestAnimationFrame(redrawDesigner);}
$$('.rail button').forEach(b=>b.onclick=()=>showWs(b.dataset.ws));
window.addEventListener('resize',()=>{if(activeWs==='sim')renderSim(true);else if(activeWs==='designer')redrawDesigner();else if(activeWs==='gallery')redrawGallery();});

// ---------------------------------------------------------------- designer: choose your own adventure ---
const cy={parent:null,round:0,options:[],lineage:[]};
function cyoaStart(){cy.parent=clone(state.genome);cy.round=0;cy.lineage=[];showLineage();cyoaRound();}
function cyoaRound(){if(!cy.parent)cy.parent=clone(state.genome);cy.round++;
 cy.options=['A','B'].map((label,i)=>{const m=mutateTower(cy.parent,cy.round*1000+i*17+7);return {label,genome:m.genome,changes:m.changes,tower:new Tower(m.genome),done:false};});
 $('#cyoa-round').textContent=`Round ${cy.round} · parent: ${cy.parent.name??'design'} (${describeTower(cy.parent).zones}, ${describeTower(cy.parent).sky}, ${describeTower(cy.parent).robots})`;
 for(const o of cy.options){const box=$(`#opt-${o.label}`);box.querySelector('.changes').textContent=o.changes.join(' · ');}}
function cyoaTick(dt){if(activeWs!=='designer'||!cy.options.length)return;let drew=false;
 for(const o of cy.options){if(o.done)continue;const t=o.tower,steps=Math.round(120*dt/SPEC.dt);for(let i=0;i<steps&&t.time<SPEC.duration;i++)t.update(SPEC.dt);if(t.time>=SPEC.duration){o.done=true;o.perf=t.performance();}drawOption(o);drew=true;}
 return drew;}
function drawOption(o){const box=$(`#opt-${o.label}`),t=o.tower,snap=t.snapshot();drawSection(box.querySelector('.sec'),o.genome,snap,{compact:true});drawSpaceTime(box.querySelector('.st'),o.genome,t.trace,{compact:true,title:`${fmtTime(t.time)} simulated${o.done?' · finished':''}`});
 box.querySelector('.perf').innerHTML=perfHTML(o.done?o.perf:snap.score,{short:true});}
function redrawDesigner(){for(const o of cy.options)drawOption(o);if(evo.best)drawEvoBest();drawChart();}
function choose(label){const o=cy.options.find(x=>x.label===label),other=cy.options.find(x=>x.label!==label);if(!o)return;const sc=x=>(x.perf??x.tower.performance()).score;
 cy.lineage.push({pick:label,changes:o.changes,score:sc(o),other:sc(other)});cy.parent=clone(o.genome);cy.parent.name=`Round ${cy.round} pick`;showLineage();cyoaRound();}
function showLineage(){$('#lineage').innerHTML=cy.lineage.map((l,i)=>`<li><b>Round ${i+1}</b>: kept <b>${l.pick}</b> (${l.score.toFixed(1)} vs ${l.other.toFixed(1)}): ${l.changes.join('; ')}</li>`).join('')||'<li>No choice yet. The parent is the design open in Simulate.</li>';}
$('#cyoa-new').onclick=()=>{if(!cy.parent)cyoaStart();else cyoaRound();};$('#cyoa-restart').onclick=cyoaStart;
$('#opt-A .pick').onclick=()=>choose('A');$('#opt-B .pick').onclick=()=>choose('B');
$('#opt-A .load').onclick=()=>{if(cy.options[0]){load(cy.options[0].genome);showWs('sim');}};$('#opt-B .load').onclick=()=>{if(cy.options[1]){load(cy.options[1].genome);showWs('sim');}};
$$('.seg.big button').forEach(b=>b.onclick=()=>{$$('.seg.big button').forEach(x=>x.classList.toggle('active',x===b));$('#mode-cyoa').hidden=b.dataset.mode!=='cyoa';$('#mode-evo').hidden=b.dataset.mode!=='evo';requestAnimationFrame(redrawDesigner);});

// ---------------------------------------------------------------- designer: evolution ---
const evo={running:false,hist:[],best:null,log:[]};
async function evalAvg(g,trace){const rs=await Promise.all([0,101].map((k,i)=>pool.run({...g,seed:(g.seed+k)%2147483647||1},trace&&i===0)));if(rs.some(r=>!r))return null;
 return {perf:{...rs[0].perf,score:+(rs.reduce((a,x)=>a+x.perf.score,0)/rs.length).toFixed(1),runs:rs.map(x=>x.perf.score)},trace:rs[0].trace,snap:rs[0].snap};}
async function evolve(){if(evo.running){evo.running=false;pool.stopAll();$('#evo-run').textContent='▶ Evolve';return;}
 evo.running=true;$('#evo-run').textContent='■ Stop';const epochs=+$('#evo-epochs').value,lambda=+$('#evo-pop').value;evo.hist=[];evo.log=[];
 const start=clone(state.genome);const r0=await evalAvg(start,true);if(!r0){evo.running=false;return;}evo.best={genome:start,...r0,changes:['starting design']};
 evo.log.push(`Epoch 0: starting design “${start.name??'design'}” scores ${r0.perf.score}`);evo.hist.push({epoch:0,best:r0.perf.score,mean:r0.perf.score,min:r0.perf.score,max:r0.perf.score});drawEvoBest();drawChart();showLog();
 for(let e=1;e<=epochs&&evo.running;e++){const cands=Array.from({length:lambda},(_,i)=>mutateTower(evo.best.genome,e*7919+i*131+3));
  const res=await Promise.all(cands.map(c=>evalAvg(c.genome,true)));if(!evo.running||res.some(x=>!x))break;
  const scores=res.map(x=>x.perf.score);let bi=scores.indexOf(Math.max(...scores));const improved=scores[bi]>evo.best.perf.score;
  if(improved){evo.best={genome:{...cands[bi].genome,name:`Evolved, epoch ${e}`},...res[bi],changes:cands[bi].changes};}
  evo.hist.push({epoch:e,best:evo.best.perf.score,mean:+(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1),min:Math.min(...scores),max:Math.max(...scores)});
  evo.log.push(`Epoch ${e}: ${lambda} variants, ${Math.min(...scores)}–${Math.max(...scores)}. ${improved?`Kept: ${cands[bi].changes.join('; ')} → ${evo.best.perf.score}`:`No improvement; parent stays at ${evo.best.perf.score}`}`);
  drawChart();drawEvoBest();showLog();}
 evo.running=false;$('#evo-run').textContent='▶ Evolve';}
function showLog(){$('#evo-log').innerHTML=evo.log.map(l=>`<li>${l}</li>`).join('');}
function drawEvoBest(){if(!evo.best)return;drawSection($('#evo-sec'),evo.best.genome,evo.best.snap,{compact:true});drawSpaceTime($('#evo-st'),evo.best.genome,evo.best.trace,{compact:true});
 const d=describeTower(evo.best.genome);$('#evo-best').innerHTML=`<b>${d.zones}, ${d.sky}, ${d.robots}</b><br>${perfHTML(evo.best.perf,{short:true})}`;}
function drawChart(){const c=$('#evo-chart');if(!c.offsetWidth)return;const dpr=Math.min(2,devicePixelRatio||1),W2=c.offsetWidth,H2=c.offsetHeight;c.width=W2*dpr;c.height=H2*dpr;const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);
 x.fillStyle='#F9FAF8';x.fillRect(0,0,W2,H2);const h=evo.hist;if(!h.length)return;const pad=34,all=h.flatMap(e=>[e.best,e.min,e.max]),lo=Math.max(0,Math.floor(Math.min(...all)/5)*5-5),hi=Math.min(100,Math.ceil(Math.max(...all)/5)*5+5);
 const X=i=>pad+i*(W2-pad*1.6)/Math.max(1,h.length-1),Y=v=>H2-pad-(v-lo)/(hi-lo)*(H2-pad*1.6);x.font='10px Archivo, sans-serif';
 for(let v=lo;v<=hi;v+=5){x.strokeStyle='#E7EAE6';x.beginPath();x.moveTo(pad,Y(v));x.lineTo(W2-10,Y(v));x.stroke();x.fillStyle='#7C868B';x.fillText(v,8,Y(v)+3);}h.forEach((e,i)=>x.fillText(e.epoch,X(i)-3,H2-pad+14));x.fillText('epoch',W2-44,H2-6);
 x.fillStyle='rgba(79,124,172,.18)';x.beginPath();h.forEach((e,i)=>x[i?'lineTo':'moveTo'](X(i),Y(e.max)));[...h].reverse().forEach((e,j)=>x.lineTo(X(h.length-1-j),Y(e.min)));x.fill();
 for(const [k,col,wd]of [['mean','#4F7CAC',1.5],['best','#127F83',2.5]]){x.strokeStyle=col;x.lineWidth=wd;x.beginPath();h.forEach((e,i)=>x[i?'lineTo':'moveTo'](X(i),Y(e[k])));x.stroke();}
 x.fillStyle='#127F83';x.fillText('best so far',W2-100,14);x.fillStyle='#4F7CAC';x.fillText('epoch mean (band: min–max)',W2-180,26);}
$('#evo-run').onclick=evolve;$('#evo-open').onclick=()=>{if(evo.best){load(evo.best.genome);showWs('sim');}};
$('#evo-export').onclick=()=>{const blob=new Blob([JSON.stringify({brief:{floors:40,peoplePerFloor:100,robots:state.genome.robots},history:evo.hist,log:evo.log,best:evo.best&&{genome:evo.best.genome,perf:evo.best.perf}},null,1)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='tower-evolution.json';a.click();};
$('#evo-keep').onclick=()=>{if(!evo.best)return;const list=userGallery();list.push({name:evo.best.genome.name,why:`Found by evolution from “${state.genome.name}”. Last kept change: ${evo.best.changes.join('; ')}.`,genome:evo.best.genome});try{localStorage.setItem('tower-gallery-user',JSON.stringify(list));}catch{}galleryCache=null;showWs('gallery');};

// ---------------------------------------------------------------- gallery ---
function userGallery(){try{return JSON.parse(localStorage.getItem('tower-gallery-user')||'[]');}catch{return [];}}
let galleryCache=null;
async function renderGallery(){if(galleryCache){redrawGallery();return;}const root=$('#gallery');root.innerHTML='<p class="muted">Loading…</p>';
 let items=[];try{items=await (await fetch('tower-gallery.json?v=20261201')).json();}catch{}items=[...items,...userGallery().map(x=>({...x,mine:true}))];galleryCache=items;
 root.innerHTML=items.map((it,i)=>`<div class="sheet gcard" data-i="${i}"><h2>${it.name}${it.mine?' <span class="muted">(yours)</span>':''}</h2><p class="why">${it.why}</p><div class="opt-canvases"><canvas class="sec"></canvas><canvas class="st"></canvas></div><p class="facts">Simulating…</p><button class="ghost open">Open in Simulate</button></div>`).join('')||'<p class="muted">No environments yet.</p>';
 items.forEach((it,i)=>{const card=root.querySelector(`[data-i="${i}"]`);card.querySelector('.open').onclick=()=>{load(it.genome);showWs('sim');};
  pool.run(it.genome,true).then(r=>{if(!r)return;it.result=r;drawCard(card,it);});});}
function drawCard(card,it){const r=it.result;if(!r)return;drawSection(card.querySelector('.sec'),it.genome,r.snap,{compact:true});drawSpaceTime(card.querySelector('.st'),it.genome,r.trace,{compact:true});const d=describeTower(it.genome);
 card.querySelector('.facts').innerHTML=`<b>${d.zones}, ${d.sky}, ${d.robots}</b><br>${perfHTML(r.perf,{short:true})}`;}
function redrawGallery(){if(!galleryCache)return;galleryCache.forEach((it,i)=>{const card=$(`#gallery [data-i="${i}"]`);if(card)drawCard(card,it);});}

// ---------------------------------------------------------------- method + score notes ---
function renderMethod(){$('#method').innerHTML=`
<p>The five-floor <a href="floors.html">Hearth Tower model</a> shows how one robot, MOMO, discovers a building and its lifts with simulated sensors. This workspace zooms out to the question an architect has to settle first for a tall building: <b>how many lift shafts, in which zones, and how robots share them with people</b>. It simulates floors, cars and queues rather than rooms, so a 40-storey option takes about a tenth of a second and the designer can compare hundreds.</p>
<h2>The brief (fixed)</h2><p>40 storeys (ground lobby + 39 floors), ${SPEC.plate} m² per floor, ${SPEC.floorHeight} m floor to floor, 100 people per office floor, 20 service robots (delivery and cleaning). 30 simulated minutes; peak demand between minute ${SPEC.peak[0]/60} and ${SPEC.peak[1]/60}.</p>
<h2>What the designer may change</h2><table><tr><th>Gene</th><th>Meaning</th></tr><tr><td>Zone tops, cars per zone</td><td>Local lift banks, each serving a contiguous band of floors from its lobby</td></tr><tr><td>Sky lobby, shuttle cars</td><td>Upper zones start from a transfer floor reached by express shuttles; their shafts stack above the lower zones' shafts</td></tr><tr><td>Robot service lifts</td><td>Cars only robots use, stopping at every floor</td></tr><tr><td>Robot policy</td><td>${Object.values(POLICIES).map(p=>`<b>${p.label}</b>: ${p.why}`).join('<br>')}</td></tr></table>
<h2>Agents</h2><p><b>People</b> appear at the ground lobby (morning) or on their floor, call a car and ride, changing at the sky lobby when needed. Their goal is to reach their floor quickly. <b>Robots</b> work on a floor for 1–2.5 minutes, then take a lift to their next task. Each robot remembers how long it waited for each bank and uses that memory to choose between the service lift and the passenger lifts. <b>Cars</b> answer hall calls with the lowest estimated arrival time, collect calls in their direction of travel and return to their lobby when idle.</p>
<h2>Physics and timing</h2><p>Constant rated speed (chosen from the bank's rise, ${'1.6–8'} m/s), plus per stop: acceleration and braking (v/a, a = ${SPEC.accel} m/s²), doors ${SPEC.doorTime} s, ${SPEC.boardPerson} s per person and ${SPEC.boardRobot} s per robot boarding. A robot takes the space of ${SPEC.robotSize} people. Passenger cars hold ${SPEC.personCap}, shuttles ${SPEC.shuttleCap}, service lifts ${SPEC.serviceCap} people-equivalents.</p>
<h2>Space and cost</h2><p>Each floor's core is ${SPEC.fixedCore} m² of stairs and services, plus ${SPEC.shaftArea} m² for every shaft that passes through the floor, plus ${SPEC.lobbyPerCar} m² of lift lobby per car that stops there. A sky lobby floor counts as half usable. Lift cost is an <em>illustrative</em> index per car (base + rise + speed); use it to rank options, not to price them.</p>
<h2>Score</h2>${scoreNote()}
<h2>Limits</h2><p>No walking inside floors (see the 3D model for that), no destination dispatch, no double-deck cars, no stairs. People never refuse to ride with a robot; sharing is measured, not forbidden, except under the separation policies.</p>
<p><a href="SEMANTIC_MODEL.md" target="_blank" rel="noopener">Semantic model</a> · <a href="TOWER.md" target="_blank" rel="noopener">Study write-up</a></p>`;}
function scoreNote(){return `<p>Six measures, each scaled 0–1, weighted and summed to 0–100: average wait (15 s → 1, 60 s → 0, ×0.30), whole journey (60 s → 1, 180 s → 0, ×0.15), robot trip time (60 s → 1, 300 s → 0, ×0.15), separation (share of people who rode with a robot and people left behind because a robot took the space, ×0.10), usable area (70% → 0, 85% → 1, ×0.15) and lift cost ($10M → 1, $50M → 0, ×0.15). A design that leaves people queuing at the end is multiplied down (×(1 − 3 × share still queuing)).</p>`;}
$('#t-score-note').innerHTML=scoreNote();

// ---------------------------------------------------------------- boot ---
load(state.genome,{start:params.get('autostart')==='1'});if(params.get('speed'))$('#t-speed').value=params.get('speed');
showWs(params.get('ws')||'sim');setView(viewMode);requestAnimationFrame(loop);
window.towerApp={state,load,showWs,cyoaStart,cyoaRound,choose,evolve,evo,cy};
