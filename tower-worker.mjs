// Web Worker: evaluates one tower genome headlessly, floors and robots included.
//   {cmd:'run', id, genome, seconds, trace, site:{date, weather}} -> {id, perf, snap, trace?}
import {SPEC} from './tower-sim.mjs?v=20261202';
import {createTower} from './tower-floors.mjs?v=20261202';
self.onmessage=e=>{const m=e.data;if(m.cmd!=='run')return;const t=createTower(m.genome,m.site??{});t.run(m.seconds??SPEC.duration);
 self.postMessage({id:m.id,perf:t.performance(),snap:m.trace?t.snapshot():null,trace:m.trace?t.trace:null});};
