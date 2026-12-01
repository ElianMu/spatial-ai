// Checks for the vertical-circulation simulation:   node tower-test.mjs
import {Tower,evaluateTower,presets,mutateTower,validTower,deriveGroups,spaceReport,skyFloor,SPEC} from './tower-sim.mjs?v=20261201';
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

console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0);
