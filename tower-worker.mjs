// Web Worker: evaluates one tower genome headlessly.
//   {cmd:'run', id, genome, seconds, trace} -> {id, perf, snap, trace?}
import {Tower,SPEC} from './tower-sim.mjs?v=20261201';
self.onmessage=e=>{const m=e.data;if(m.cmd!=='run')return;const t=new Tower(m.genome);t.run(m.seconds??SPEC.duration);
 self.postMessage({id:m.id,perf:t.performance(),snap:m.trace?t.snapshot():null,trace:m.trace?t.trace:null});};
