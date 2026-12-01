// Checks for the vertical-circulation simulation:   node tower-test.mjs
import {Tower,evaluateTower,presets,mutateTower,validTower,deriveGroups,spaceReport,skyFloor,SPEC} from './tower-sim.mjs?v=20261202';
const P=presets();let pass=0,fail=0;
const check=(name,ok,info='')=>{console.log(`${ok?'PASS':'FAIL'}  ${name}${info?`  (${info})`:''}`);ok?pass++:fail++;};

// 1. Presets are valid and deterministic.
check('Presets are valid genomes',Object.values(P).every(validTower));
const a=evaluateTower(P.zoned),b=evaluateTower(P.zoned);check('Same genome and seed give the same result',JSON.stringify(a)===JSON.stringify(b),`score ${a.score}`);
const c=evaluateTower({...P.zoned,seed:99});check('A different seed gives a different arrival stream',c.people.spawned!==a.people.spawned||c.people.awt!==a.people.awt);

// 2. Mutation keeps genomes valid and leaves the brief alone.
let g=P.zoned,ok=true,brief=true;for(let i=0;i<300;i++){const m=mutateTower(g,i+1);if(!validTower(m.genome))ok=false;if(m.genome.floors!==40||m.genome.robots!==20||m.genome.peoplePerFloor!==100)brief=false;g=m.genome;}
check('300 generations of mutation stay valid',ok);check('Mutation never changes the brief (floors, people, robots)',brief);

// 3. Every person is accounted for, and every leg uses a bank that serves both ends.
const t=new Tower(P.sky).run();const st=t.people.reduce((m,p)=>(m[p.state]=(m[p.state]??0)+1,m),{});
check('Every person is done, waiting, riding or walking',t.people.every(p=>['done','waiting','riding','walking'].includes(p.state)),JSON.stringify(st));
check('Every leg is served by its bank',t.people.every(p=>p.legs.every(L=>L.g.set.has(L.from)&&L.g.set.has(L.to))));
const S=skyFloor(P.sky),up=t.people.filter(p=>p.legs.at(-1).to>S&&p.legs[0].from===0);
check('People going above the sky lobby change there (2 legs)',up.length>0&&up.every(p=>p.legs.length===2&&p.legs[0].to===S),`${up.length} trips`);
check('Cars never carry more than their capacity',t.cars.every(c=>c.load<=c.g.cap));

// 4. Robot policies do what they say.
const ded=evaluateTower(P.separated);check('Dedicated service lifts: no person ever shares a car with a robot',ded.conflict.sharedPeoplePct===0&&ded.robots.serviceShare==100&&ded.robots.trips>0);
const exc=evaluateTower({...P.zoned,robotPolicy:'exclusive'});check('Separate in time: no shared rides',exc.conflict.sharedPeoplePct===0&&exc.robots.sharedRides===0);
const pf=evaluateTower({...P.zoned,robotPolicy:'people-first'});check('People first: no person left behind for a robot',pf.conflict.blockedByRobot===0);
const off=new Tower({...P.zoned,robotPolicy:'offpeak'}).run();check('Off-peak: robots are held during the peak',off.stats.heldSeconds>0&&off.stats.robotTrips.every(r=>r.t0+r.held<SPEC.peak[0]||r.t0+r.held>=SPEC.peak[1]-1));
const none=evaluateTower({...P.zoned,robots:0}),shared=evaluateTower(P.zoned);check('Robots in shared cars make people wait longer',shared.people.awt>none.people.awt,`${none.people.awt} → ${shared.people.awt} s`);
check('With dedicated service lifts people wait as if there were no robots',ded.people.awt===none.people.awt,`${ded.people.awt} s`);

// 5. Space model.
const sz=spaceReport(P.zoned),ss=spaceReport(P.sky);check('A sky lobby puts fewer shafts on the ground floor than three zones',ss.shaftsGround<sz.shaftsGround,`${ss.shaftsGround} vs ${sz.shaftsGround}`);
check('Shafts drop off above each low zone',sz.perFloor[30].shafts<sz.perFloor[5].shafts,`${sz.perFloor[5].shafts} at L5, ${sz.perFloor[30].shafts} at L30`);
check('Single zone fails the peak; three zones clear it',evaluateTower({...P.single,robots:0}).people.queueEnd>evaluateTower({...P.zoned,cars:[7,7,7],robots:0}).people.queueEnd*10);

// 6. Speed (the designer evaluates many candidates).
const t0=performance.now();for(let i=0;i<5;i++)evaluateTower({...P.sky,seed:i+1});const ms=(performance.now()-t0)/5;check('One 30-minute, 40-floor evaluation runs in under 1 s',ms<1000,`${ms.toFixed(0)} ms`);

// 7. One building: every floor has a plan generated from the lifts, and robots move on it.
const FL=await import('./tower-floors.mjs?v=20261202');const {floorPlan,coreLayout,createTower,evaluateFull,glareAt,C:CELL,N:NC,cellAt,id:cid}=FL;
let plansOk=true,lobbiesOk=true,shaftsOk=true,why='';
for(const name of ['zoned','sky','separated']){const g=P[name],G=deriveGroups(g),L=coreLayout(g,G);
 for(let f=0;f<g.floors;f++){const p=floorPlan(g,f,G,L);
  for(const l of p.lobbies){const k=cid(cellAt(l.inside.x),cellAt(l.inside.z));if(!p.reach[k]){plansOk=false;why=`${name} ${p.label} lobby ${l.label}`;}}
  for(const r of p.rooms){const d=p.doors.find(x=>x.room===p.rooms.indexOf(r));if(!r.closed&&d&&!p.reach[d.k]){plansOk=false;why=`${name} ${p.label} ${r.name}`;}}
  if(!p.spots.length){plansOk=false;why=`${name} ${p.label} no desks`;}
  const stops=G.filter(gr=>gr.set.has(f)).map(gr=>gr.id).sort().join(),lob=p.lobbies.map(l=>l.group).sort().join();if(stops!==lob)lobbiesOk=false;
  for(const b of L.bays){if(!(f>=b.gr.lo&&f<=b.gr.hi))continue;for(const c of b.cars){const k=cid(cellAt(c.cx),cellAt(c.cz));if(p.grid[k]!==CELL.SHAFT)shaftsOk=false;}}}}
check('Every lift lobby, open room and desk area is reachable on all 40 floors (3 designs)',plansOk,why);
check('A floor has a lift lobby exactly for the banks that stop there',lobbiesOk);
check('Every car has a shaft on every floor it passes, where the 3D view puts it',shaftsOk);
const ld=d=>{const L=coreLayout({...P.zoned,lobbyDepth:d});return (L.z1-L.z0)*(L.x1-L.x0);};check('Deeper lift lobbies make a bigger core',ld(4.2)>ld(2.4),`${ld(2.4).toFixed(0)} → ${ld(4.2).toFixed(0)} m²`);
const GZ=deriveGroups({...P.zoned,fitout:'repeated'}),a5=floorPlan({...P.zoned,fitout:'repeated'},5,GZ),a8=floorPlan({...P.zoned,fitout:'repeated'},8,GZ),v8=floorPlan(P.zoned,8,deriveGroups(P.zoned));
const same=(x,y)=>x.grid.every((v,k)=>v===y.grid[k]||v===CELL.CLOSED||y.grid[k]===CELL.CLOSED);check('Repeated fit-out: floors of one zone share a plan; varied: they differ',same(a5,a8)&&!same(a5,v8));
const {conditionsAt}=await import('./realworld.mjs?v=20261202'),ga=d=>glareAt(conditionsAt(new Date(d),null));
check('Glare: low March morning sun enters the east façade; none at noon in June or at night',ga('2026-03-20T13:00:00Z').some(x=>x.side==='E')&&ga('2026-06-21T17:00:00Z').length===0&&ga('2026-03-20T03:00:00Z').length===0,ga('2026-03-20T13:00:00Z').map(x=>x.side).join(''));
const t1=performance.now(),e1=evaluateFull(P.sky),ms1=performance.now()-t1,e2=evaluateFull(P.sky);
check('A run with every floor is deterministic',JSON.stringify(e1)===JSON.stringify(e2));check('A run with every floor takes under 4 s',ms1<4000,`${ms1.toFixed(0)} ms`);
check('Robots finish trips, map new floors and plan around obstacles',e1.robots.trips>30&&e1.robots.floorsMapped>2&&e1.robots.landmarks>10&&e1.robots.replans>0,`${e1.robots.trips} trips, ${e1.robots.floorsMapped} floors mapped`);
const tw=createTower(P.zoned);tw.run(900);const bad=tw.robots.filter(r=>r.state!=='riding'&&[CELL.WALL,CELL.SHAFT,CELL.CORE,CELL.DESK].includes(tw.layer.plan(r.floor).grid[cid(cellAt(r.x),cellAt(r.z))]));
check('No robot stands inside a wall, shaft or desk',bad.length===0,bad.map(r=>r.id).join(' '));
const knownOnly=tw.robots.every(r=>[...r.maps.keys()].every(f=>r.known.has(f)||f===r.floor));check('A robot only has maps of floors it has been on',knownOnly);
check('Typical-floor memory is reused when on, never when off',evaluateFull(P.zoned).robots.reuse>0&&evaluateFull(P.zoned,{memoryReuse:false}).robots.reuse===0);
const avg=(o)=>[11,23,37,41].reduce((s,seed)=>s+evaluateFull({...P.zoned,seed,...o}).robots.walkPerTrip,0)/4,wOwn=avg({}),wAll=avg({robotMaps:'building'});
check('Robots given the building map walk less than robots that explore',wAll<wOwn*.85,`${wOwn.toFixed(0)} → ${wAll.toFixed(0)} m per trip`);

console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0);
