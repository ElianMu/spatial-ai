// 3D view of the 40-storey tower: glass floor slabs, the core generated from the lift design (one
// shaft per car, coloured by bank, spanning exactly the floors it passes through, at the same place
// as in the floor plans), moving cars, people queuing in each lift lobby, and every robot at its real
// position on its floor. The selected floor carries its live plan as a texture. Driven by the same
// simulation as the floor plan and the section, so all views always agree.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {skyFloor,SPEC} from './tower-sim.mjs?v=20261202';
import {coreLayout,PLATE,N,centre} from './tower-floors.mjs?v=20261202';
import {groupColor,PEOPLE,ROBOT} from './tower-draw.mjs?v=20261202';
import {drawFloor} from './tower-floorview.mjs?v=20261202';

const H=SPEC.floorHeight,HALF=PLATE/2,MAXCROWD=1600;

export function createTowerView(container,{onPickFloor}={}){
 const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
 renderer.setClearColor(0xF3F4F1);container.appendChild(renderer.domElement);
 const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xF3F4F1,260,520);
 const camera=new THREE.PerspectiveCamera(32,1,1,2000);camera.position.set(150,120,170);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,70,0);controls.maxPolarAngle=Math.PI*.49;controls.minDistance=30;controls.maxDistance=600;
 scene.add(new THREE.HemisphereLight(0xffffff,0xb9c0bc,1.6));const sun=new THREE.DirectionalLight(0xffffff,1.4);sun.position.set(120,220,80);scene.add(sun);
 const ground=new THREE.Mesh(new THREE.CircleGeometry(160,64),new THREE.MeshLambertMaterial({color:0xE4E7E3}));ground.rotation.x=-Math.PI/2;ground.position.y=-.2;scene.add(ground);
 const building=new THREE.Group();scene.add(building);
 let state=null;

 function clear(){for(const c of [...building.children]){building.remove(c);c.traverse?.(o=>{o.geometry?.dispose();if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.map?.dispose();m.dispose();});});}}

 function build(genome,layer){clear();const N_=genome.floors,S=skyFloor(genome),L=layer?.layout??coreLayout(genome),groups=layer?.groups;
  const slabGeo=new THREE.BoxGeometry(PLATE,.35,PLATE),edgeGeo=new THREE.EdgesGeometry(slabGeo);
  for(let f=0;f<=N_;f++){const sky=f===S,lobby=f===0;
   const m=new THREE.Mesh(slabGeo,new THREE.MeshLambertMaterial({color:sky?0x127F83:lobby?0x4A5459:0xffffff,transparent:true,opacity:sky?.38:lobby?.3:.09,depthWrite:false}));m.position.y=f*H;building.add(m);
   const e=new THREE.LineSegments(edgeGeo,new THREE.LineBasicMaterial({color:sky?0x127F83:0x7C868B,transparent:true,opacity:sky?.9:.35}));e.position.y=f*H;building.add(e);}
  const mull=new THREE.MeshLambertMaterial({color:0xA9B1B4});for(let i=0;i<=5;i++)for(const [x,z]of [[-20+i*8,-20],[-20+i*8,20],[-20,-20+i*8],[20,-20+i*8]]){const c=new THREE.Mesh(new THREE.BoxGeometry(.25,N_*H,.25),mull);c.position.set(x,N_*H/2,z);building.add(c);}
  // core: one shaft per car, exactly where the floor plans put it
  const shafts=[];
  for(const b of L.bays){const gr=b.gr,col=new THREE.Color(groupColor(gr)),h=(gr.hi-gr.lo+1)*H,y0=gr.lo*H;
   for(const c of b.cars){const w=c.x1-c.x0,d=c.z1-c.z0,x=c.cx-HALF,z=c.cz-HALF;
    const shaft=new THREE.Mesh(new THREE.BoxGeometry(w*.92,h,d*.92),new THREE.MeshLambertMaterial({color:col,transparent:true,opacity:.13,depthWrite:false}));shaft.position.set(x,y0+h/2,z);building.add(shaft);
    const se=new THREE.LineSegments(new THREE.EdgesGeometry(shaft.geometry),new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.55}));se.position.copy(shaft.position);building.add(se);
    const car=new THREE.Mesh(new THREE.BoxGeometry(w*.8,H*.62,d*.8),new THREE.MeshLambertMaterial({color:col}));car.position.set(x,gr.lobby*H+H*.31,z);building.add(car);
    const ring=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w*.9,H*.7,d*.9)),new THREE.LineBasicMaterial({color:new THREE.Color(ROBOT)}));ring.visible=false;car.add(ring);
    shafts.push({gr,car,ring});}}
  // stairs, risers and toilets
  const coreMat=new THREE.MeshLambertMaterial({color:0x8D969A,transparent:true,opacity:.18,depthWrite:false});
  for(const r of [L.endBlock,L.spine]){const w=r.x1-r.x0,d=r.z1-r.z0;if(w<=0||d<=0)continue;const m=new THREE.Mesh(new THREE.BoxGeometry(w,N_*H,d),coreMat);m.position.set((r.x0+r.x1)/2-HALF,N_*H/2,(r.z0+r.z1)/2-HALF);building.add(m);}
  const people=new THREE.InstancedMesh(new THREE.CylinderGeometry(.22,.22,1.7,8),new THREE.MeshLambertMaterial({color:new THREE.Color(PEOPLE)}),MAXCROWD);
  const robots=new THREE.InstancedMesh(new THREE.BoxGeometry(.8,.9,.8),new THREE.MeshLambertMaterial({color:new THREE.Color(ROBOT)}),200);
  people.count=0;robots.count=0;building.add(people,robots);
  // the selected floor: highlighted, with its live plan as a texture
  const planCanvas=document.createElement('canvas');planCanvas.width=planCanvas.height=512;Object.defineProperty(planCanvas,'getBoundingClientRect',{value:()=>({width:256,height:256})});
  const tex=new THREE.CanvasTexture(planCanvas);tex.colorSpace=THREE.SRGBColorSpace;
  const planMesh=new THREE.Mesh(new THREE.PlaneGeometry(PLATE,PLATE),new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:.95,side:THREE.DoubleSide}));planMesh.rotation.x=-Math.PI/2;building.add(planMesh);
  const hover=new THREE.Mesh(new THREE.BoxGeometry(PLATE+.6,H*.96,PLATE+.6),new THREE.MeshBasicMaterial({color:0x2BA9AC,transparent:true,opacity:.12,depthWrite:false}));hover.visible=false;building.add(hover);
  state={genome,layer,shafts,people,robots,N:N_,S,hover,planMesh,planCanvas,tex,selFloor:-1,planT:-1,dummy:new THREE.Object3D()};
  fit();}
 function fit(){if(!state)return;const hh=state.N*H/2+6,wh=30,t=Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),d=Math.max(hh/t,wh/(t*camera.aspect))*1.05,dir=new THREE.Vector3(1,.32,1.15).normalize();
  controls.target.set(0,hh-4,0);camera.position.copy(dir.multiplyScalar(d)).add(controls.target);controls.update();}

 function update(snap,{floor=null,selected=null}={}){if(!state||!snap)return;const {shafts,people,robots,dummy,N:NF,layer}=state;
  snap.cars.forEach((c,i)=>{const s=shafts[i];if(!s)return;s.car.position.y=c.pos*H+H*.31;s.ring.visible=c.robot;s.car.material.emissive?.setHex(c.robot?0x0b4f52:0x000000);});
  let n=0,m=0;
  if(layer){for(let f=0;f<NF;f++){for(const k of layer.crowdOn(f)){if(n>=MAXCROWD)break;if((k*7)%2)continue;dummy.position.set(centre(k%N)-HALF,f*H+1.05,centre((k/N)|0)-HALF);dummy.scale.set(1,1,1);dummy.updateMatrix();people.setMatrixAt(n++,dummy.matrix);}}
   for(const r of layer.t.robots){if(r.state==='riding')continue;const big=r.id===selected?1.6:1;dummy.position.set(r.x-HALF,r.floor*H+.65,r.z-HALF);dummy.scale.set(big,big,big);dummy.updateMatrix();robots.setMatrixAt(m++,dummy.matrix);}}
  people.count=n;robots.count=m;people.instanceMatrix.needsUpdate=true;robots.instanceMatrix.needsUpdate=true;
  // selected floor plan texture, refreshed about once a second of real time
  if(layer&&floor!=null){state.planMesh.visible=true;state.planMesh.position.y=floor*H+.25;const now=performance.now();
   if(floor!==state.selFloor||now-state.planT>800){state.selFloor=floor;state.planT=now;drawFloor(state.planCanvas,layer.floorView(floor),layer.groups,{layer,selected,bleed:true});state.tex.needsUpdate=true;}}
  else state.planMesh.visible=false;}

 // pick a floor: hover highlights it, a click (not a drag) selects it
 const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),tip=document.createElement('div');tip.className='floor-tip';tip.hidden=true;container.style.position='relative';container.appendChild(tip);
 const pickFloor=e=>{if(!state)return -1;const r=renderer.domElement.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);
  const b=new THREE.Box3(new THREE.Vector3(-HALF,0,-HALF),new THREE.Vector3(HALF,state.N*H,HALF)),hit=ray.ray.intersectBox(b,new THREE.Vector3());if(!hit)return -1;return Math.max(0,Math.min(state.N-1,Math.floor(hit.y/H+.02)));};
 const label=f=>f===0?'G':f===state.S?`S${f}`:`L${f}`;
 renderer.domElement.addEventListener('pointermove',e=>{const f=pickFloor(e);if(f<0){if(state)state.hover.visible=false;tip.hidden=true;renderer.domElement.style.cursor='';return;}
  state.hover.visible=true;state.hover.position.y=f*H+H/2;renderer.domElement.style.cursor='pointer';const r=container.getBoundingClientRect();tip.hidden=false;tip.style.left=(e.clientX-r.left+14)+'px';tip.style.top=(e.clientY-r.top+10)+'px';
  const here=state.layer?state.layer.t.robots.filter(x=>x.floor===f&&x.state!=='riding').length:0;tip.textContent=`${label(f)} · click to open this floor${here?` · ${here} robot${here>1?'s':''} here`:''}`;});
 renderer.domElement.addEventListener('pointerleave',()=>{if(state)state.hover.visible=false;tip.hidden=true;});
 let down=null;renderer.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY]);
 renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const f=pickFloor(e);if(f>=0)onPickFloor?.(f);});

 function resize(){const w=container.clientWidth,h=container.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);const a=camera.aspect;camera.aspect=w/h;camera.updateProjectionMatrix();if(Math.abs(a-w/h)>.01)fit();}
 new ResizeObserver(resize).observe(container);resize();
 let raf=0;const tick=()=>{raf=requestAnimationFrame(tick);if(!container.offsetWidth)return;controls.update();renderer.render(scene,camera);};tick();
 return {build,update,resize,fit,dispose(){cancelAnimationFrame(raf);renderer.dispose();},get genome(){return state?.genome;}};}
