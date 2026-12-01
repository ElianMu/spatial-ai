// One tower, every floor: the floor layer of the Hearth Tower simulation.
//
// tower-sim.mjs moves people and cars between floors. This module gives every one of the 40
// floors a real plan and puts the service robots on it as spatial agents:
//
//  * Plans. Each floor is a 40 × 40 m plate on a 0.5 m grid. Its core is generated from the lift
//    design: a bay per lift bank (cars on both sides of a cul-de-sac lift lobby), stacked where
//    banks serve different heights (sky-lobby zones sit above the zones below them). A shaft takes
//    floor area on every floor it passes; its lobby only where the car stops. Around the core run a
//    ring corridor, open-plan desks, and meeting rooms, offices, a pantry and a print room on the
//    façades (seeded per floor, so floors are similar but not identical). Change the lifts and the
//    plans change with them.
//  * Robots know little. A robot starts knowing only the floor it works on. It scans with a 2D
//    lidar (range 8 m, 5 m when dazzled by glare), builds an occupancy map of each floor it visits,
//    and records landmarks: lift lobbies (by bank), room doors (by name), the charging dock.
//  * Memory is reused. Floors served by the same lift banks have the same core, so on a new floor a
//    robot copies the core and lobby landmarks it learned elsewhere ("typical floor"), marked as
//    assumed until it sees them. It also keeps a running estimate of the wait at each bank.
//  * Planning. A* on the robot's own map (unknown cells are optimistic, known hindrances cost more),
//    replanned when new obstacles appear; frontier exploration when the goal is not yet known.
//    Before each trip it compares routes (passenger banks vs service lift) by walking distance on
//    its map, ride time and the waits it remembers.
//  * People take space. People waiting for a lift fill the lift lobby (2 per m²) and overflow into
//    the corridor; robots squeeze through crowds at a third of their speed, and those seconds are
//    counted as human–robot encounters.
//  * Real place and time. The tower stands on the Avery Hall site (40.808°N, 73.961°W, grid turned
//    28.9°). The sun position for the simulated date and time and the direct irradiance (Open-Meteo,
//    or a clear-sky model) put glare strips inside the sunlit façades; rain or cold keep people in
//    at lunch.
import {SPEC,deriveGroups,skyFloor,prng,Tower,clone,officeFloors} from './tower-sim.mjs?v=20261202';
import {SITE,toGeo,conditionsAt} from './realworld.mjs?v=20261202';

export const RES=.5,PLATE=40,N=80;               // m per cell, m per side, cells per side
export const C={FREE:0,WALL:1,SHAFT:2,DESK:3,CORE:4,CLOSED:5};   // true cell contents
export const Z={OFFICE:0,CORRIDOR:1,LOBBY:2,ROOM:3,CORE:4,RECLAIMED:5,HALL:6,DOCK:7};
const CW=2.6,CD=2.9,RING=1.6,SPINE=2.4,ENDB=4.6,SPEED=1.0,LIDAR=8,LIDAR_GLARE=5,CROWD_SPEED=.35;
const OPAQUE=new Set([C.WALL,C.SHAFT,C.DESK,C.CORE,C.CLOSED]);
export const cellAt=m=>Math.max(0,Math.min(N-1,Math.floor(m/RES)));
export const centre=i=>(i+.5)*RES;
export const id=(i,j)=>j*N+i;
const clampLD=x=>Math.max(2.4,Math.min(4.5,x??3.0));

// ---------------------------------------------------------------- the core ---
// Bay of one lift bank: cars in one or two rows either side of a lobby that opens onto the corridor.
function bayOf(gr,LD){const per=Math.ceil(gr.cars/2),two=gr.cars>1;return {w:(two?2*CD:CD)+LD,d:per*CW+.4,per,two};}

export function coreLayout(g,groups=deriveGroups(g)){const LD=clampLD(g.lobbyDepth),back=(g.serviceLobby??'back')==='back';
 const svc=back?groups.find(gr=>gr.kind==='service'):null,main=groups.filter(gr=>gr!==svc);
 // Banks serving different heights share a slot: their shafts stack.
 const slots=[];for(const gr of [...main].sort((a,b)=>a.lo-b.lo||b.cars-a.cars)){const b=bayOf(gr,LD);
  let s=slots.find(s=>s.groups.every(o=>o.hi<gr.lo||o.lo>gr.hi));if(!s){s={groups:[],w:0,d:0};slots.push(s);}s.groups.push(gr);s.w=Math.max(s.w,b.w);s.d=Math.max(s.d,b.d);}
 const bands={N:[],S:[]};let wN=0,wS=0;for(const s of [...slots].sort((a,b)=>b.w-a.w)){if(wN<=wS){bands.N.push(s);wN+=s.w;}else{bands.S.push(s);wS+=s.w;}}
 const dN=Math.max(0,...bands.N.map(s=>s.d)),dS=Math.max(0,...bands.S.map(s=>s.d));
 const sb=svc?bayOf(svc,LD):null,svcW=sb?sb.d:0,svcD=sb?sb.w:0;
 const endB=Math.max(2.8,Math.min(ENDB,PLATE-2*(RING+1.2)-Math.max(wN,wS)-svcW));
 const W=Math.min(PLATE-2*(RING+1),endB+Math.max(wN,wS)+svcW),D=Math.min(PLATE-2*(RING+1),Math.max(dN+SPINE+dS,svcD+1));
 const x0=(PLATE-W)/2,z0=(PLATE-D)/2,x1=x0+W,z1=z0+D,bays=[];
 const place=(gr,bx,mouth,slotW,slotZ0,slotZ1)=>{const b=bayOf(gr,LD),ox=bx+(slotW-b.w)/2,cars=[],bay={gr,mouth,cars};
  if(mouth==='N'||mouth==='S'){const zA=mouth==='N'?slotZ0:slotZ1-b.d,zB=zA+b.d;Object.assign(bay,{x0:ox,x1:ox+b.w,z0:zA,z1:zB,lobby:{x0:ox+CD,x1:ox+CD+LD,z0:zA,z1:zB}});
   for(let k=0;k<gr.cars;k++){const col=k%2,row=Math.floor(k/2),cx0=col?ox+CD+LD:ox,cz0=mouth==='N'?zA+.2+row*CW:zB-.2-(row+1)*CW;cars.push({x0:cx0,x1:cx0+CD,z0:cz0,z1:cz0+CW,face:col?'W':'E'});}}
  else{const zc=(z0+z1)/2,xa=x1-b.d;Object.assign(bay,{x0:xa,x1,z0:zc-b.w/2,z1:zc+b.w/2,lobby:{x0:xa,x1,z0:zc-(b.two?LD/2:b.w/2-CD),z1:zc+(b.two?LD/2:b.w/2)}});
   for(let k=0;k<gr.cars;k++){const row=k%2,col=Math.floor(k/2),cx0=x1-.2-(col+1)*CW,cz0=row?zc+LD/2:zc-LD/2-CD;cars.push({x0:cx0,x1:cx0+CW,z0:cz0,z1:cz0+CD,face:row?'N':'S'});}}
  for(const c of bay.cars){c.cx=(c.x0+c.x1)/2;c.cz=(c.z0+c.z1)/2;}bays.push(bay);return bay;};
 const slotRects=[];
 let bx=x0+endB;for(const s of bands.N){for(const gr of s.groups)place(gr,bx,'N',s.w,z0,z1);slotRects.push({x0:bx,x1:bx+s.w,z0,z1:z0+s.d,groups:s.groups});bx+=s.w;}
 bx=x0+endB;for(const s of bands.S){for(const gr of s.groups)place(gr,bx,'S',s.w,z0,z1);slotRects.push({x0:bx,x1:bx+s.w,z0:z1-s.d,z1,groups:s.groups});bx+=s.w;}
 if(svc){const b=place(svc,0,'E',0,z0,z1);slotRects.push({x0:b.x0,x1:b.x1,z0:b.z0,z1:b.z1,groups:[svc]});}
 const spine={x0,x1:x1-svcW,z0:z0+dN,z1:Math.min(z1,z0+dN+SPINE)};
 return {x0,x1,z0,z1,LD,back,bays,slots:slotRects,endBlock:{x0,x1:x0+endB,z0,z1},spine};}

// ---------------------------------------------------------------- one floor plan ---
const ROOM_KINDS={meeting:'Meeting room',office:'Office',pantry:'Pantry',print:'Print room',quiet:'Quiet room'};
function fillRect(arr,r,v,pred){const i0=cellAt(r.x0+1e-6),i1=cellAt(r.x1-1e-6),j0=cellAt(r.z0+1e-6),j1=cellAt(r.z1-1e-6);
 for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const x=centre(i),z=centre(j);if(x<r.x0||x>r.x1||z<r.z0||z>r.z1)continue;const k=id(i,j);if(!pred||pred(k))arr[k]=v;}}
const label=(f,S)=>f===0?'G':f===S?`S${f}`:`L${f}`;

const hashStr=t=>{let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return h;};
// fitout 'repeated': every office floor with the same core gets the same fit-out (closed doors still vary).
export function floorPlan(g,f,groups=deriveGroups(g),layout=coreLayout(g,groups)){const S=skyFloor(g),rep=g.fitout==='repeated'&&f>0&&f!==S,sig=groups.map(gr=>(f>=gr.lo&&f<=gr.hi?1:0)+(gr.set.has(f)?2:0)).join(''),
  r=prng((g.seed||1)*977+(rep?hashStr(sig)%100000+1000:f)*7919),rc=prng((g.seed||1)*131+f*523);
 const grid=new Uint8Array(N*N),zone=new Uint8Array(N*N),tag=new Int16Array(N*N).fill(-1),rooms=[],lobbies=[],plan={f,label:label(f,S),grid,zone,tag,rooms,lobbies,doors:[]};
 for(let i=0;i<N;i++){grid[id(i,0)]=grid[id(i,N-1)]=grid[id(0,i)]=grid[id(N-1,i)]=C.WALL;}
 const L=layout;
 // core: solid, then carve the bays
 fillRect(zone,L,Z.CORRIDOR);for(const r of [L.endBlock,L.spine,...L.slots]){fillRect(grid,r,C.CORE);fillRect(zone,r,Z.CORE);}
 for(const s of L.slots){if(!s.groups.some(gr=>f>=gr.lo&&f<=gr.hi)){fillRect(grid,s,C.FREE);fillRect(zone,s,Z.RECLAIMED);}}
 L.bays.forEach((b,bi)=>{const gr=b.gr;if(!(f>=gr.lo&&f<=gr.hi))return;fillRect(grid,b,C.CORE);
  for(const c of b.cars)fillRect(grid,c,C.SHAFT);
  if(gr.set.has(f)){fillRect(grid,b.lobby,C.FREE);fillRect(zone,b.lobby,Z.LOBBY);fillRect(tag,b.lobby,bi);
   const mouth=b.mouth==='N'?{x:(b.lobby.x0+b.lobby.x1)/2,z:b.z0-.4}:b.mouth==='S'?{x:(b.lobby.x0+b.lobby.x1)/2,z:b.z1+.4}:{x:b.x1+.4,z:(b.lobby.z0+b.lobby.z1)/2};
   const inside=b.mouth==='N'?{x:mouth.x,z:b.z0+.8}:b.mouth==='S'?{x:mouth.x,z:b.z1-.8}:{x:b.x1-.8,z:mouth.z};
   lobbies.push({bay:bi,group:gr.id,label:gr.label,kind:gr.kind,mouth,inside,rect:b.lobby});}
  else{fillRect(grid,b.lobby,C.CLOSED);}});
 // ring corridor
 const ring={x0:L.x0-RING,x1:L.x1+RING,z0:L.z0-RING,z1:L.z1+RING};fillRect(zone,ring,Z.CORRIDOR,k=>zone[k]===Z.OFFICE);
 const add=(kind,name,rect,door,closed=false)=>{const room={id:`${plan.label}-${kind}-${rooms.length}`,kind,name,rect,door,closed,f};
  fillRect(grid,rect,C.WALL);const inner={x0:rect.x0+RES,x1:rect.x1-RES,z0:rect.z0+RES,z1:rect.z1-RES};fillRect(grid,inner,C.FREE);fillRect(zone,rect,Z.ROOM);fillRect(tag,inner,rooms.length);
  for(let i=0;i<N;i++){grid[id(i,0)]=grid[id(i,N-1)]=C.WALL;grid[id(0,i)]=grid[id(N-1,i)]=C.WALL;}
  const dk=id(cellAt(door.x),cellAt(door.z));grid[dk]=closed?C.CLOSED:C.FREE;zone[dk]=Z.ROOM;tag[dk]=rooms.length;plan.doors.push({k:dk,room:rooms.length});
  room.goal={x:(inner.x0+inner.x1)/2,z:(inner.z0+inner.z1)/2};rooms.push(room);};
 if(f===0){// ground lobby: entrance hall, reception, robot dock
  fillRect(zone,{x0:0,x1:PLATE,z0:0,z1:PLATE},Z.HALL,k=>zone[k]===Z.OFFICE);
  for(let i=cellAt(17);i<=cellAt(23);i++)grid[id(i,N-1)]=C.FREE;
  fillRect(grid,{x0:14,x1:26,z0:PLATE-7.5,z1:PLATE-6.5},C.DESK);
  plan.dock={x:3,z:20};fillRect(zone,{x0:1,x1:5,z0:17,z1:23},Z.DOCK);
  plan.entrance={x:20,z:PLATE-1};}
 else if(f===S){fillRect(zone,{x0:0,x1:PLATE,z0:0,z1:PLATE},Z.HALL,k=>zone[k]===Z.OFFICE);
  for(const [x,z]of [[6,6],[30,6],[6,32],[30,32]])fillRect(grid,{x0:x,x1:x+3.5,z0:z,z1:z+1.2},C.DESK);
  add('pantry','Sky café',{x0:1,x1:9,z0:PLATE-8,z1:PLATE-.5},{x:9,z:PLATE-4});}
 else{// office floor: rooms on the north and south façades, desks in between
  const kinds=['pantry','print',...Array.from({length:10},()=>r.u()<.55?'meeting':r.u()<.6?'office':'quiet')];
  for(let a=kinds.length-1;a>0;a--){const b=r.int(a+1);[kinds[a],kinds[b]]=[kinds[b],kinds[a]];}
  let ki=0;for(const side of ['N','S']){const depth=Math.min(5.5,(side==='N'?ring.z0:PLATE-ring.z1)-2.4);if(depth<3)continue;
   for(let x=.5;x+6.3<=PLATE-.4;x+=6.5){if(r.u()<.3)continue;const kind=kinds[ki++%kinds.length],rect=side==='N'?{x0:x,x1:x+6.3,z0:0,z1:depth}:{x0:x,x1:x+6.3,z0:PLATE-depth,z1:PLATE};
    const dx=x+1+r.u()*4.3,door=side==='N'?{x:dx,z:depth-RES/2}:{x:dx,z:PLATE-depth+RES/2};
    add(kind,`${ROOM_KINDS[kind]} ${plan.label}.${rooms.length+1}`,rect,door,kind==='meeting'&&rc.u()<.3);}}
  // desks: 3.2 × 1.6 m clusters with 1.6 m aisles, only where they leave every door and the corridor reachable
  const free=(x0,x1,z0,z1)=>{for(let j=cellAt(z0);j<=cellAt(z1-1e-6);j++)for(let i=cellAt(x0);i<=cellAt(x1-1e-6);i++){const k=id(i,j);if(grid[k]!==C.FREE||zone[k]!==Z.OFFICE)return false;}return true;};
  const ox=1.6+r.u()*1.6,oz=1.6+r.u()*1.2;
  for(let z=oz;z+1.6<PLATE-1;z+=2.8)for(let x=ox;x+3.2<PLATE-1;x+=4.4)if(free(x-.9,x+4.1,z-.9,z+2.5))fillRect(grid,{x0:x,x1:x+3.2,z0:z,z1:z+1.6},C.DESK);
  for(let x=ox;x+1.6<PLATE-1;x+=2.8)for(let z=oz;z+3.2<PLATE-1;z+=4.4)if(free(x-.9,x+2.5,z-.9,z+4.1))fillRect(grid,{x0:x,x1:x+1.6,z0:z,z1:z+3.2},C.DESK);}
 // office zone desk spots (delivery targets): free office cells next to a desk
 const spots=[];for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){const k=id(i,j);if(grid[k]!==C.FREE||zone[k]!==Z.OFFICE)continue;if(grid[k+1]===C.DESK||grid[k-1]===C.DESK||grid[k+N]===C.DESK||grid[k-N]===C.DESK)spots.push(k);}
 plan.spots=spots;
 // reachability from the corridor (closed doors stay shut)
 const seen=new Uint8Array(N*N),q=[];const start=lobbies[0]?id(cellAt(lobbies[0].mouth.x),cellAt(lobbies[0].mouth.z)):id(cellAt(ring.x0-.3),cellAt(20));q.push(start);seen[start]=1;
 while(q.length){const k=q.pop();for(const d of [1,-1,N,-N]){const n=k+d;if(n<0||n>=N*N||seen[n]||grid[n]!==C.FREE)continue;seen[n]=1;q.push(n);}}
 plan.reach=seen;plan.spots=spots.filter(k=>seen[k]);
 if(!plan.spots.length)for(let k=0;k<N*N;k++)if(seen[k]&&(zone[k]===Z.OFFICE||zone[k]===Z.HALL))plan.spots.push(k);
 return plan;}

// ---------------------------------------------------------------- search ---
class Heap{constructor(){this.a=[];}push(k,p){const a=this.a;a.push([p,k]);let i=a.length-1;while(i){const u=(i-1)>>1;if(a[u][0]<=a[i][0])break;[a[u],a[i]]=[a[i],a[u]];i=u;}}
 pop(){const a=this.a,top=a[0],l=a.pop();if(a.length){a[0]=l;let i=0;for(;;){const L=2*i+1,R=L+1;let m=i;if(L<a.length&&a[L][0]<a[m][0])m=L;if(R<a.length&&a[R][0]<a[m][0])m=R;if(m===i)break;[a[m],a[i]]=[a[i],a[m]];i=m;}}return top[1];}
 get size(){return this.a.length;}}
// A* on a cost array (Infinity = blocked). 8-connected, no corner cutting.
export function astar(from,to,cost,maxNodes=N*N){if(!(from>=0&&from<N*N&&to>=0&&to<N*N))return null;if(from===to)return [from];const g=new Float32Array(N*N).fill(Infinity),prev=new Int32Array(N*N).fill(-1),done=new Uint8Array(N*N),h=new Heap(),ti=to%N,tj=(to/N)|0;
 const H=k=>{const di=Math.abs(k%N-ti),dj=Math.abs(((k/N)|0)-tj);return Math.max(di,dj)+.414*Math.min(di,dj);};g[from]=0;h.push(from,H(from));let n=0;
 while(h.size){const k=h.pop();if(done[k])continue;done[k]=1;if(k===to||n++>maxNodes)break;const i=k%N,j=(k/N)|0;
  for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){if(!di&&!dj)continue;const ni=i+di,nj=j+dj;if(ni<0||nj<0||ni>=N||nj>=N)continue;const nk=nj*N+ni;
   if(di&&dj&&(cost[j*N+ni]===Infinity||cost[nj*N+i]===Infinity))continue;const c=cost[nk];if(c===Infinity)continue;const ng=g[k]+c*(di&&dj?1.414:1);
   if(ng<g[nk]){g[nk]=ng;prev[nk]=k;h.push(nk,ng+H(nk));}}}
 if(prev[to]<0)return null;const path=[to];let k=to;while(k!==from){k=prev[k];if(k<0||path.length>N*N)return null;path.push(k);}return path.reverse();}

// ---------------------------------------------------------------- real place and time ---
const RAD=Math.PI/180;
// Façade normals in the building frame (x east-ish, z south-ish, rotated with the Manhattan grid).
const FACADES={N:{x:0,z:-1},S:{x:0,z:1},W:{x:-1,z:0},E:{x:1,z:0}};
export const SCENARIO_CLOCK={morning:[8,30],lunch:[12,15],day:[15,0]};
// The instant the simulation starts: a date (YYYY-MM-DD, New York) at the scenario's time.
export function startInstant(date,scenario){const [y,m,d]=date.split('-').map(Number),[hh,mm]=SCENARIO_CLOCK[scenario]??[8,30];
 const guess=Date.UTC(y,m-1,d,hh+5,mm);const off=new Intl.DateTimeFormat('en-US',{timeZone:SITE.tz,hour:'2-digit',hourCycle:'h23'}).format(new Date(guess));return new Date(guess-(Number(off)-hh)*3600000);}
// Glare: low, strong direct sun reaches deep inside a glazed façade (floors above L5; lower floors are shaded by the neighbours).
export function glareAt(cond){const out=[];if(!(cond.dni>180&&cond.sun.elevation>2&&cond.sun.elevation<38))return out;
 for(const [side,n]of Object.entries(FACADES)){const cos=cond.vector.x*n.x+cond.vector.z*n.z;if(cos<.3)continue;out.push({side,depth:Math.max(1,Math.min(6,2.9/Math.tan(cond.sun.elevation*RAD)*cos)),cos:+cos.toFixed(2)});}
 return out;}
// Weather keeps people in at lunch: rain or cold cut trips out of the building, a mild dry day adds some.
export function lunchFactor(cond){if(cond.precip>0.2||(cond.temp!=null&&cond.temp<4))return .7;if(cond.temp!=null&&cond.temp>=15&&cond.temp<=26&&(cond.cloud??0)<70)return 1.15;return 1;}

// ---------------------------------------------------------------- the floor layer ---
const MAPV={UNKNOWN:0,FREE:1,OCC:2};
export class FloorLayer{
 constructor(tower,opts={}){this.t=tower;const g=tower.g;this.g=g;this.groups=tower.groups;this.S=tower.S;this.layout=coreLayout(g,this.groups);this.plans=new Map();
  this.rr=prng(g.seed*53+5);this.date=opts.date??'2026-03-20';this.weather=opts.weather??null;this.reuse=opts.memoryReuse!==false;this.prior=opts.priorMaps??({own:'home',transfer:'transfer',building:'all'})[g.robotMaps]??'home';
  this.clock0=startInstant(this.date,g.scenario);this.cond=conditionsAt(this.clock0,this.weather);this.glare=glareAt(this.cond);this.nextSky=60;
  this.crowd=new Map();this.crowdT=-1;this.occ=new Map();tower.lunchF=lunchFactor(this.cond);
  this.stats={encounterSeconds:0,walkSeconds:0,walk:0,lobbySearch:[],reuse:0,replans:0,doorsClosed:0,floorTasks:0,trips:[]};
  for(const a of tower.robots)this.initRobot(a);}
 plan(f){let p=this.plans.get(f);if(!p){p=floorPlan(this.g,f,this.groups,this.layout);this.plans.set(f,p);}return p;}
 clock(){return new Date(this.clock0.getTime()+this.t.time*1000);}
 // ---- robots
 initRobot(a){const p=this.plan(a.floor);a.maps=new Map();a.landmarks=new Map();a.known=new Set();a.walked=0;a.path=null;a.plan=null;a.scanT=0;a.pending=null;a.mode='task';
  const k=a.floor===0&&p.dock?id(cellAt(p.dock.x),cellAt(p.dock.z)):this.rr.pick(p.spots.length?p.spots:[id(cellAt(2),cellAt(20))]);a.x=centre(k%N);a.z=centre((k/N)|0);
  // A robot knows the floor it works on (it has mapped it before), nothing else.
  this.learnWholeFloor(a,a.floor);
  // priorMaps 'transfer': the building shares the plans of its unique floors (ground hall, sky lobby); 'all': every floor.
  if(this.prior==='transfer'){this.learnWholeFloor(a,0);if(this.S>0)this.learnWholeFloor(a,this.S);}else if(this.prior==='all')for(let f=0;f<this.g.floors;f++)this.learnWholeFloor(a,f);
  if(a.floor===0||this.prior!=='home'){const d=this.plan(0).dock;a.landmarks.set('dock',{type:'dock',f:0,x:d.x,z:d.z,label:'Charging dock'});}
  a.task=null;a.state='working';a.timer=this.rr.range(5,SPEC.robotWork[1]);}
 mapOf(a,f){let m=a.maps.get(f);if(!m){m=new Uint8Array(N*N);a.maps.set(f,m);}return m;}
 learnWholeFloor(a,f){const p=this.plan(f),m=this.mapOf(a,f);for(let k=0;k<N*N;k++)m[k]=OPAQUE.has(p.grid[k])?MAPV.OCC:MAPV.FREE;
  for(const l of p.lobbies)a.landmarks.set(`lobby|${f}|${l.group}`,{type:'lobby',f,group:l.group,x:l.inside.x,z:l.inside.z,label:l.label,assumed:false});
  for(const r of p.rooms)a.landmarks.set(`room|${f}|${r.id}`,{type:'room',f,id:r.id,kind:r.kind,name:r.name,x:r.goal.x,z:r.goal.z,closed:r.closed});a.known.add(f);}
 // Typical floor: floors with the same banks passing through share the core. Copy what was learned.
 coreSignature(f){return this.groups.map(gr=>(f>=gr.lo&&f<=gr.hi?1:0)+(gr.set.has(f)?2:0)).join('');}
 arriveOnFloor(a,f){if(a.known.has(f))return;a.known.add(f);if(!this.reuse)return;const sig=this.coreSignature(f);
  for(const g2 of a.maps.keys()){if(g2===f||this.coreSignature(g2)!==sig)continue;const src=a.maps.get(g2),m=this.mapOf(a,f),L=this.layout;
   for(let j=cellAt(L.z0-RING);j<=cellAt(L.z1+RING);j++)for(let i=cellAt(L.x0-RING);i<=cellAt(L.x1+RING);i++){const k=id(i,j);if(src[k]&&!m[k])m[k]=src[k];}
   for(const l of [...a.landmarks.values()])if(l.type==='lobby'&&l.f===g2&&!a.landmarks.has(`lobby|${f}|${l.group}`))a.landmarks.set(`lobby|${f}|${l.group}`,{...l,f,assumed:true});
   // repeated fit-out: the whole floor is the same, so the robot copies its desks and rooms too
   if(this.g.fitout==='repeated'&&f!==this.S&&g2!==this.S&&f>0&&g2>0){for(let k=0;k<N*N;k++)if(src[k]&&!m[k])m[k]=src[k];const ps=this.plan(g2),pd=this.plan(f);
    for(const l of [...a.landmarks.values()]){if(l.type!=='room'||l.f!==g2)continue;const i=ps.rooms.findIndex(x=>x.id===l.id),r2=pd.rooms[i];if(!r2||a.landmarks.has(`room|${f}|${r2.id}`))continue;
     a.landmarks.set(`room|${f}|${r2.id}`,{type:'room',f,id:r2.id,kind:r2.kind,name:r2.name,x:r2.goal.x,z:r2.goal.z,closed:false,assumed:true});}}
   this.stats.reuse++;a.reused=(a.reused??0)+1;break;}}
 scan(a){const p=this.plan(a.floor),m=this.mapOf(a,a.floor),R=this.inGlare(a.floor,a.x,a.z)?LIDAR_GLARE:LIDAR;
  for(let r=0;r<72;r++){const th=r/72*Math.PI*2,dx=Math.cos(th),dz=Math.sin(th);
   for(let s=0;s<=R;s+=RES*.7){const x=a.x+dx*s,z=a.z+dz*s;if(x<0||z<0||x>=PLATE||z>=PLATE)break;const k=id(cellAt(x),cellAt(z));
    if(OPAQUE.has(p.grid[k])){m[k]=MAPV.OCC;const d=p.doors.find(d=>d.k===k);if(d)this.seeRoom(a,p,d.room);break;}
    m[k]=MAPV.FREE;if(p.zone[k]===Z.LOBBY)this.seeLobby(a,p,p.tag[k]);else if(p.zone[k]===Z.ROOM&&p.tag[k]>=0&&p.doors.some(d=>d.k===k))this.seeRoom(a,p,p.tag[k]);}}}
 seeLobby(a,p,bay){const l=p.lobbies.find(x=>x.bay===bay);if(!l)return;const key=`lobby|${p.f}|${l.group}`,old=a.landmarks.get(key);
  if(!old||old.assumed)a.landmarks.set(key,{type:'lobby',f:p.f,group:l.group,x:l.inside.x,z:l.inside.z,label:l.label,assumed:false});
  const s=a.seeking;if(s&&s.group===l.group&&s.f===p.f){this.stats.lobbySearch.push({t:this.t.time-s.t0,reused:s.assumed});a.seeking=null;}}
 seeRoom(a,p,ri){const r=p.rooms[ri];if(!r)return;const key=`room|${p.f}|${r.id}`;if(!a.landmarks.get(key)||a.landmarks.get(key).assumed){a.landmarks.set(key,{type:'room',f:p.f,id:r.id,kind:r.kind,name:r.name,x:r.goal.x,z:r.goal.z,closed:r.closed});}}
 inGlare(f,x,z){if(f<6||f===this.S||!this.glare.length)return false;for(const g of this.glare){if(g.side==='N'&&z<g.depth+.5)return true;if(g.side==='S'&&z>PLATE-g.depth-.5)return true;if(g.side==='W'&&x<g.depth+.5)return true;if(g.side==='E'&&x>PLATE-g.depth-.5)return true;}return false;}
 // People waiting for a lift stand in its lobby (2 per m²) and spill into the corridor.
 crowdOn(f){if(this.crowdT!==this.t.time){this.crowd.clear();this.crowdT=this.t.time;}let s=this.crowd.get(f);if(s)return s;s=new Set();const p=this.plan(f);
  for(const l of p.lobbies){let n=0;for(const d of [1,-1]){const q=this.t.queues.get(`${l.group}|${f}|${d}`);if(q)for(const x of q)n+=x.type==='robot'?2:1;}if(!n)continue;
   if(!l.order){const mi=cellAt(l.mouth.x),mj=cellAt(l.mouth.z),cand=[];
    for(let j=Math.max(0,mj-16);j<=Math.min(N-1,mj+16);j++)for(let i=Math.max(0,mi-16);i<=Math.min(N-1,mi+16);i++){const k=id(i,j);if(p.grid[k]!==C.FREE)continue;const inL=p.zone[k]===Z.LOBBY&&p.tag[k]===l.bay,d=Math.hypot(i-mi,j-mj);if(!inL&&(p.zone[k]!==Z.CORRIDOR||d>14))continue;cand.push([inL?-100+d*.1:d,k]);}
    l.order=cand.sort((x,y)=>x[0]-y[0]).map(x=>x[1]);}
   for(let c=0;c<Math.min(Math.ceil(n*2),l.order.length);c++)s.add(l.order[c]);}
  this.crowd.set(f,s);return s;}
 // Travel cost on the robot's own map: unknown cells are optimistic, known crowds and glare cost more.
 glareMask(){if(this.gm&&this.gmFor===this.glare)return this.gm;const m=new Uint8Array(N*N);for(let k=0;k<N*N;k++)if(this.inGlare(6,centre(k%N),centre((k/N)|0)))m[k]=1;this.gm=m;this.gmFor=this.glare;return m;}
 cost(a,f,avoid=null){const m=this.mapOf(a,f),c=new Float32Array(N*N),hot=this.glare.length&&f>=6&&f!==this.S?this.glareMask():null;
  for(let k=0;k<N*N;k++){const v=m[k];c[k]=v===MAPV.OCC?Infinity:v===MAPV.UNKNOWN?1.3:hot&&hot[k]?1.4:1;}
  for(const k of this.crowdOn(f))if(c[k]!==Infinity)c[k]*=3;if(avoid)for(const k of avoid)c[k]=Infinity;return c;}
 // nearest frontier (known free next to unknown), BFS on known free cells; bias toward a hint point
 frontier(a,f,hint){const m=this.mapOf(a,f),start=id(cellAt(a.x),cellAt(a.z)),seen=new Uint8Array(N*N),q=[start];seen[start]=1;let best=null,bs=Infinity,head=0;
  while(head<q.length){const k=q[head++],steps=head;for(const d of [1,-1,N,-N]){const n=k+d;if(n<0||n>=N*N||seen[n])continue;seen[n]=1;if(m[n]===MAPV.UNKNOWN){const x=centre(n%N),z=centre((n/N)|0),s=Math.sqrt(steps)+(hint?Math.hypot(x-hint.x,z-hint.z)*.6:0);if(s<bs){bs=s;best=n;}continue;}if(m[n]===MAPV.FREE)q.push(n);}}
  return best;}
 // ---- goals
 lobbyGoal(a,f,group){const l=a.landmarks.get(`lobby|${f}|${group}`);if(l)return {x:l.x,z:l.z,known:!l.assumed};return null;}
 pickTask(a){const r=this.rr,offs=this.t.offices;let to;
  if(r.u()<.2&&a.floor!==0&&a.floor!==this.S)to=a.floor;else to=a.floor!==0&&r.u()<.25?0:r.pick(offs.filter(f=>f!==a.floor));
  const p=this.plan(to);let goal,label;
  if(to===0){goal={x:p.dock.x,z:p.dock.z};label='Recharge at the dock, G';}
  else{const rooms=p.rooms.filter(x=>x.kind==='pantry'||x.kind==='print'||x.kind==='meeting');
   if(rooms.length&&r.u()<.5){const room=r.pick(rooms);goal={...room.goal,room:room.id,roomName:room.name};label=room.kind==='pantry'?`Restock ${room.name}`:room.kind==='print'?`Collect prints, ${room.name}`:`Tidy ${room.name}`;}
   else{const k=r.pick(p.spots);goal={x:centre(k%N),z:centre((k/N)|0)};label=`Deliver to a desk on ${p.label}`;}}
  return {f:to,goal,label,t0:this.t.time};}
 // estimated seconds to walk to a point on the robot's own map
 walkEstimate(a,f,pt){if(!pt)return 60;const path=astar(id(cellAt(a.x),cellAt(a.z)),id(cellAt(pt.x),cellAt(pt.z)),this.cost(a,f),6000);return path?path.length*RES/SPEED:Math.hypot(pt.x-a.x,pt.z-a.z)*1.5/SPEED+30;}
 chooseRoute(a){const T=this.t,to=a.task.f,svc=this.groups.some(gr=>gr.users==='robots'),opts=[];
  if(this.g.robotPolicy==='dedicated'&&svc)opts.push([T.route(a,a.floor,to,true),true]);else{opts.push([T.route(a,a.floor,to,false),false]);if(svc)opts.push([T.route(a,a.floor,to,true),true]);}
  let best=null,bt=Infinity;for(const [r,useSvc]of opts){if(!r)continue;const g1=r.legs[0].g.id,lg=this.lobbyGoal(a,a.floor,g1);
   const est=r.t+r.legs.reduce((s,L)=>s+(a.memory[L.g.id]??15),0)+this.walkEstimate(a,a.floor,lg);if(est<bt){bt=est;best={r,useSvc};}}
  return best;}
 setGoal(a,goal){a.goal=goal;a.path=null;a.noPath=0;}
 // Start timing the search for a lift lobby that is not confirmed on this floor.
 seek(a,group){const l=a.landmarks.get(`lobby|${a.floor}|${group}`);a.seeking=l&&!l.assumed?null:{group,f:a.floor,t0:this.t.time,assumed:!!l};}
 // ---- per-step update for one robot
 step(a,dt){const T=this.t;
  if(a.state==='waiting'||a.state==='riding')return;
  if(a.state==='working'){a.timer-=dt;if(a.timer>0)return;a.task=this.pickTask(a);a.trip0=T.time;a.walked=0;a.held=0;
   if(a.task.f===a.floor){this.stats.floorTasks++;a.state='toTask';this.setGoal(a,a.task.goal);return;}a.state='holding';}
  if(a.state==='holding'){const inPeak=T.time>=SPEC.peak[0]&&T.time<SPEC.peak[1];if(this.g.robotPolicy==='offpeak'&&inPeak){a.held+=dt;T.stats.heldSeconds+=dt;return;}
   const best=this.chooseRoute(a);if(!best){a.state='working';a.timer=30;T.stats.robotDenied++;return;}
   a.pending={legs:best.r.legs,service:best.useSvc,group:best.r.legs[0].g.id};a.state='toLift';this.seek(a,a.pending.group);this.setGoal(a,null);}
  if(a.state==='toLift'||a.state==='transfer'){const group=a.state==='toLift'?a.pending.group:a.legs[a.leg].g.id,lg=this.lobbyGoal(a,a.floor,group);
   const p=this.plan(a.floor),here=id(cellAt(a.x),cellAt(a.z));
   if(p.zone[here]===Z.LOBBY&&p.lobbies.find(l=>l.bay===p.tag[here])?.group===group){this.seeLobby(a,p,p.tag[here]);
    if(a.state==='toLift'){a.legs=a.pending.legs;a.leg=0;a.trip={t0:a.trip0,waits:[],service:a.pending.service,held:a.held};}
    a.state='lobby';T.startLeg(a);return;}
   if(lg&&a.noPath<3){if(!a.goal||a.goal.x!==lg.x||a.goal.z!==lg.z)this.setGoal(a,{x:lg.x,z:lg.z});}
   else if(!a.goal){// lifts are in the core: explore toward it
    const fk=this.frontier(a,a.floor,{x:PLATE/2,z:PLATE/2});if(fk==null){a.state='working';a.timer=20;return;}this.setGoal(a,{x:centre(fk%N),z:centre((fk/N)|0),explore:true});}}
  if(a.state==='toTask'){const g=a.task.goal,known=!g.room||a.landmarks.has(`room|${a.floor}|${g.room}`);
   if(known&&(!a.goal||a.goal.explore)){const lm=g.room&&a.landmarks.get(`room|${a.floor}|${g.room}`);if(lm?.closed){this.stats.doorsClosed++;this.finishTask(a,false);return;}this.setGoal(a,{x:g.x,z:g.z});}
   else if(!known&&!a.goal){// a room it has not seen: rooms are on the façades, so search the nearest façade first
    const fk=this.frontier(a,a.floor,{x:a.x,z:a.z<PLATE/2?0:PLATE});if(fk!=null)this.setGoal(a,{x:centre(fk%N),z:centre((fk/N)|0),explore:true});else{this.finishTask(a,false);return;}}
   if(a.noPath>=3){this.finishTask(a,false);return;}
   if(Math.hypot(a.x-g.x,a.z-g.z)<.8){this.finishTask(a,true);return;}}
  this.move(a,dt);}
 finishTask(a,ok){const T=this.t;if(a.lift){const t=a.lift;T.stats.robotTrips.push({...t,t1:T.time,trip:T.time-t.t0,walk:+a.walked.toFixed(1),ok});a.lift=null;}
  a.tasks++;a.state='working';a.timer=ok?this.rr.range(...SPEC.robotWork):10;a.goal=null;a.path=null;}
 move(a,dt){const T=this.t,f=a.floor,p=this.plan(f);a.scanT-=dt;if(a.scanT<=0){this.scan(a);a.scanT=1;}if(!a.goal)return;
  const m=this.mapOf(a,f),here=id(cellAt(a.x),cellAt(a.z)),gk=id(cellAt(a.goal.x),cellAt(a.goal.z));
  if(a.goal.explore&&m[gk]!==MAPV.UNKNOWN){a.goal=null;return;}
  if(a.path&&a.path.slice(a.pi,a.pi+8).some(k=>m[k]===MAPV.OCC)){a.path=null;this.stats.replans++;}
  if(!a.path||(a.replanT-=dt)<=0){const c=this.cost(a,f,a.avoid),tk=c[gk]===Infinity?this.nearestFree(m,gk):gk;a.path=tk==null?null:astar(here,tk,c,N*N);a.pi=0;a.replanT=20;if(!a.path&&a.avoid){a.avoid=null;a.path=astar(here,tk,this.cost(a,f),N*N);}a.avoid=null;
   if(!a.path){if(a.goal.explore)m[gk]=MAPV.OCC;else a.noPath=(a.noPath??0)+1;const keep=a.noPath;a.goal=null;a.noPath=keep;return;}}
  const crowd=this.crowdOn(f),inCrowd=crowd.has(here),glare=this.inGlare(f,a.x,a.z);let v=SPEED*(inCrowd?CROWD_SPEED:1)*(glare?.7:1),budget=v*dt;
  if(inCrowd)this.stats.encounterSeconds+=dt;this.stats.walkSeconds+=dt;
  const occ=this.occupied(f,a);
  while(budget>0&&a.path&&a.pi<a.path.length){const k=a.path[a.pi];if(k!==here&&occ.has(k)&&(a.blockedT??0)<6){a.blockedT=(a.blockedT??0)+dt;if(a.blockedT>1.5&&!a.detoured){a.avoid=occ;a.path=null;a.detoured=true;}break;}a.blockedT=0;a.detoured=false;
   const tx=centre(k%N),tz=centre((k/N)|0),d=Math.hypot(tx-a.x,tz-a.z);if(d<=budget){a.x=tx;a.z=tz;budget-=d;a.walked+=d;this.stats.walk+=d;a.pi++;}else{a.x+=(tx-a.x)/d*budget;a.z+=(tz-a.z)/d*budget;a.walked+=budget;this.stats.walk+=budget;budget=0;}}
  if(a.path&&a.pi>=a.path.length){if(a.goal?.explore)a.goal=null;a.path=null;}}
 nearestFree(m,k){let best=null,bd=Infinity;const i0=k%N,j0=(k/N)|0;for(let j=Math.max(0,j0-4);j<=Math.min(N-1,j0+4);j++)for(let i=Math.max(0,i0-4);i<=Math.min(N-1,i0+4);i++){const n=id(i,j);if(m[n]===MAPV.OCC)continue;const d=Math.hypot(i-i0,j-j0);if(d<bd){bd=d;best=n;}}return best;}
 occupied(f,self){const s=new Set();for(const r of this.t.robots)if(r!==self&&r.floor===f&&r.state!=='riding'&&r.state!=='waiting'&&r.state!=='lobby')s.add(id(cellAt(r.x),cellAt(r.z)));return s;}
 // ---- hooks called by the tower
 alight(a,f){a.floor=f;const p=this.plan(f),L=a.legs[a.leg],l=p.lobbies.find(x=>x.group===L.g.id);if(l){a.x=l.inside.x;a.z=l.inside.z;}
  this.arriveOnFloor(a,f);this.seeLobby(a,p,l?.bay);a.goal=null;a.path=null;
  if(a.leg<a.legs.length-1){a.leg++;a.state='transfer';this.seek(a,a.legs[a.leg].g.id);return;}
  const t=a.trip;a.lift={t0:t.t0,wait:t.waits.reduce((x,y)=>x+y,0),legs:a.legs.length,service:t.service,shared:!!t.shared,held:t.held,liftDone:this.t.time};a.trip=null;a.state='toTask';}
 update(dt){const T=this.t;if(T.time>=this.nextSky){this.nextSky+=60;this.cond=conditionsAt(this.clock(),this.weather);this.glare=glareAt(this.cond);}
  for(const a of T.robots){if(a.state==='lobby'&&a.car)a.state='riding';if(a.state==='riding'&&!a.car)continue;this.step(a,dt);}}
 // ---- results
 performance(){const st=this.stats,R=this.t.robots,trips=this.t.stats.robotTrips,mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:0;
  const mapped=R.map(a=>{let known=0,total=0;for(const [f,m]of a.maps){const p=this.plan(f);for(let k=0;k<N*N;k++)if(p.reach[k]){total++;if(m[k])known++;}}return {floors:a.maps.size,cells:known};});
  const first=st.lobbySearch.filter(x=>!x.reused),reused=st.lobbySearch.filter(x=>x.reused);
  return {walkPerTrip:+mean(trips.map(x=>x.walk??0)).toFixed(1),floorsMapped:+mean(mapped.map(x=>x.floors)).toFixed(1),landmarks:+mean(R.map(a=>a.landmarks.size)).toFixed(1),
   reuse:st.reuse,lobbySearchNew:+mean(first.map(x=>x.t)).toFixed(1),lobbySearchReused:+mean(reused.map(x=>x.t)).toFixed(1),searches:st.lobbySearch.length,
   encounterShare:+(st.encounterSeconds/Math.max(1,st.walkSeconds)*100).toFixed(1),replans:st.replans,doorsClosed:st.doorsClosed,floorTasks:st.floorTasks,
   glare:this.glare.map(g=>g.side).join(' ')||'none',clock:this.clock().toISOString(),weather:this.cond.source,temp:this.cond.temp,dni:Math.round(this.cond.dni),sun:{az:+this.cond.sun.azimuth.toFixed(1),el:+this.cond.sun.elevation.toFixed(1)}};}
 // Location of a robot in six frames of reference.
 frames(a){const p=this.plan(a.floor),k=id(cellAt(a.x),cellAt(a.z)),zn=p.zone[k],y=a.floor*SPEC.floorHeight;let topo;
  if(zn===Z.LOBBY)topo=`${p.label} · lift lobby, ${p.lobbies.find(l=>l.bay===p.tag[k])?.label??''}`;else if(zn===Z.ROOM)topo=`${p.label} · ${p.rooms[p.tag[k]]?.name??'room'}`;else topo=`${p.label} · ${['open office','corridor','lift lobby','room','core','open area','hall','dock'][zn]}`;
  if(a.state==='riding'||a.state==='waiting')topo=a.state==='riding'?`in a car of ${a.car?.g.label}`:`waiting at ${a.legs?.[a.leg]?.g.label}`;
  let near=null,nd=Infinity;for(const l of a.landmarks.values())if(l.f===a.floor&&l.type==='lobby'){const d=Math.hypot(l.x-a.x,l.z-a.z);if(d<nd){nd=d;near=l;}}
  const geo=toGeo(a.x,a.z,y,PLATE/2,PLATE/2);
  return {world:`x ${a.x.toFixed(1)}, z ${a.z.toFixed(1)} m · height ${y} m`,grid:`cell (${cellAt(a.x)}, ${cellAt(a.z)}) on ${p.label}`,tower:`floor ${a.floor} of ${this.g.floors-1} · ${this.groups.filter(gr=>gr.set.has(a.floor)).map(gr=>gr.label.split(':')[0]).join(', ')||'no stops'}`,
   topological:topo,landmark:near?`${(near.x-a.x).toFixed(1)}, ${(near.z-a.z).toFixed(1)} m from ${near.label.split(':')[0]} lobby${near.assumed?' (assumed)':''}`:'no lift lobby known here',
   geographic:`${geo.lat.toFixed(5)}°, ${geo.lon.toFixed(5)}° · ${geo.elev.toFixed(0)} m a.s.l.`};}
 // Five distances from a robot to its current goal, each with its own metric.
 distances(a){const t=a.task;if(!t)return null;const p=this.plan(t.f),gx=t.goal.x,gz=t.goal.z,df=t.f-a.floor;
  const eu=Math.hypot(gx-a.x,gz-a.z,df*SPEC.floorHeight),grid=Math.abs(cellAt(gx)-cellAt(a.x))+Math.abs(cellAt(gz)-cellAt(a.z));
  let geo=null;if(df===0){const path=astar(id(cellAt(a.x),cellAt(a.z)),id(cellAt(gx),cellAt(gz)),this.cost(a,a.floor),N*N);geo=path?path.length*RES:null;}
  const r=df?this.t.route(a,a.floor,t.f,a.pending?.service??false):null,liftT=r?r.t+r.legs.reduce((s,L)=>s+(a.memory[L.g.id]??15),0):0;
  return {euclid:`${eu.toFixed(1)} m (straight line, through floors)`,grid:`${grid} cells + ${Math.abs(df)} floors`,geodesic:geo!=null?`${geo.toFixed(1)} m walkable on its map`:'on another floor: lobby to lobby',
   time:`${Math.round((geo??Math.hypot(gx-a.x,gz-a.z)*1.3)/SPEED+liftT)} s with lift waits it remembers`,topological:`${r?r.legs.length:0} lift ride${r&&r.legs.length===1?'':'s'}${df?` · ${Math.abs(df)} floors`:''}`};}
 // What the UI draws for one floor.
 floorView(f){const p=this.plan(f),crowd=[...this.crowdOn(f)];return {plan:p,crowd,glare:f>=6&&f!==this.S?this.glare:[],robots:this.t.robots.filter(r=>r.floor===f&&r.state!=='riding').map(r=>({id:r.id,x:r.x,z:r.z,state:r.state,path:r.path?r.path.slice(r.pi):null,goal:r.goal}))};}
}

// ---------------------------------------------------------------- entry points ---
export function createTower(genome,opts={}){const t=new Tower(genome,opts);t.layer=new FloorLayer(t,opts);return t;}
export function evaluateFull(genome,opts={}){const t=createTower(genome,opts);t.run(opts.seconds??SPEC.duration);return t.performance();}
export {officeFloors,clone};
