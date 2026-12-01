// Vertical-circulation workspace: live simulation, environment designer and gallery.
import {Tower,SPEC,POLICIES,SCENARIOS,presets,defaultTowerGenome,deriveGroups,skyFloor,validTower,mutateTower,describeTower,clone} from './tower-sim.mjs?v=20261202';
import {drawSection,drawSpaceTime} from './tower-draw.mjs?v=20261202';
import {createTower,N as GRID,centre,glareAt,floorPlan,coreLayout} from './tower-floors.mjs?v=20261202';
import {drawFloor} from './tower-floorview.mjs?v=20261202';
import {fetchWeather,siteClock,SITE} from './realworld.mjs?v=20261202';
import {renderFindings} from './tower-findings.mjs?v=20261202';

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const params=new URLSearchParams(location.search);
const enc=g=>btoa(unescape(encodeURIComponent(JSON.stringify(g)))),dec=s=>JSON.parse(decodeURIComponent(escape(atob(s))));
const fmtTime=t=>`${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}`;

// ---------------------------------------------------------------- worker pool ---
let uid=0;
class Pool{constructor(n){this.n=n;this.build();}
 build(){this.workers=Array.from({length:this.n},()=>new Worker(new URL('./tower-worker.mjs?v=20261202',import.meta.url),{type:'module'}));this.free=[...this.workers];this.queue=[];this.jobs=new Map();
  for(const w of this.workers)w.onmessage=e=>{const j=this.jobs.get(e.data.id);if(!j)return;this.jobs.delete(e.data.id);j.res(e.data);this.free.push(w);this.next();};}
 run(genome,trace=false){return new Promise(res=>{this.queue.push({genome,trace,res});this.next();});}
 next(){while(this.free.length&&this.queue.length){const w=this.free.pop(),j=this.queue.shift(),id=++uid;this.jobs.set(id,j);w.postMessage({cmd:'run',id,genome:j.genome,trace:j.trace,site:siteOpts()});}}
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
 <div class="goalhead">Robots (${R.count})</div><table class="kv"><tr><td>Lift trips finished</td><td>${R.trips} (${R.tripsPerHour}/h)</td></tr><tr><td>Average trip, task to task</td><td>${R.meanTrip} s</td></tr>${R.walkPerTrip!=null?`<tr><td>Walked per trip</td><td>${R.walkPerTrip} m</td></tr>`:''}<tr><td>Average wait</td><td>${R.meanWait} s</td></tr><tr><td>Transfers per trip</td><td>${R.transfers}</td></tr><tr><td>Trips on service lifts</td><td>${R.serviceShare}%</td></tr><tr><td>Held back for the peak</td><td>${R.heldMinutes} robot-min</td></tr></table>${R.floorsMapped!=null?`<div class="goalhead">What robots learned</div><table class="kv"><tr><td>Floors mapped per robot</td><td>${R.floorsMapped}</td></tr><tr><td>Landmarks per robot</td><td>${R.landmarks}</td></tr><tr><td>Typical-floor reuses</td><td>${R.reuse}</td></tr><tr><td>Time to find an unknown lift lobby</td><td>${R.lobbySearchNew} s</td></tr><tr><td>Replans on new obstacles</td><td>${R.replans}</td></tr><tr><td>Tasks behind closed doors</td><td>${R.doorsClosed}</td></tr></table>`:''}
 <div class="goalhead">People and robots together</div><table class="kv"><tr><td>People who shared a car with a robot</td><td>${C.sharedPeoplePct}%</td></tr>${C.encounterPct!=null?`<tr><td>Robot walking time spent squeezing through lobby crowds</td><td>${C.encounterPct}%</td></tr>`:''}<tr><td>People left behind while a robot rode</td><td>${C.blockedByRobot}</td></tr><tr><td>Robot rides shared with people</td><td>${R.sharedRides}</td></tr></table>
 <div class="goalhead">Building</div><table class="kv"><tr><td>Cars / shafts at ground</td><td>${B.cars} / ${B.shaftsGround}</td></tr><tr><td>Largest core</td><td>${B.coreMax} m²</td></tr><tr><td>Usable office area</td><td>${B.net.toLocaleString()} of ${B.gross.toLocaleString()} m² (${B.efficiency}%)</td></tr><tr><td>Lift installation (illustrative)</td><td>≈ $${B.cost}M</td></tr></table>`;}

// ---------------------------------------------------------------- site and time ---
// Every simulation on the page uses the same date and weather, so designs stay comparable.
const STUDY_DATE='2026-03-20';
const site={date:params.get('date')||STUDY_DATE,weather:null,status:'clear-sky model'};
const siteOpts=()=>({date:site.date,weather:site.weather});
const nyToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:SITE.tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
async function loadWeather(){$('#s-info').innerHTML='Loading Open-Meteo weather…';try{const d=new Date(`${site.date}T12:00:00-05:00`);site.weather=await fetchWeather(d);site.status=site.weather.source;}
 catch(e){site.weather=null;site.status=`clear-sky model (weather unavailable: ${e.message})`;}galleryCache=null;if(state.tower.time<1)load(state.genome);else showSite();}
function showSite(){const L=state.tower?.layer;if(!L)return;const c=L.cond,gl=L.glare;$('#s-date').value=site.date;
 $('#s-info').innerHTML=`<b>${siteClock(L.clock())}</b> at ${SITE.name.split(',')[0]} (${SITE.lat.toFixed(3)}°N, ${(-SITE.lon).toFixed(3)}°W)<br>Sun ${c.sun.azimuth.toFixed(0)}° azimuth, ${c.sun.elevation.toFixed(0)}° high · direct ${Math.round(c.dni)} W/m²${c.temp!=null?` · ${c.temp.toFixed(1)} °C`:''}${c.precip?` · rain ${c.precip} mm`:''}<br>Glare inside the ${gl.length?gl.map(g=>`${g.side} façade (${g.depth.toFixed(1)} m deep)`).join(', '):'façades: none now'}${state.genome.scenario==='lunch'?` · lunch trips ×${state.tower.lunchF}`:''}<br><span class="muted">Source: ${c.source}</span>`;}
$('#s-date').onchange=e=>{site.date=e.target.value||STUDY_DATE;site.weather=null;site.status='clear-sky model';galleryCache=null;load(state.genome);};
$('#s-now').onclick=()=>{site.date=nyToday();loadWeather();};$('#s-weather').onclick=loadWeather;

// ---------------------------------------------------------------- simulate ---
const P=presets();const state={genome:params.get('g')?dec(params.get('g')):defaultTowerGenome(),tower:null,running:false,frame:0,floor:null,robot:'robot-0',mode:'truth',follow:true};
function fillForm(g){$('#f-preset').innerHTML=`<option value="">— keep current —</option>`+Object.entries(P).map(([k,v])=>`<option value="${k}">${v.name}</option>`).join('');
 $('#f-tops').value=g.zoneTops.join(', ');$('#f-cars').value=g.cars.join(', ');
 $('#f-sky').innerHTML='<option value="-1">None</option>'+g.zoneTops.slice(0,-1).map((t,i)=>`<option value="${i}">Floor ${t+1} (above zone ${i+1})</option>`).join('');$('#f-sky').value=String(g.sky);
 $('#f-lobby').value=g.lobbyDepth??3;$('#f-svclobby').value=g.serviceLobby??'back';$('#f-fitout').value=g.fitout??'varied';$('#f-maps').value=g.robotMaps??'own';
 $('#f-shuttle').value=g.shuttleCars;$('#f-service').value=g.robotCars;$('#f-robots').value=g.robots;$('#f-seed').value=g.seed;
 $('#f-policy').innerHTML=Object.entries(POLICIES).map(([k,v])=>`<option value="${k}" title="${v.why}">${v.label}</option>`).join('');$('#f-policy').value=g.robotPolicy;
 $('#f-scenario').innerHTML=Object.entries(SCENARIOS).map(([k,v])=>`<option value="${k}" title="${v.why}">${v.label}</option>`).join('');$('#f-scenario').value=g.scenario;}
function readForm(){const nums=s=>s.split(/[,\s]+/).filter(Boolean).map(Number);const g={...state.genome,zoneTops:nums($('#f-tops').value),cars:nums($('#f-cars').value),sky:+$('#f-sky').value,shuttleCars:+$('#f-shuttle').value,robotCars:+$('#f-service').value,
 robotPolicy:$('#f-policy').value,robots:+$('#f-robots').value,lobbyDepth:Math.max(2.4,Math.min(4.5,+$('#f-lobby').value||3)),serviceLobby:$('#f-svclobby').value,fitout:$('#f-fitout').value,robotMaps:$('#f-maps').value,scenario:$('#f-scenario').value,seed:+$('#f-seed').value||1,name:state.genome.name};
 if(g.sky>=g.zoneTops.length-1)g.sky=-1;if(g.sky<0)g.shuttleCars=0;return g;}
$('#f-preset').onchange=e=>{if(!e.target.value)return;fillForm(clone(P[e.target.value]));};
$('#f-tops').onchange=()=>{const g=readForm();fillForm(g);};
$('#f-apply').onclick=()=>{const g=readForm();if(g.robotPolicy==='dedicated'&&g.robotCars<1){$('#f-error').textContent='Dedicated service lifts need at least one robot service lift.';return;}
 if(g.sky>=0&&g.shuttleCars<1){$('#f-error').textContent='A sky lobby needs at least one shuttle car.';return;}
 if(!validTower(g)){$('#f-error').textContent='Zone tops must rise in steps of at least 3 floors and end at 39; one car count (1–8) per zone.';return;}
 $('#f-error').textContent='';const preset=$('#f-preset').value;if(preset)g.name=P[preset].name;else if(JSON.stringify(g)!==JSON.stringify(state.genome))g.name='Custom design';load(g);};
function load(g,{start=false}={}){state.genome=clone(g);state.tower=createTower(state.genome,siteOpts());view3d?.build(state.genome,state.tower.layer);fillFloorSelect();fillRobotSelect();state.running=start;$('#t-start').textContent=start?'Pause':'Start';fillForm(state.genome);
$('#t-scen-label').innerHTML=`<b style="color:#E9EDEA">${g.name??'Design'}</b> · ${SCENARIOS[g.scenario].label} · ${describeTower(g).zones}, ${describeTower(g).sky}, ${describeTower(g).robots}`;
 history.replaceState(null,'',`?g=${enc(state.genome)}${site.date!==STUDY_DATE?`&date=${site.date}`:''}${params.get('ws')?`&ws=${params.get('ws')}`:''}`);showSite();renderSim(true);}
function renderSim(all=false){const t=state.tower,snap=t.snapshot(),L=t.layer,rb=t.robots.find(r=>r.id===state.robot);
 if(state.follow&&rb&&rb.state!=='riding')state.floor=rb.floor;if(state.floor==null)state.floor=rb?.floor??1;
 if(viewMode==='3d'&&view3d)view3d.update(snap,{floor:state.floor,selected:state.robot});else drawSection($('#c-section'),state.genome,snap);$('#t-clock').textContent=fmtTime(t.time);
 if(all||state.frame%3===0)renderFloor();if(all||state.frame%10===0){renderRobot();if(state.frame%60===0)showSite();}
 if(all||state.frame%6===0)drawSpaceTime($('#c-st'),state.genome,t.trace,{window:t.time<600?null:900});
 if(all||state.frame%20===0){$('#t-perf').innerHTML=t.time<60?'<p class="muted">Press Start: measures appear after the first simulated minute.</p>':perfHTML(snap.score);$('#t-score').textContent=t.time<60?'–':snap.score.score.toFixed(1);}
 }
// ---- floor plan and robot card
const flabel=f=>f===0?'G':f===skyFloor(state.genome)?`S${f} sky lobby`:`L${f}`;
function fillFloorSelect(){$('#fl-select').innerHTML=Array.from({length:state.genome.floors},(_,f)=>`<option value="${f}">${flabel(f)}</option>`).reverse().join('');}
function fillRobotSelect(){$('#rb-select').innerHTML=state.tower.robots.map(r=>`<option value="${r.id}">${r.id.replace('robot-','Robot ')}</option>`).join('');if(!state.tower.robots.some(r=>r.id===state.robot))state.robot=state.tower.robots[0]?.id??null;$('#rb-select').value=state.robot??'';}
function setFloor(f,{follow=false}={}){state.floor=Math.max(0,Math.min(state.genome.floors-1,f));state.follow=follow;$('#rb-follow').classList.toggle('on',follow);renderSim(true);}
$('#fl-select').onchange=e=>setFloor(+e.target.value);$('#fl-up').onclick=()=>setFloor(state.floor+1);$('#fl-down').onclick=()=>setFloor(state.floor-1);
$('#rb-select').onchange=e=>{state.robot=e.target.value;setFloor(state.tower.robots.find(r=>r.id===state.robot)?.floor??state.floor,{follow:true});};
$('#rb-follow').onclick=()=>setFloor(state.floor,{follow:!state.follow});
$$('#fl-mode button').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;$$('#fl-mode button').forEach(x=>x.classList.toggle('active',x===b));renderFloor();});
$('#c-floor').onclick=e=>{const L=state.tower.layer,v=state.floorDraw;if(!v)return;const r=e.target.getBoundingClientRect(),x=(e.clientX-r.left-v.ox)/v.s,z=(e.clientY-r.top-v.oy)/v.s;
 let best=null,bd=3;for(const a of state.tower.robots)if(a.floor===state.floor&&a.state!=='riding'){const d=Math.hypot(a.x-x,a.z-z);if(d<bd){bd=d;best=a;}}if(best){state.robot=best.id;$('#rb-select').value=best.id;renderSim(true);}};
function renderFloor(){const L=state.tower.layer,f=state.floor,rb=state.tower.robots.find(r=>r.id===state.robot),view=L.floorView(f),mode=state.mode==='robot'&&rb?'robot':'truth';
 $('#fl-select').value=String(f);const here=view.robots.length,q=view.crowd.length;
 $('#fl-title').textContent=`${flabel(f)}${f>0&&f!==L.S?' · office floor':''}`;
 state.floorDraw=drawFloor($('#c-floor'),view,L.groups,{mode,robot:rb,layer:L,selected:state.robot});
 $('#fl-legend').innerHTML=mode==='robot'?`What <b>${rb.id.replace('robot-','Robot ')}</b> knows about ${flabel(f)}: hatched = never seen, dark = walls and obstacles it has scanned, squares = lift lobbies it remembers (dashed = assumed from a floor with the same core), dots = rooms and the dock. ${rb.maps.has(f)?'':'It has never been here.'}`
  :`${here} robot${here===1?'':'s'} on this floor · ${Math.round(q/2)} people waiting for lifts · coloured lobbies open where a bank stops; grey bays are shafts passing through; green = floor area freed where no shaft passes · amber strips: glare from the low sun. Click a robot to select it.`;}
function renderRobot(){const L=state.tower.layer,a=state.tower.robots.find(r=>r.id===state.robot);if(!a){$('#rb-card').innerHTML='<p class="muted">No robots in this design.</p>';return;}
 const fr=L.frames(a),ds=L.distances(a),st={working:'working on a task',holding:'holding: no lift trips in the peak',toLift:'walking to a lift lobby',transfer:'changing lifts',lobby:'at the lift lobby',waiting:'waiting for a car',riding:'riding',toTask:'walking to its task'}[a.state]??a.state;
 const lob=[...a.landmarks.values()].filter(l=>l.type==='lobby'),floors=[...a.maps.keys()].sort((x,y)=>x-y);
 const mem=Object.entries(a.memory).map(([k,v])=>`${L.groups.find(g=>g.id===k)?.label.split(':')[0]??k} ${Math.round(v)} s`).join(' · ')||'none yet';
 $('#rb-card').innerHTML=`<p class="rb-status"><b>${st}</b>${a.task?` · ${a.task.label}${a.task.f!==a.floor?` (${flabel(a.task.f)})`:''}`:''}</p>
 <div class="rb-cols"><div><div class="goalhead">Where it is, in six frames</div><table class="kv">${[['World (metric)',fr.world],['Floor grid',fr.grid],['Tower',fr.tower],['Topological',fr.topological],['Landmark-relative',fr.landmark],['Geographic',fr.geographic]].map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></div>
 <div><div class="goalhead">How far to its goal</div>${ds?`<table class="kv">${[['Euclidean 3D',ds.euclid],['Grid',ds.grid],['Geodesic',ds.geodesic],['Travel time',ds.time],['Topological',ds.topological]].map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`:'<p class="muted">No task yet.</p>'}
 <div class="goalhead">What it remembers</div><table class="kv"><tr><td>Floors mapped</td><td>${floors.length}: ${floors.map(flabel).join(', ')}</td></tr><tr><td>Lift lobbies known</td><td>${lob.filter(l=>!l.assumed).length} seen, ${lob.filter(l=>l.assumed).length} assumed</td></tr><tr><td>Rooms known</td><td>${[...a.landmarks.values()].filter(l=>l.type==='room').length}</td></tr><tr><td>Typical-floor reuses</td><td>${a.reused??0}</td></tr><tr><td>Wait it expects</td><td>${mem}</td></tr><tr><td>Tasks done</td><td>${a.tasks}</td></tr></table></div></div>`;}
$('#t-start').onclick=()=>{if(state.tower.time>=SPEC.duration)load(state.genome);state.running=!state.running;$('#t-start').textContent=state.running?'Pause':'Start';};
$('#t-reset').onclick=()=>load(state.genome);
let last=performance.now();
function loop(now){const dt=Math.min(.1,(now-last)/1000);last=now;state.frame++;
 if(state.running&&activeWs==='sim'){const t=state.tower,steps=Math.round(+$('#t-speed').value*dt/SPEC.dt);for(let i=0;i<steps&&t.time<SPEC.duration;i++)t.update(SPEC.dt);
  if(t.time>=SPEC.duration){state.running=false;$('#t-start').textContent='Run again';renderSim(true);}else renderSim();}
 cyoaTick(dt);requestAnimationFrame(loop);}

// ---------------------------------------------------------------- 3D view ---
let view3d=null,viewMode=params.get('view')==='section'?'section':'3d';
const SECTION_NOTE='Amber bars: people waiting · teal dots: robots waiting / working · teal outline: robot aboard',V3D_NOTE='Drag to orbit, scroll to zoom, click a floor to open it. Shafts are coloured by zone and stand where the floor plans put them; the selected floor shows its live plan. Amber: people waiting · teal: robots.';
async function setView(mode){viewMode=mode;$$('#view-seg button').forEach(b=>b.classList.toggle('active',b.dataset.view===mode));
 if(mode==='3d'&&!view3d){try{const m=await import('./tower-3d.mjs?v=20261202');view3d=m.createTowerView($('#v3d'),{onPickFloor:f=>setFloor(f)});view3d.build(state.genome,state.tower.layer);}
  catch(e){console.warn('3D view unavailable',e);$('#view-seg [data-view="3d"]').disabled=true;viewMode=mode='section';$$('#view-seg button').forEach(b=>b.classList.toggle('active',b.dataset.view==='section'));}}
 $('#view-note').textContent=mode==='3d'?V3D_NOTE:SECTION_NOTE;$('#v3d').hidden=mode!=='3d';$('.sim-grid').classList.toggle('wide3d',mode==='3d');$('#c-section').hidden=mode==='3d';$('#view-note').textContent=mode==='3d'?V3D_NOTE:SECTION_NOTE;renderSim(true);}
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
 cy.options=['A','B'].map((label,i)=>{const m=mutateTower(cy.parent,cy.round*1000+i*17+7);return {label,genome:m.genome,changes:m.changes,tower:createTower(m.genome,siteOpts()),done:false};});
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
 let items=[];try{items=await (await fetch('tower-gallery.json?v=20261202')).json();}catch{}items=[...items,...userGallery().map(x=>({...x,mine:true}))];galleryCache=items;
 root.innerHTML=items.map((it,i)=>`<div class="sheet gcard" data-i="${i}"><h2>${it.name}${it.mine?' <span class="muted">(yours)</span>':''}</h2><p class="why">${it.why}</p><div class="opt-canvases"><canvas class="sec"></canvas><canvas class="st"></canvas></div><div class="gplan"><canvas class="plan"></canvas><p class="note"></p></div><p class="facts">Simulating…</p><button class="ghost open">Open in Simulate</button></div>`).join('')||'<p class="muted">No environments yet.</p>';
 items.forEach((it,i)=>{const card=root.querySelector(`[data-i="${i}"]`);drawCardPlan(card,it);card.querySelector('.open').onclick=()=>{load(it.genome);showWs('sim');};
  pool.run(it.genome,true).then(r=>{if(!r)return;it.result=r;drawCard(card,it);});});}
// a typical floor of a gallery design, drawn from its plan alone (no simulation needed)
function typicalFloor(g){const G=deriveGroups(g),S=skyFloor(g),L=coreLayout(g,G),f=Math.min(g.floors-1,Math.max(2,Math.round(g.zoneTops[0]/2)));return {f,plan:floorPlan(g,f,G,L),layout:L,S};}
function drawCardPlan(card,it){const c=card.querySelector('.plan');if(!c)return;const t=it.typ??=typicalFloor(it.genome);drawFloor(c,{plan:t.plan,glare:[],crowd:[],robots:[]},null,{layer:{layout:t.layout,S:t.S}});
 card.querySelector('.gplan .note').textContent=`Floor L${t.f}: lift lobbies and shafts coloured by bank, rooms along the façades, desks between.`;}
function drawCard(card,it){drawCardPlan(card,it);const r=it.result;if(!r)return;drawSection(card.querySelector('.sec'),it.genome,r.snap,{compact:true});drawSpaceTime(card.querySelector('.st'),it.genome,r.trace,{compact:true});const d=describeTower(it.genome);
 card.querySelector('.facts').innerHTML=`<b>${d.zones}, ${d.sky}, ${d.robots}</b><br>${perfHTML(r.perf,{short:true})}`;}
function redrawGallery(){if(!galleryCache)return;galleryCache.forEach((it,i)=>{const card=$(`#gallery [data-i="${i}"]`);if(card)drawCard(card,it);});}

// ---------------------------------------------------------------- method + score notes ---
function renderMethod(){$('#method').innerHTML=`
<p>One simulation, one building: a 40-storey office on the Avery Hall site in New York. It answers two questions together: <b>how service robots perceive, remember and move through a tall building</b>, and <b>how its lifts and floor plans should be designed</b> so that robots and people share it well.</p>
<h2>The brief (fixed)</h2><p>40 storeys (ground lobby + 39 floors), 40 × 40 m plates (${SPEC.plate} m²), ${SPEC.floorHeight} m floor to floor, 100 people per office floor, 20 service robots (deliveries, restocking pantries and print rooms, tidying meeting rooms, recharging at the dock). 30 simulated minutes; peak demand between minute ${SPEC.peak[0]/60} and ${SPEC.peak[1]/60}.</p>
<h2>Floors</h2><p>Every floor has a plan on a 0.5 m grid, generated from the lift design. Each lift bank gets a bay in the core: cars face each other across a lift lobby that opens onto a ring corridor. A shaft takes floor area on every floor it passes; its lobby is open only where the bank stops (elsewhere it is closed). Banks that serve different heights share a bay and stack, which frees floor area above them (green in the plan). Outside the core: open-plan desks, and meeting rooms, offices, a pantry and a print room along the façades, seeded per floor; some meeting-room doors are closed. The ground floor has the entrance hall and the robots' charging dock; a sky lobby floor is a hall with a café.</p>
<h2>What the designer may change</h2><table><tr><th>Gene</th><th>Meaning</th></tr><tr><td>Zone tops, cars per zone</td><td>Local lift banks, each serving a band of floors from its lobby</td></tr><tr><td>Sky lobby, shuttle cars</td><td>Upper zones start from a transfer floor reached by express shuttles; their shafts stack above the lower zones'</td></tr><tr><td>Robot service lifts</td><td>0–3 full-height lifts for robots only</td></tr><tr><td>Robot policy</td><td>How robots share passenger lifts: ${Object.values(POLICIES).map(p=>p.label.toLowerCase()).join(', ')}</td></tr><tr><td>Lift lobby depth</td><td>2.4–4.5 m between facing cars: deeper lobbies hold the queue, cost floor area</td></tr><tr><td>Service lift lobby</td><td>On its own side of the core, or next to the passenger lobbies</td></tr><tr><td>Floor fit-out</td><td>Each floor laid out differently, or one repeated typical floor per lift zone (robots can reuse what they learned)</td></tr><tr><td>Robots are given</td><td>Only the floor they work on, the ground and sky lobby plans, or the whole building map (not mutated: a policy, compared in the experiments)</td></tr></table>
<h2>Agents</h2><p><b>People</b> appear at the ground lobby (morning) or on their floor, call a car and ride, changing at the sky lobby when needed; while they wait they stand in the lift lobby (2 per m²) and spill into the corridor. <b>Robots</b> start knowing only the floor they work on (unless the building gives them more maps). They scan with a 2D lidar (8 m, 5 m when dazzled by glare), build an occupancy map of each floor they visit and remember landmarks: lift lobbies by bank, room doors by name, the dock. On a floor whose core matches one they know, they assume the lobbies are in the same place (typical floor) until they see them. They plan with A* on their own map (unknown space is optimistic, crowds and glare cost more), replan when they meet obstacles, and explore frontiers when the goal is not yet known. Before each trip a robot compares routes by walking distance on its map, ride time and the wait it remembers at each bank. <b>Cars</b> are agents too: they collect hall calls in their direction and are assigned by estimated time of arrival.</p>
<h2>Location and distance</h2><p>Each robot has a location in six frames (metric, floor grid, tower floor and zone, topological room or lobby, relative to the nearest known lift lobby, geographic latitude, longitude and height) and five distances to its goal (Euclidean 3D, grid cells and floors, walkable geodesic on its own map, travel time including remembered waits, lift rides). Select a robot in Simulate to see them live.</p>
<h2>Real place and time</h2><p>The tower stands at ${SITE.lat.toFixed(4)}°N, ${(-SITE.lon).toFixed(4)}°W, turned 28.9° with the Manhattan grid. The sun position for the simulated date and time and the direct irradiance (Open-Meteo, measured or forecast, or a clear-sky model) put glare strips inside the sunlit façades above L5; rain or cold cut lunchtime trips out of the building. The study date is ${STUDY_DATE} (clear-sky) so results are reproducible; choose any date or today's live weather under Site and time.</p>
<h2>Lift physics</h2><p>Constant rated speed (chosen from the bank's rise, 1.6–8 m/s), plus per stop: acceleration and braking (v/a, a = ${SPEC.accel} m/s²), doors ${SPEC.doorTime} s, ${SPEC.boardPerson} s per person and ${SPEC.boardRobot} s per robot boarding. A robot takes the space of ${SPEC.robotSize} people. Passenger cars hold ${SPEC.personCap}, shuttles ${SPEC.shuttleCap}, service lifts ${SPEC.serviceCap}.</p>
<h2>Space and cost</h2><p>Each floor's core is ${SPEC.fixedCore} m² of stairs and services, plus ${SPEC.shaftArea} m² for every shaft through the floor, plus ${SPEC.lobbyPerCar} m² of lobby per stopping car at 3 m lobby depth (scaled with depth). A sky lobby floor counts as half usable. Lift cost is an <em>illustrative</em> index per car (base + rise + speed).</p>
<h2>Score</h2>${scoreNote()}
<h2>Limits</h2><p>People are not individually routed inside floors (they queue in the lobbies); robots do not use stairs; no destination dispatch or double-deck cars; neighbouring buildings are not modelled except as shade below L6. An earlier, detailed <a href="floors.html">five-floor model</a> (one robot with 3D lidar and depth camera, furniture and a scene graph) is kept as an archive of the perception study this tower builds on.</p>
<p><a href="SEMANTIC_MODEL.md" target="_blank" rel="noopener">Semantic model</a> · <a href="TOWER.md" target="_blank" rel="noopener">Study write-up</a></p>`;}
function scoreNote(){return `<p>Six measures, each scaled 0–1, weighted and summed to 0–100: average wait (15 s → 1, 60 s → 0, ×0.30), whole journey (60 s → 1, 180 s → 0, ×0.15), robot trip time from one task to the next, walking included (120 s → 1, 420 s → 0, ×0.15), separation (share of people who rode with a robot, people left behind because a robot took the space, and robots squeezing through lobby crowds, ×0.10), usable area (70% → 0, 85% → 1, ×0.15) and lift cost ($10M → 1, $50M → 0, ×0.15). A design that leaves people queuing at the end is multiplied down (×(1 − 3 × share still queuing)).</p>`;}
$('#t-score-note').innerHTML=scoreNote();

// ---------------------------------------------------------------- boot ---
load(state.genome,{start:params.get('autostart')==='1'});if(params.get('speed'))$('#t-speed').value=params.get('speed');
showWs(params.get('ws')||'sim');setView(viewMode);requestAnimationFrame(loop);
window.towerApp={state,load,showWs,cyoaStart,cyoaRound,choose,evolve,evo,cy};
