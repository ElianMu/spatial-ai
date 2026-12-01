// 3D view of the 40-storey tower: glass floor slabs, the lift core with one shaft per car
// (coloured by bank, spanning exactly the floors it passes through), the sky lobby, moving cars,
// people queuing at each lift lobby and robots on their floors. Driven by the same snapshot as
// the 2D section, so both views always show the same simulation.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {deriveGroups,skyFloor,SPEC} from './tower-sim.mjs?v=20261201';
import {groupColor,PEOPLE,ROBOT} from './tower-draw.mjs?v=20261201';

const H=SPEC.floorHeight,PLATE=40,CAR_W=2.6,CAR_D=2.9,PITCH=3.0,MAXQ=24;

export function createTowerView(container){
 const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
 renderer.setClearColor(0xF3F4F1);container.appendChild(renderer.domElement);
 const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xF3F4F1,260,520);
 const camera=new THREE.PerspectiveCamera(32,1,1,2000);camera.position.set(150,120,170);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,70,0);controls.maxPolarAngle=Math.PI*.49;controls.minDistance=30;controls.maxDistance=600;
 scene.add(new THREE.HemisphereLight(0xffffff,0xb9c0bc,1.6));const sun=new THREE.DirectionalLight(0xffffff,1.4);sun.position.set(120,220,80);scene.add(sun);
 const ground=new THREE.Mesh(new THREE.CircleGeometry(160,64),new THREE.MeshLambertMaterial({color:0xE4E7E3}));ground.rotation.x=-Math.PI/2;ground.position.y=-.2;scene.add(ground);
 const building=new THREE.Group();scene.add(building);
 let state=null;

 function clear(){for(const c of [...building.children]){building.remove(c);c.traverse?.(o=>{o.geometry?.dispose();if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());});}}

 function build(genome){clear();const N=genome.floors,groups=deriveGroups(genome),S=skyFloor(genome);
  // floor slabs: translucent glass with outlined edges; ground lobby and sky lobby tinted
  const slabGeo=new THREE.BoxGeometry(PLATE,.35,PLATE),edgeGeo=new THREE.EdgesGeometry(slabGeo);
  for(let f=0;f<=N;f++){const sky=f===S,lobby=f===0;
   const m=new THREE.Mesh(slabGeo,new THREE.MeshLambertMaterial({color:sky?0x127F83:lobby?0x4A5459:0xffffff,transparent:true,opacity:sky?.38:lobby?.3:.09,depthWrite:false}));m.position.y=f*H;building.add(m);
   const e=new THREE.LineSegments(edgeGeo,new THREE.LineBasicMaterial({color:sky?0x127F83:0x7C868B,transparent:true,opacity:sky?.9:.35}));e.position.y=f*H;building.add(e);}
  // façade mullions at the corners and every 8 m
  const mull=new THREE.MeshLambertMaterial({color:0xA9B1B4});for(let i=0;i<=5;i++)for(const [x,z]of [[-20+i*8,-20],[-20+i*8,20],[-20,-20+i*8],[20,-20+i*8]]){const c=new THREE.Mesh(new THREE.BoxGeometry(.25,N*H,.25),mull);c.position.set(x,N*H/2,z);building.add(c);}
  // core: one shaft per car, rows of banks either side of a central lift lobby
  const shafts=[];let row=0;
  for(const gr of groups){const side=row%2?1:-1,off=Math.floor(row/2),z=side*(2.2+off*PITCH+CAR_D/2),x0=-(gr.cars-1)*CAR_W/2;row++;
   const col=new THREE.Color(groupColor(gr));
   for(let k=0;k<gr.cars;k++){const x=x0+k*CAR_W,h=(gr.hi-gr.lo+1)*H,y0=gr.lo*H;
    const shaft=new THREE.Mesh(new THREE.BoxGeometry(CAR_W*.92,h,CAR_D*.9),new THREE.MeshLambertMaterial({color:col,transparent:true,opacity:.13,depthWrite:false}));shaft.position.set(x,y0+h/2,z);building.add(shaft);
    const se=new THREE.LineSegments(new THREE.EdgesGeometry(shaft.geometry),new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.55}));se.position.copy(shaft.position);building.add(se);
    const car=new THREE.Mesh(new THREE.BoxGeometry(CAR_W*.8,H*.62,CAR_D*.75),new THREE.MeshLambertMaterial({color:col}));car.position.set(x,gr.lobby*H+H*.31,z);building.add(car);
    const ring=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CAR_W*.9,H*.7,CAR_D*.85)),new THREE.LineBasicMaterial({color:new THREE.Color(ROBOT)}));ring.visible=false;car.add(ring);
    shafts.push({gr,car,ring,z});}}
  // queues: amber people and teal robots along the lift lobby of each floor
  const people=new THREE.InstancedMesh(new THREE.CylinderGeometry(.28,.28,1.7,8),new THREE.MeshLambertMaterial({color:new THREE.Color(PEOPLE)}),N*MAXQ);
  const robots=new THREE.InstancedMesh(new THREE.BoxGeometry(.9,.9,.9),new THREE.MeshLambertMaterial({color:new THREE.Color(ROBOT)}),N*16);
  people.count=0;robots.count=0;building.add(people,robots);
  // floors G–L4 are the floors modelled in detail by the 5-floor perception model: outline them
  const det=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(PLATE+1.2,5*H,PLATE+1.2)),new THREE.LineDashedMaterial({color:0x127F83,dashSize:1.2,gapSize:.8}));det.computeLineDistances();det.position.y=5*H/2;building.add(det);
  const hover=new THREE.Mesh(new THREE.BoxGeometry(PLATE+.6,H*.96,PLATE+.6),new THREE.MeshBasicMaterial({color:0x2BA9AC,transparent:true,opacity:.12,depthWrite:false}));hover.visible=false;building.add(hover);
  state={genome,groups,shafts,people,robots,N,S,hover,dummy:new THREE.Object3D()};
  fit();}
 function fit(){if(!state)return;const hh=state.N*H/2+6,wh=30,t=Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),d=Math.max(hh/t,wh/(t*camera.aspect))*1.05,dir=new THREE.Vector3(1,.32,1.15).normalize();
  controls.target.set(0,hh-4,0);camera.position.copy(dir.multiplyScalar(d)).add(controls.target);controls.update();}

 function update(snap){if(!state||!snap)return;const {shafts,people,robots,dummy,N}=state;
  snap.cars.forEach((c,i)=>{const s=shafts[i];if(!s)return;s.car.position.y=c.pos*H+H*.31;s.ring.visible=c.robot;s.car.material.emissive?.setHex(c.robot?0x0b4f52:0x000000);});
  let n=0,m=0;
  for(let f=0;f<N;f++){const q=Math.min(MAXQ,snap.wait[f]);for(let i=0;i<q;i++){const row=Math.floor(i/12),k=i%12;dummy.position.set(-7.5+k*1.25,f*H+1.05,(row?1:-1)*.8);dummy.updateMatrix();people.setMatrixAt(n++,dummy.matrix);}
   const rw=snap.rwait[f],rf=snap.rfloor[f]-rw;for(let i=0;i<Math.min(8,rw);i++){dummy.position.set(8+i*1.3,f*H+.65,0);dummy.updateMatrix();robots.setMatrixAt(m++,dummy.matrix);}
   for(let i=0;i<Math.min(8,Math.max(0,rf));i++){const a=(f*1.7+i*.9)%(Math.PI*2);dummy.position.set(Math.cos(a)*15,f*H+.65,Math.sin(a)*15);dummy.updateMatrix();robots.setMatrixAt(m++,dummy.matrix);}}
  people.count=n;robots.count=m;people.instanceMatrix.needsUpdate=true;robots.instanceMatrix.needsUpdate=true;}

 // pick a floor: hover highlights it, a click (not a drag) opens it in the 5-floor perception model
 const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),tip=document.createElement('div');tip.className='floor-tip';tip.hidden=true;container.style.position='relative';container.appendChild(tip);
 const pickFloor=e=>{if(!state)return -1;const r=renderer.domElement.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);
  const b=new THREE.Box3(new THREE.Vector3(-PLATE/2,0,-PLATE/2),new THREE.Vector3(PLATE/2,state.N*H,PLATE/2)),hit=ray.ray.intersectBox(b,new THREE.Vector3());if(!hit)return -1;return Math.max(0,Math.min(state.N-1,Math.floor(hit.y/H+.02)));};
 const label=f=>f===0?'G':f===state.S?`S${f}`:`L${f}`;
 renderer.domElement.addEventListener('pointermove',e=>{const f=pickFloor(e);if(f<0){state&&(state.hover.visible=false);tip.hidden=true;renderer.domElement.style.cursor='';return;}
  state.hover.visible=true;state.hover.position.y=f*H+H/2;renderer.domElement.style.cursor='pointer';const r=container.getBoundingClientRect();tip.hidden=false;tip.style.left=(e.clientX-r.left+14)+'px';tip.style.top=(e.clientY-r.top+10)+'px';
  tip.textContent=f<5?`${label(f)} · click to see how MOMO scans and maps this floor`:`${label(f)} · typical office floor, click to open the detailed floor model`;});
 renderer.domElement.addEventListener('pointerleave',()=>{if(state)state.hover.visible=false;tip.hidden=true;});
 let down=null;renderer.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY]);
 renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const f=pickFloor(e);if(f<0)return;location.href=f<5?`floors.html?floor=${f}`:`floors.html?floor=2&from=${f}`;});
 function resize(){const w=container.clientWidth,h=container.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);const a=camera.aspect;camera.aspect=w/h;camera.updateProjectionMatrix();if(Math.abs(a-w/h)>.01)fit();}
 new ResizeObserver(resize).observe(container);resize();
 let raf=0;const tick=()=>{raf=requestAnimationFrame(tick);if(!container.offsetWidth)return;controls.update();renderer.render(scene,camera);};tick();
 return {build,update,resize,fit,dispose(){cancelAnimationFrame(raf);renderer.dispose();},get genome(){return state?.genome;}};}
