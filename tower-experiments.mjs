// Batch experiments for the Hearth Tower study. Every configuration runs the whole building (lifts,
// people, and every floor plan with the robots walking, scanning and mapping it) on three seeds
// (different arrival streams and robot tasks); the results are averaged. Runs are spread over
// worker threads.
//   node tower-experiments.mjs            -> tower-results/*.csv and tower-results/results.json
import {presets,mutateTower,clone,describeTower} from './tower-sim.mjs?v=20261202';
import {evaluateFull} from './tower-floors.mjs?v=20261202';
import {writeFileSync,mkdirSync} from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {availableParallelism} from 'node:os';

if(!isMainThread){parentPort.on('message',({i,g,o})=>parentPort.postMessage({i,r:evaluateFull(g,o)}));}
else await main();

async function main(){
const SEEDS=[11,23,37];
const P=presets(),base={...P.zoned};
// a small pool: each job is one (genome, options) run
const pool=Array.from({length:Math.max(1,availableParallelism()-0)},()=>new Worker(new URL(import.meta.url)));const queue=[],waiting=new Map();let nextId=0,done=0;
const idle=[...pool];for(const w of pool)w.on('message',({i,r})=>{waiting.get(i)(r);waiting.delete(i);done++;idle.push(w);pump();});
function pump(){while(idle.length&&queue.length){const w=idle.pop(),j=queue.shift();w.postMessage(j);}}
const job=(g,o={})=>new Promise(res=>{const i=nextId++;waiting.set(i,res);queue.push({i,g,o});pump();});
async function run(g,o={}){const rs=await Promise.all(SEEDS.map(seed=>job({...g,seed},o)));const avg=f=>+(rs.reduce((a,r)=>a+f(r),0)/rs.length).toFixed(2);
 return {score:avg(r=>r.score),awt:avg(r=>r.people.awt),p95:avg(r=>r.people.p95),journey:avg(r=>r.people.journey),hc5:avg(r=>r.people.hc5),queueEnd:avg(r=>r.people.queueEnd),
  robotTrip:avg(r=>r.robots.meanTrip),robotWait:avg(r=>r.robots.meanWait),robotTrips:avg(r=>r.robots.trips),transfers:avg(r=>r.robots.transfers),
  robotWalk:avg(r=>r.robots.walkPerTrip??0),floorsMapped:avg(r=>r.robots.floorsMapped??0),reuse:avg(r=>r.robots.reuse??0),replans:avg(r=>r.robots.replans??0),
  sharedPct:avg(r=>r.conflict.sharedPeoplePct),blocked:avg(r=>r.conflict.blockedByRobot),encounterPct:avg(r=>r.conflict.encounterPct??0),
  cars:rs[0].building.cars,shafts:rs[0].building.shaftsGround,coreMax:rs[0].building.coreMax,efficiency:rs[0].building.efficiency,net:rs[0].building.net,cost:rs[0].building.cost};}
const all=xs=>Promise.all(xs);
const csv=rows=>{const keys=Object.keys(rows[0]);return [keys.join(','),...rows.map(r=>keys.map(k=>typeof r[k]==='string'&&r[k].includes(',')?`"${r[k]}"`:r[k]).join(','))].join('\n')+'\n';};
const out={};const t0=Date.now();

// E1 Zoning and core area (people only, then with 20 shared robots).
const zonings={1:[[39]],2:[[19,39]],3:[[13,26,39]],4:[[10,20,30,39]]};
const e1j=[];
for(const robots of [0,20])for(const [k,[tops]]of Object.entries(zonings))for(let c=3;c<=8;c++){const g={...base,robots,zoneTops:tops,cars:tops.map(()=>c),sky:-1,shuttleCars:0,robotCars:0,robotPolicy:'shared'};
 e1j.push(run(g).then(r=>({scheme:`${k} zone${k>1?'s':''}`,robots,carsPerZone:c,shuttles:0,...r})));}
for(const robots of [0,20])for(const c of [3,4,5,6])for(const sh of [2,3,4,5]){const g={...P.sky,robots,cars:[c,c,c,c],shuttleCars:sh,robotPolicy:'shared'};e1j.push(run(g).then(r=>({scheme:'sky lobby (4 zones)',robots,carsPerZone:c,shuttles:sh,...r})));}
const e1=await all(e1j);out.zoning=e1;console.log('E1',done,'runs');

// E2 "Put a bunch of robots in a tall building": robot count × sharing policy, same 3-zone, 6-car building.
const e2j=[];
for(const robots of [0,10,20,30,40])for(const [policy,robotCars]of [['shared',0],['people-first',0],['exclusive',0],['offpeak',0],['dedicated',1],['dedicated',2],['dedicated',3],['shared',2]]){
 const g={...base,robots,robotPolicy:policy,robotCars};e2j.push(run(g).then(r=>({policy:policy+(robotCars?` +${robotCars} service`:''),robots,...r})));}
const e2=await all(e2j);out.robots=e2;console.log('E2',done,'runs');

// E3 Equal shafts: where should the 19th–24th shaft go? Extra passenger cars or robot-only service lifts.
const e3j=[];
for(const extra of [0,1,2,3,4,5,6]){const add=[0,0,0];for(let i=0;i<extra;i++)add[i%3]++;
 const asPassenger={...base,cars:base.cars.map((c,i)=>Math.min(8,c+add[i])),robotPolicy:'shared',robotCars:0};
 const asService={...base,robotPolicy:extra?'dedicated':'shared',robotCars:Math.min(3,extra),cars:base.cars.map((c,i)=>Math.min(8,c+(extra>3?add[i]-(i<3?1:0):0)))};
 e3j.push(run(asPassenger).then(r=>({extraShafts:extra,use:'passenger cars, shared with robots',...r})));
 if(extra)e3j.push(run(asService).then(r=>({extraShafts:extra,use:`${Math.min(3,extra)} robot service lift${extra>1?'s':''}${extra>3?` + ${extra-3} passenger`:''}`,...r})));}
const e3=await all(e3j);out.equalShafts=e3;

// E4 Single floor vs many floors: robot trip time by building scheme (wait, ride, transfers).
const e4=await all([['3 zones, shared',{...base}],['sky lobby, shared',{...P.sky}],['3 zones + 3 service lifts',{...P.separated}],['sky lobby + 3 service lifts',{...P.sky,robotCars:3,robotPolicy:'dedicated'}]].map(([name,g])=>run(g).then(r=>({scheme:name,...r}))));
out.multiFloor=e4;console.log('E3-4',done,'runs');

// E6 Floors: how the floor plan and what robots know change their trips.
const e6j=[],prop={...P.sky,robotCars:3,robotPolicy:'dedicated'};
for(const [name,g]of [['3 zones, shared',base],['sky lobby, shared',P.sky],['sky lobby + 3 service lifts',prop]]){
 for(const [know,o,gg]of [['explore, no memory reuse',{memoryReuse:false},{}],['explore + typical-floor memory',{},{}],['repeated fit-out + memory',{},{fitout:'repeated'}],['given ground + sky lobby maps',{},{robotMaps:'transfer'}],['given the building map',{},{robotMaps:'building'}]])
  e6j.push(run({...g,...gg},o).then(r=>({study:'knowledge',scheme:name,variant:know,...r})));
 for(const d of [2.4,3.0,3.6,4.2])e6j.push(run({...g,lobbyDepth:d}).then(r=>({study:'lobby depth',scheme:name,variant:`${d} m`,...r})));}
for(const sl of ['back','shared'])e6j.push(run({...prop,serviceLobby:sl}).then(r=>({study:'service lobby',scheme:'sky lobby + 3 service lifts',variant:sl==='back'?'own side of the core':'beside passenger lobbies',...r})));
const e6=await all(e6j);out.floors=e6;console.log('E6',done,'runs');

// E7 Real place and time: the same building on different days at Avery Hall (sun → glare; weather → lunch).
const e7j=[];
for(const [date,why]of [['2026-03-20','equinox: low sun in the east at 8:30'],['2026-06-21','solstice: sun already high'],['2026-12-21','winter: sun barely up at 8:30']])for(const scenario of ['morning','lunch'])
 e7j.push(run({...P.sky,scenario},{date}).then(r=>({date,why,scenario,...r})));
const e7=await all(e7j);out.site=e7;console.log('E7',done,'runs');

// E5 Evolution, twice: from the baseline and from the proposed sky-lobby + service-lift scheme.
async function evolveFrom(start,label,epochs=20,lambda=8){let best={genome:clone(start),...await run(start)};const hist=[{from:label,epoch:0,best:best.score,change:'start'}];
 for(let e=1;e<=epochs;e++){const cands=Array.from({length:lambda},(_,i)=>mutateTower(best.genome,e*7919+i*131+3));let top=null;
  const rs=await all(cands.map(c=>run(c.genome)));cands.forEach((c,i)=>{const r=rs[i];if(!top||r.score>top.score)top={genome:c.genome,changes:c.changes,...r};});
  if(top.score>best.score){best=top;hist.push({from:label,epoch:e,best:best.score,change:top.changes.join('; ')});}else hist.push({from:label,epoch:e,best:best.score,change:'(no improvement)'});}
 const {genome,...m}=best;return {history:hist,best:{genome,description:describeTower(genome),...m,changes:undefined}};}
const [evoBase,evoProp]=await all([evolveFrom(base,'baseline'),evolveFrom(prop,'proposal')]);
out.evolution={fromBaseline:evoBase,fromProposal:evoProp};const hist=[...evoBase.history,...evoProp.history];

mkdirSync('tower-results',{recursive:true});
writeFileSync('tower-results/zoning.csv',csv(e1));writeFileSync('tower-results/robots.csv',csv(e2));writeFileSync('tower-results/equal-shafts.csv',csv(e3));writeFileSync('tower-results/multi-floor.csv',csv(e4));
writeFileSync('tower-results/floors.csv',csv(e6));writeFileSync('tower-results/site.csv',csv(e7));writeFileSync('tower-results/evolution.csv',csv(hist));writeFileSync('tower-results/results.json',JSON.stringify({seeds:SEEDS,generated:'node tower-experiments.mjs',...out},null,1));
console.log(`done in ${((Date.now()-t0)/1000).toFixed(0)} s, ${done} runs`);for(const w of pool)w.terminate();}
