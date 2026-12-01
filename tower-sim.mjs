// Robot-aware vertical circulation: a headless simulation of a tall office tower's lifts,
// shared by people and service robots (Direction B of the Hearth Tower study).
//
// The Hearth Tower model (building.mjs, simulation.mjs) shows one robot learning five floors in
// full 3D. This module zooms out to the question an architect must answer first for a tall
// building: how many lift shafts, in which zones, with or without a sky lobby, and how should
// robots share them with people? It works at the level of floors, cars and queues, so hundreds of
// 40-storey configurations can be simulated in seconds and bred by the environment designer.
//
// A tower genome is plain JSON:
//   floors       storeys including the ground lobby (floor 0)
//   zoneTops     top floor of each local lift zone, ascending; the last one is floors-1
//   cars         cars in each zone (same length as zoneTops)
//   sky          -1, or the index i of a zone boundary: floor zoneTops[i]+1 becomes a sky lobby;
//                zones above it are served from the sky lobby, reached by express shuttles
//   shuttleCars  express cars between the ground lobby and the sky lobby
//   robotCars    service lifts for robots only (stop at every floor)
//   robotPolicy  how robots use passenger lifts: shared | people-first | exclusive | offpeak | dedicated
//   robots       number of service robots; peoplePerFloor; scenario (morning | lunch | day); seed
//   lobbyDepth   m between facing cars in a lift lobby (2.4–4.5): deeper lobbies hold the queue, cost floor area
//   serviceLobby 'back' (robot service lifts open onto their own side of the core) | 'shared' (next to passenger lobbies)
//   robotMaps    what robots are given: 'own' (their own floor) | 'transfer' (+ ground and sky lobby) | 'building' (every floor plan)
//   fitout       'varied' (each floor laid out differently) | 'repeated' (floors with the same core share one fit-out)
//
// With the floor layer (tower-floors.mjs) every floor also has a plan and robots walk, scan and map
// it; this module then leaves the robots' horizontal movement and route choice to that layer.
//
// Model (documented simplifications): cars move at constant rated speed, and every stop costs
// v/a for acceleration plus braking, door time and a boarding time per rider (the usual
// round-trip-time approximation). Hall calls are assigned to the car with the lowest estimated
// time of arrival; cars collect calls in their direction of travel and park at their lobby when
// idle. Walking inside floors is not modelled except a fixed transfer walk at a sky lobby.

export const SPEC={
 floorHeight:4.0,    // m, floor to floor
 plate:1600,         // m² gross per floor (40 × 40 m)
 shaftArea:7.5,      // m² per lift shaft including walls (≈2.6 × 2.9 m)
 lobbyPerCar:3.9,    // m² of lift lobby per car on each floor the car serves
 fixedCore:110,      // m² per floor for stairs, risers, toilets (same in every option)
 personCap:16, shuttleCap:21, serviceCap:8,   // people-equivalents per car
 robotSize:4,        // a service robot takes the floor space of 4 people in a car
 doorTime:5.0, boardPerson:1.0, boardRobot:3.0, accel:1.0, // s, s, s, m/s²
 transferWalk:15,    // s to cross a sky lobby between shuttle and local lift
 robotWork:[60,150], // s spent working on a floor between rides
 duration:1800,      // s simulated (30 minutes)
 peak:[300,1200],    // s window of peak demand
 dt:0.5,
};

export const POLICIES={
 shared:{label:'Fully shared',why:'robots board any passenger car with room, first come first served'},
 'people-first':{label:'People first',why:'robots share passenger cars but only board after every waiting person has boarded'},
 exclusive:{label:'Separate in time',why:'a robot rides only in an empty car and no one joins it: people and robots never share a car'},
 offpeak:{label:'Off-peak only',why:'robots share passenger cars but do not start a lift trip during the peak window'},
 dedicated:{label:'Dedicated service lifts',why:'robots use only their own service lifts; people never meet them in a car'},
};
export const SCENARIOS={
 morning:{label:'Morning up-peak',peakShare:.12,why:'everyone arrives at the ground lobby: the usual design case for office lifts'},
 lunch:{label:'Lunch two-way',peakShare:.11,why:'people go down to the lobby and come back up at the same time'},
 day:{label:'Mid-day inter-floor',peakShare:.05,why:'light traffic between floors: when robots do most of their work'},
};

// ---------------------------------------------------------------- seeded randomness ---
export function prng(seed=1){let s=(seed>>>0)||1;const u=()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296;};
 return {u,int:n=>Math.floor(u()*n),pick:a=>a[Math.floor(u()*a.length)],range:(a,b)=>a+u()*(b-a)};}
export const clone=g=>JSON.parse(JSON.stringify(g));
const clamp01=x=>Math.max(0,Math.min(1,x));
const ratedSpeed=rise=>Math.max(1.6,Math.min(8,Math.round(rise/24*2)/2));

// ---------------------------------------------------------------- genomes ---
export function presets(){const base={floors:40,robots:20,peoplePerFloor:100,scenario:'morning',seed:11,shuttleCars:0,robotCars:0,sky:-1,robotPolicy:'shared',lobbyDepth:3.0,serviceLobby:'back',fitout:'varied',robotMaps:'own'};
 return {
  single:{...base,name:'Single zone',zoneTops:[39],cars:[8]},
  zoned:{...base,name:'Three zones',zoneTops:[13,26,39],cars:[6,6,6]},
  sky:{...base,name:'Sky lobby',zoneTops:[10,19,29,39],cars:[5,5,5,5],sky:1,shuttleCars:4},
  separated:{...base,name:'Three zones + service lifts',zoneTops:[13,26,39],cars:[6,6,6],robotCars:3,robotPolicy:'dedicated'},
 };}
export const defaultTowerGenome=()=>({...presets().zoned});
export function skyFloor(g){return g.sky>=0&&g.sky<g.zoneTops.length-1?g.zoneTops[g.sky]+1:null;}
export function officeFloors(g){const S=skyFloor(g);const out=[];for(let f=1;f<g.floors;f++)if(f!==S)out.push(f);return out;}

// Lift groups (banks) derived from the genome.
export function deriveGroups(g){const S=skyFloor(g),H=SPEC.floorHeight,groups=[];let lo=1;
 g.zoneTops.forEach((top,i)=>{let from=lo;const lobby=S!==null&&from>=S?S:0;if(S!==null&&from===S)from=S+1;
  const stops=[lobby];for(let f=from;f<=top;f++)stops.push(f);
  groups.push({id:`z${i}`,kind:'local',label:`${lobby===S&&S!==null?'Upper':'Zone'} ${i+1}: ${lobby===0?'G':'S'+lobby}+${from}–${top}`,lobby,stops,cars:g.cars[i],cap:SPEC.personCap,users:'all',speed:ratedSpeed((top-lobby)*H),zone:i});lo=top+1;});
 if(S!==null&&g.shuttleCars>0)groups.push({id:'shuttle',kind:'shuttle',label:`Shuttle G↔${S}`,lobby:0,stops:[0,S],cars:g.shuttleCars,cap:SPEC.shuttleCap,users:'all',speed:ratedSpeed(S*H)});
 if(g.robotCars>0){const stops=[];for(let f=0;f<g.floors;f++)stops.push(f);groups.push({id:'service',kind:'service',label:'Robot service lift',lobby:0,stops,cars:g.robotCars,cap:SPEC.serviceCap,users:'robots',speed:ratedSpeed((g.floors-1)*H)});}
 for(const gr of groups){gr.set=new Set(gr.stops);gr.lo=Math.min(...gr.stops);gr.hi=Math.max(...gr.stops);}
 return groups;}

export function validTower(g){const N=g.floors;if(g.zoneTops.length!==g.cars.length||g.zoneTops.at(-1)!==N-1)return false;
 let prev=0;for(const t of g.zoneTops){if(t-prev<3)return false;prev=t;}
 if(g.cars.some(c=>c<1||c>8))return false;if(g.sky>=0&&(g.sky>=g.zoneTops.length-1||g.shuttleCars<1))return false;
 if(g.robotPolicy==='dedicated'&&g.robotCars<1)return false;return true;}

// One mutation = 1–2 design moves on the lift system. Problem givens (floors, people, robots,
// scenario) never mutate: the designer searches for the best lift system for a fixed brief.
export function mutateTower(parent,seed){const r=prng(seed),changes=[];let g=clone(parent);g.seed=(parent.seed*1103515245+seed*12345)%2147483647||1;
 const ops=[
  ()=>{const i=r.int(g.cars.length),d=r.u()<.5?-1:1;if(g.cars[i]+d<1||g.cars[i]+d>8)return;g.cars[i]+=d;changes.push(`${d>0?'added':'removed'} a car in zone ${i+1} (${g.cars[i]} cars)`);},
  ()=>{if(g.zoneTops.length<2)return;const i=r.int(g.zoneTops.length-1),d=(r.u()<.5?-1:1)*(1+r.int(3));g.zoneTops[i]+=d;changes.push(`moved the top of zone ${i+1} to floor ${g.zoneTops[i]}`);},
  ()=>{if(g.zoneTops.length>=5)return;const sizes=g.zoneTops.map((t,i)=>t-(i?g.zoneTops[i-1]:0)),i=sizes.indexOf(Math.max(...sizes)),lo=i?g.zoneTops[i-1]:0,mid=Math.round((lo+g.zoneTops[i])/2);
   g.zoneTops.splice(i,0,mid);const c=g.cars[i];g.cars.splice(i,1,Math.max(1,Math.ceil(c/2)),Math.max(1,Math.floor(c/2)||1));if(g.sky>=i)g.sky++;changes.push(`split zone ${i+1} at floor ${mid}`);},
  ()=>{if(g.zoneTops.length<2)return;const i=r.int(g.zoneTops.length-1);if(g.sky===i){g.sky=-1;g.shuttleCars=0;}else if(g.sky>i)g.sky--;g.zoneTops.splice(i,1);g.cars.splice(i,2,Math.min(8,g.cars[i]+g.cars[i+1]));changes.push(`merged zones ${i+1} and ${i+2}`);},
  ()=>{if(g.sky>=0){g.sky=-1;g.shuttleCars=0;changes.push('removed the sky lobby');}else if(g.zoneTops.length>=3){const mid=Math.floor((g.zoneTops.length-1)/2);g.sky=mid;g.shuttleCars=Math.max(2,g.shuttleCars);changes.push(`added a sky lobby at floor ${g.zoneTops[mid]+1}`);}},
  ()=>{if(g.sky<0)return;const d=r.u()<.5?-1:1;if(g.shuttleCars+d<1||g.shuttleCars+d>8)return;g.shuttleCars+=d;changes.push(`${d>0?'added':'removed'} a shuttle (${g.shuttleCars})`);},
  ()=>{const d=g.robotCars===0?1:(r.u()<.5?-1:1);if(g.robotCars+d<0||g.robotCars+d>3)return;g.robotCars+=d;if(g.robotCars===0&&g.robotPolicy==='dedicated')g.robotPolicy='shared';changes.push(g.robotCars?`${g.robotCars} robot service lift${g.robotCars>1?'s':''}`:'removed the robot service lift');},
  ()=>{const ld=+(Math.max(2.4,Math.min(4.5,(g.lobbyDepth??3)+(r.u()<.5?-.3:.3)))).toFixed(1);if(ld===(g.lobbyDepth??3))return;g.lobbyDepth=ld;changes.push(`lift lobbies ${ld} m deep`);},
  ()=>{if(!g.robotCars)return;g.serviceLobby=(g.serviceLobby??'back')==='back'?'shared':'back';changes.push(g.serviceLobby==='back'?'service lifts open onto their own side of the core':'service lifts open next to the passenger lobbies');},
  ()=>{g.fitout=(g.fitout??'varied')==='varied'?'repeated':'varied';changes.push(g.fitout==='repeated'?'repeat one fit-out on every typical floor':'lay out each floor differently');},
  ()=>{const opts=Object.keys(POLICIES).filter(p=>p!==g.robotPolicy&&(p!=='dedicated'||g.robotCars>0));const p=r.pick(opts);g.robotPolicy=p;changes.push(`robot policy: ${POLICIES[p].label.toLowerCase()}`);},
 ];
 for(let tries=0;tries<40&&changes.length<1+(r.u()<.4?1:0);tries++){const before=clone(g),n=changes.length;r.pick(ops)();if(!validTower(g)){g=before;changes.length=n;}}
 g.name=`Variant ${seed}`;return {genome:g,changes};}

export function describeTower(g){const groups=deriveGroups(g),S=skyFloor(g);
 return {zones:`${g.zoneTops.length} zone${g.zoneTops.length>1?'s':''} (${g.cars.join('+')} cars)`,sky:S!==null?`sky lobby L${S} + ${g.shuttleCars} shuttles`:'no sky lobby',
  robots:`${g.robots} robots, ${POLICIES[g.robotPolicy].label.toLowerCase()}${g.robotCars?`, ${g.robotCars} service lift${g.robotCars>1?'s':''}`:''}`,
  floors:`${(g.fitout??'varied')==='repeated'?'repeated':'varied'} fit-out, ${({own:'robots know their own floor',transfer:'robots given ground + sky lobby maps',building:'robots given the building map'})[g.robotMaps??'own']}, lobbies ${g.lobbyDepth??3} m deep${g.robotCars?`, service lifts ${(g.serviceLobby??'back')==='back'?'on their own side':'beside passenger lobbies'}`:''}`,
  cars:groups.reduce((a,x)=>a+x.cars,0),groups:groups.map(x=>x.label)};}

// ---------------------------------------------------------------- space and cost ---
// Floor area taken by the core on each floor. A shaft occupies every floor between its lowest
// and highest stop (so sky-lobby zones stack above lower zones in the same shafts), and a lift
// lobby is needed on every floor where the car stops.
export function spaceReport(g,groups=deriveGroups(g)){const N=g.floors,S=skyFloor(g),perFloor=[];let net=0,gross=0;
 for(let f=0;f<N;f++){let shafts=0,lobby=0;for(const gr of groups){if(f>=gr.lo&&f<=gr.hi)shafts+=gr.cars;if(gr.set.has(f))lobby+=gr.cars*SPEC.lobbyPerCar*(g.lobbyDepth??3)/3;}
  const core=SPEC.fixedCore+shafts*SPEC.shaftArea+lobby,use=f===0?0:f===S?.5*(SPEC.plate-core):SPEC.plate-core;
  perFloor.push({f,shafts,core:+core.toFixed(1),usable:+Math.max(0,use).toFixed(1)});if(f>0){net+=Math.max(0,use);gross+=SPEC.plate;}}
 let cost=0;for(const gr of groups){const rise=(gr.hi-gr.lo)*SPEC.floorHeight;cost+=gr.cars*(.3+.006*rise+.08*gr.speed+.004*rise);}
 return {perFloor,net:Math.round(net),gross,efficiency:net/gross,shaftsGround:perFloor[0].shafts,coreMax:Math.max(...perFloor.map(p=>p.core)),cost:+cost.toFixed(1),cars:groups.reduce((a,x)=>a+x.cars,0)};}

// ---------------------------------------------------------------- simulation ---
export class Tower{
 constructor(genome,opts={}){this.g=clone(genome);this.opts=opts;this.r=prng(genome.seed);this.rr=prng(genome.seed*31+17);this.time=0;this.groups=deriveGroups(this.g);this.S=skyFloor(this.g);this.offices=officeFloors(this.g);
  this.population=this.offices.length*this.g.peoplePerFloor;this.scn=SCENARIOS[this.g.scenario]??SCENARIOS.morning;
  this.cars=[];for(const gr of this.groups)for(let k=0;k<gr.cars;k++){const lo=gr.lobby;this.cars.push({id:`${gr.id}-${k}`,g:gr,k,pos:lo,dir:0,state:'idle',timer:0,riders:[],load:0,calls:new Set(),park:null,trips:0,moving:0,stops:0});}
  for(const gr of this.groups)gr.carList=this.cars.filter(c=>c.g===gr);
  this.queues=new Map();this.callOwner=new Map();this.routeCache=new Map();this.people=[];this.active=[];this.robots=[];this.nextId=1;
  this.stats={done:[],robotTrips:[],sharedPeople:0,blockedByRobot:0,robotDenied:0,robotShared:0,heldSeconds:0,deliveries:[]};
  this.trace=[];this.traceEvery=2;this.nextTrace=0;
  const rr=prng(genome.seed*7+3);for(let i=0;i<this.g.robots;i++){const f=i<this.g.robots*.3?0:rr.pick(this.offices);this.robots.push({id:`robot-${i}`,type:'robot',floor:f,state:'working',timer:rr.range(5,SPEC.robotWork[1]),memory:{},tasks:0,trip:null});}
  this.active.push(...this.robots);}

 // ---- routing: fewest legs, then least travel time, using only groups this agent may ride.
 allowed(a,useService){return this.groups.filter(gr=>a.type==='person'?gr.users!=='robots':useService===true?gr.users==='robots':useService===false?gr.users!=='robots':true);}
 route(a,from,to,useService){const key=`${a.type}|${useService}|${from}|${to}`;if(this.routeCache.has(key))return this.routeCache.get(key);
  const groups=this.allowed(a,useService),best=new Map([[from,{legs:[],t:0}]]);let frontier=[from];
  for(let depth=0;depth<3&&!best.has(to)&&frontier.length;depth++){const layer=new Map();
   for(const f of frontier){const cur=best.get(f);for(const gr of groups)if(gr.set.has(f))for(const s of gr.stops){if(s===f||best.has(s))continue;
    const t=cur.t+Math.abs(s-f)*SPEC.floorHeight/gr.speed+20,old=layer.get(s);if(!old||t<old.t)layer.set(s,{legs:[...cur.legs,{g:gr,from:f,to:s}],t});}}
   for(const [k,v]of layer)best.set(k,v);frontier=[...layer.keys()];}
  const res=best.get(to)??null;this.routeCache.set(key,res);return res;}

 // ---- agents
 spawnPerson(from,to){const p={id:this.nextId++,type:'person',floor:from,dest:to,t0:this.time,wait:0,legs:null,leg:0,state:'new',shared:false,blocked:false};
  const r=this.route(p,from,to);if(!r)return;p.legs=r.legs;this.people.push(p);this.active.push(p);this.startLeg(p);}
 startLeg(a){const L=a.legs[a.leg];a.state='waiting';a.waitStart=this.time;a.floor=L.from;const d=Math.sign(L.to-L.from),key=`${L.g.id}|${L.from}|${d}`;
  if(!this.queues.has(key))this.queues.set(key,[]);this.queues.get(key).push(a);a.qkey=key;if(!this.callOwner.has(key))this.assign(L.g,L.from,d,null);}
 queue(gr,f,d){return this.queues.get(`${gr.id}|${f}|${d}`)??[];}

 // ---- dispatch: estimated time of arrival of each car at a hall call
 eta(c,f,d){const g=c.g,ft=SPEC.floorHeight/g.speed,st=g.speed/SPEC.accel+SPEC.doorTime+3;let dist;const ts=this.targets(c);
  if(c.dir===0)dist=Math.abs(c.pos-f);else if(c.dir===d&&(f-c.pos)*d>=0)dist=Math.abs(f-c.pos);
  else{const far=ts.length?(c.dir>0?Math.max(...ts,c.pos):Math.min(...ts,c.pos)):c.pos;dist=Math.abs(far-c.pos)+Math.abs(far-f);}
  return dist*ft+ts.length*st+(c.load>=c.g.cap*.8?60:0);}
 assign(gr,f,d,exclude){let best=null,bc=Infinity;for(const c of gr.carList){if(c===exclude&&gr.carList.length>1)continue;const e=this.eta(c,f,d);if(e<bc){bc=e;best=c;}}
  if(!best)return;const key=`${gr.id}|${f}|${d}`,old=this.callOwner.get(key);if(old)old.calls.delete(key);this.callOwner.set(key,best);best.calls.add(key);best.park=null;}
 targets(c){const t=new Set();for(const a of c.riders)t.add(a.legs[a.leg].to);for(const k of c.calls)t.add(+k.split('|')[1]);if(c.park!==null)t.add(c.park);return [...t];}

 // ---- one car
 stepCar(c,dt){const g=c.g;if(c.state==='doors'){c.timer-=dt;if(c.timer>0)return;c.state='ready';c.justLeft=c.pos;}
  const ts=this.targets(c);
  if(!ts.length){c.dir=0;c.state='idle';c.justLeft=null;if(c.pos!==g.lobby&&c.riders.length===0)c.park=g.lobby;return;}
  if(c.state!=='moving'){const others=ts.filter(t=>t!==c.pos);
   const serveHere=ts.includes(c.pos)&&c.load<g.cap&&(others.length===0||(c.justLeft!==c.pos&&this.callHere(c)));
   if(serveHere){this.arrive(c,c.pos);return;}
   if(!others.length)return;
   if(!(c.dir&&others.some(t=>(t-c.pos)*c.dir>0))){const near=others.reduce((a,b)=>Math.abs(b-c.pos)<Math.abs(a-c.pos)?b:a);c.dir=Math.sign(near-c.pos);}
   c.state='moving';c.justLeft=null;}
  const ahead=ts.filter(t=>(t-c.pos)*c.dir>1e-9);if(!ahead.length){c.state='ready';return;}
  const nxt=c.dir>0?Math.min(...ahead):Math.max(...ahead),step=g.speed*dt/SPEC.floorHeight;c.moving+=dt;
  if(Math.abs(nxt-c.pos)<=step+1e-9){c.pos=nxt;this.arrive(c,nxt);}else c.pos+=c.dir*step;}
 callHere(c){for(const k of c.calls){const [,f,d]=k.split('|');if(+f===c.pos&&(+d===c.dir||c.dir===0))return true;}return false;}

 arrive(c,f){const g=c.g;let busy=g.speed/SPEC.accel+SPEC.doorTime;c.state='doors';c.stops++;if(f===c.park)c.park=null;
  // unload
  const stay=[];for(const a of c.riders){const L=a.legs[a.leg];if(L.to===f){busy+=a.type==='robot'?SPEC.boardRobot:SPEC.boardPerson;c.load-=a.type==='robot'?SPEC.robotSize:1;this.alight(a,f);}else stay.push(a);}c.riders=stay;
  // direction after this stop
  const rest=this.targets(c).filter(t=>t!==f),d0=c.dir,has=d=>this.callOwner.get(`${g.id}|${f}|${d}`)===c||this.queue(g,f,d).length>0;
  let dir=0;if(d0!==0&&(rest.some(t=>(t-f)*d0>0)||has(d0)))dir=d0;else if(d0!==0&&has(-d0))dir=-d0;else if(d0!==0&&rest.length)dir=-d0;else if(has(1))dir=1;else if(has(-1))dir=-1;
  if(dir===0&&rest.length)dir=Math.sign(rest[0]-f);c.dir=dir;
  // board
  for(const d of dir===0?[1,-1]:[dir]){const key=`${g.id}|${f}|${d}`,q=this.queues.get(key);if(!q||!q.length){this.clearCall(key);continue;}
   const order=this.g.robotPolicy==='people-first'?[...q.filter(a=>a.type==='person'),...q.filter(a=>a.type==='robot')]:q;const left=[];
   for(const a of order){if(this.canBoard(c,a,q)){busy+=a.type==='robot'?SPEC.boardRobot:SPEC.boardPerson;this.board(c,a);if(dir===0)c.dir=dir=d;}else left.push(a);}
   for(const a of left)if(a.type==='person'&&!a.blocked&&c.riders.some(x=>x.type==='robot')){a.blocked=true;this.stats.blockedByRobot++;}
   if(left.length){this.queues.set(key,left);this.assign(g,f,d,c);}else{this.queues.delete(key);this.clearCall(key);}}
  c.timer=busy;}
 clearCall(key){const o=this.callOwner.get(key);if(o)o.calls.delete(key);this.callOwner.delete(key);}
 canBoard(c,a,q){const size=a.type==='robot'?SPEC.robotSize:1;if(c.load+size>c.g.cap)return false;const robotIn=c.riders.some(x=>x.type==='robot'),pol=this.g.robotPolicy;
  if(pol==='exclusive'&&c.g.users!=='robots'){if(a.type==='robot'&&c.riders.length>0)return false;if(a.type==='person'&&robotIn)return false;}
  if(a.type==='robot'&&pol==='people-first'&&q.some(x=>x.type==='person'&&!c.riders.includes(x)))return false;
  return true;}
 board(c,a){c.riders.push(a);c.load+=a.type==='robot'?SPEC.robotSize:1;a.state='riding';a.car=c;a.wait+=this.time-a.waitStart;
  if(a.type==='robot'){a.trip.waits.push(this.time-a.waitStart);a.memory[a.legs[a.leg].g.id]=(a.memory[a.legs[a.leg].g.id]??(this.time-a.waitStart))*.6+(this.time-a.waitStart)*.4;}
  const robots=c.riders.filter(x=>x.type==='robot'),people=c.riders.filter(x=>x.type==='person');
  if(robots.length&&people.length){for(const p of people)if(!p.shared){p.shared=true;this.stats.sharedPeople++;}for(const r of robots)if(!r.trip.shared){r.trip.shared=true;this.stats.robotShared++;}}}
 alight(a,f){a.car=null;a.floor=f;if(a.type==='robot'&&this.layer){this.layer.alight(a,f);return;}if(a.leg<a.legs.length-1){a.leg++;a.state='walking';a.timer=SPEC.transferWalk;return;}
  if(a.type==='person'){a.state='done';this.stats.done.push({t0:a.t0,t1:this.time,wait:a.wait,journey:this.time-a.t0,legs:a.legs.length,shared:a.shared});}
  else{const t=a.trip;this.stats.robotTrips.push({t0:t.t0,t1:this.time,trip:this.time-t.t0,wait:t.waits.reduce((x,y)=>x+y,0),legs:a.legs.length,service:t.service,shared:!!t.shared,held:t.held});a.trip=null;a.tasks++;a.state='working';a.timer=this.rr.range(...SPEC.robotWork);}}

 // ---- robots choose a task floor, then the faster of the routes they know
 robotStep(a,dt){if(a.state==='working'){a.timer-=dt;if(a.timer>0)return;
   const to=a.floor!==0&&this.rr.u()<.25?0:this.rr.pick(this.offices.filter(f=>f!==a.floor));a.target=to;a.state='holding';a.held=0;}
  if(a.state==='holding'){const inPeak=this.time>=SPEC.peak[0]&&this.time<SPEC.peak[1];
   if(this.g.robotPolicy==='offpeak'&&inPeak){a.held+=dt;this.stats.heldSeconds+=dt;return;}
   const opts=[];const svc=this.groups.some(gr=>gr.users==='robots');
   if(this.g.robotPolicy==='dedicated'&&svc)opts.push([this.route(a,a.floor,a.target,true),true]);
   else{opts.push([this.route(a,a.floor,a.target,false),false]);if(svc)opts.push([this.route(a,a.floor,a.target,true),true]);}
   let best=null,bt=Infinity;for(const [r,svcUse]of opts){if(!r)continue;const est=r.t+r.legs.reduce((s,L)=>s+(a.memory[L.g.id]??15),0);if(est<bt){bt=est;best=[r,svcUse];}}
   if(!best){a.state='working';a.timer=30;this.stats.robotDenied++;return;}
   a.legs=best[0].legs;a.leg=0;a.trip={t0:this.time-a.held,waits:[],service:best[1],held:a.held};this.startLeg(a);}}

 // ---- demand
 demand(dt){const t=this.time,[p0,p1]=SPEC.peak,shape=t<p0?.4+.6*t/p0:t<p1?1:Math.max(.3,1-.7*(t-p1)/(SPEC.duration-p1));
  const rate=this.population*this.scn.peakShare/300*shape*(this.g.scenario==='lunch'?this.lunchF??1:1);let n=rate*dt;while(n>0){if(this.r.u()<Math.min(1,n)){const k=this.r.u(),o=this.offices;
   if(this.g.scenario==='morning'){if(k<.92)this.spawnPerson(0,this.r.pick(o));else{const a=this.r.pick(o),b=this.r.pick(o);if(a!==b)this.spawnPerson(a,b);}}
   else if(this.g.scenario==='lunch'){if(k<.45)this.spawnPerson(0,this.r.pick(o));else if(k<.9)this.spawnPerson(this.r.pick(o),0);else{const a=this.r.pick(o),b=this.r.pick(o);if(a!==b)this.spawnPerson(a,b);}}
   else{if(k<.2)this.spawnPerson(0,this.r.pick(o));else if(k<.4)this.spawnPerson(this.r.pick(o),0);else{const a=this.r.pick(o),b=this.r.pick(o);if(a!==b)this.spawnPerson(a,b);}}}n-=1;}}

 update(dt=SPEC.dt){this.demand(dt);if(this.layer)this.layer.update(dt);else for(const a of this.robots)this.robotStep(a,dt);
  for(const a of this.active)if(a.state==='walking'){a.timer-=dt;if(a.timer<=0)this.startLeg(a);}
  for(const c of this.cars)this.stepCar(c,dt);this.time+=dt;
  if(this.time>=this.nextTrace){this.nextTrace+=this.traceEvery;this.trace.push([+this.time.toFixed(1),...this.cars.map(c=>+c.pos.toFixed(2)),...this.cars.map(c=>c.riders.some(x=>x.type==='robot')?1:0)]);}
  if(this.active.length>4000)this.active=this.active.filter(a=>a.state!=='done');}
 run(seconds=SPEC.duration){const n=Math.round(seconds/SPEC.dt);for(let i=0;i<n;i++)this.update(SPEC.dt);return this;}

 // ---- performance
 performance(){const st=this.stats,done=st.done,waiting=this.people.filter(p=>p.state!=='done');
  // People still waiting at the end count with the wait they have had so far (so a jammed design cannot hide its queue).
  const waits=[...done.map(d=>d.wait),...waiting.map(p=>p.wait+(p.state==='waiting'?this.time-p.waitStart:0))].sort((a,b)=>a-b);
  const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,pct=(a,q)=>a.length?a[Math.min(a.length-1,Math.floor(q*a.length))]:0;
  const journeys=[...done.map(d=>d.journey),...waiting.map(p=>this.time-p.t0)];
  let peak5=0;const t1=done.map(d=>d.t1).sort((a,b)=>a-b);for(let i=0,j=0;i<t1.length;i++){while(t1[i]-t1[j]>300)j++;peak5=Math.max(peak5,i-j+1);}
  const rt=st.robotTrips,space=spaceReport(this.g,this.groups);
  const people={spawned:this.people.length,done:done.length,awt:+mean(waits).toFixed(1),p95:+pct(waits,.95).toFixed(1),over60:+(waits.filter(w=>w>60).length/Math.max(1,waits.length)*100).toFixed(1),
   journey:+mean(journeys).toFixed(1),hc5:+(peak5/Math.max(1,this.population)*100).toFixed(1),queueEnd:waiting.filter(p=>p.state==="waiting").length,population:this.population};
  const robots={count:this.g.robots,trips:rt.length,tripsPerHour:+(rt.length/(this.time/3600)).toFixed(0),meanTrip:+mean(rt.map(x=>x.trip)).toFixed(1),meanWait:+mean(rt.map(x=>x.wait)).toFixed(1),
   transfers:+mean(rt.map(x=>x.legs-1)).toFixed(2),sharedRides:st.robotShared,serviceShare:+(rt.filter(x=>x.service).length/Math.max(1,rt.length)*100).toFixed(0),heldMinutes:+(st.heldSeconds/60).toFixed(0)};
  const fl=this.layer?.performance()??null;if(fl)Object.assign(robots,{walkPerTrip:fl.walkPerTrip,floorsMapped:fl.floorsMapped,landmarks:fl.landmarks,reuse:fl.reuse,lobbySearchNew:fl.lobbySearchNew,lobbySearchReused:fl.lobbySearchReused,replans:fl.replans,floorTasks:fl.floorTasks,doorsClosed:fl.doorsClosed});
  const conflict={encounterPct:fl?fl.encounterShare:0,sharedPeoplePct:+(st.sharedPeople/Math.max(1,this.people.length)*100).toFixed(1),blockedByRobot:st.blockedByRobot};
  const parts={wait:clamp01(1-(people.awt-15)/45),journey:clamp01(1-(people.journey-60)/120),robots:this.g.robots?clamp01(1-(robots.meanTrip-(fl?120:60))/(fl?300:240))*(rt.length?1:0):1,
   separation:clamp01(1-conflict.sharedPeoplePct/10-conflict.blockedByRobot/Math.max(1,this.people.length)*20-conflict.encounterPct/50),space:clamp01((space.efficiency-.7)/.15),cost:clamp01(1-(space.cost-10)/40)};
  const W={wait:.3,journey:.15,robots:.15,separation:.1,space:.15,cost:.15};
  // A design that cannot clear its queue fails, however cheap or compact it is.
  const service=clamp01(1-3*people.queueEnd/Math.max(1,people.spawned));
  const score=+(100*service*Object.entries(W).reduce((s,[k,w])=>s+w*parts[k],0)).toFixed(1);
  return {score,service:+service.toFixed(3),parts:Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,+v.toFixed(3)])),weights:W,people,robots,conflict,
   site:fl?{clock:fl.clock,weather:fl.weather,temp:fl.temp,dni:fl.dni,sun:fl.sun,glare:fl.glare}:null,
   building:{floors:this.g.floors,cars:space.cars,shaftsGround:space.shaftsGround,coreMax:space.coreMax,efficiency:+(space.efficiency*100).toFixed(1),net:space.net,gross:space.gross,cost:space.cost},time:this.time};}

 snapshot(){const wait=new Array(this.g.floors).fill(0),rwait=new Array(this.g.floors).fill(0);
  for(const [k,q]of this.queues){const f=+k.split('|')[1];for(const a of q)(a.type==='robot'?rwait:wait)[f]++;}
  const rfloor=new Array(this.g.floors).fill(0);for(const r of this.robots)if(r.state!=='riding')rfloor[r.floor]++;
  return {time:this.time,cars:this.cars.map(c=>({g:c.g.id,pos:c.pos,load:c.load,cap:c.g.cap,dir:c.dir,robot:c.riders.some(x=>x.type==='robot'),people:c.riders.filter(x=>x.type==='person').length})),
   wait,rwait,rfloor,score:this.performance()};}
}

export function evaluateTower(genome,opts={}){const t=new Tower(genome,opts);t.run(opts.seconds??SPEC.duration);return t.performance();}
