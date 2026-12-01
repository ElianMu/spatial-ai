// Floor plan drawings: the true plan of one floor (core, lift lobbies, rooms, desks, crowds,
// glare, robots) and the same floor as one robot knows it (its occupancy map and landmarks).
import {N,RES,PLATE,C,Z,centre} from './tower-floors.mjs?v=20261202';
import {groupColor,ROBOT,PEOPLE} from './tower-draw.mjs?v=20261202';

const INK='#1F2427',MUTED='#7C868B',SHEET='#F9FAF8',FLOOR='#FFFFFF',WALL='#2B3236',DESK='#C9CEC9',CORE='#8D969A',ROOM='#F2F0EA',CORR='#F1F3F0',CLOSED='#C4483B',GLARE='rgba(242,166,0,.20)';

function fit(canvas){const dpr=Math.min(2,window.devicePixelRatio||1),r=canvas.getBoundingClientRect(),w=Math.max(200,Math.round(r.width)),h=Math.max(200,Math.round(r.height));
 if(canvas.width!==w*dpr||canvas.height!==h*dpr){canvas.width=w*dpr;canvas.height=h*dpr;}const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return {ctx,w,h};}

// Paint cells into an offscreen bitmap (one pixel per cell), then scale it up crisply.
function cells(paint){const c=new OffscreenCanvas(N,N),x=c.getContext('2d'),img=x.createImageData(N,N);for(let k=0;k<N*N;k++){const [r,g,b,a]=paint(k);img.data.set([r,g,b,a],k*4);}x.putImageData(img,0,0);return c;}
const hex=(h,a=255)=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16),a];

/**
 * view: layer.floorView(f); groups: tower groups; opts: {mode:'truth'|'robot', robot, layer, selected}
 */
export function drawFloor(canvas,view,groups,{mode='truth',robot=null,layer=null,selected=null,title=null,bleed=false}={}){const {ctx,w,h}=fit(canvas),p=view.plan;
 ctx.fillStyle=SHEET;ctx.fillRect(0,0,w,h);const top=bleed?0:title?22:6,side=bleed?Math.min(w,h):Math.min(w-12,h-top-6),s=side/PLATE,ox=bleed?0:(w-side)/2,oy=top;
 const X=x=>ox+x*s,Y=z=>oy+z*s;
 const bay=k=>layer?.layout.bays[p.tag[k]];
 let bmp;
 if(mode==='robot'&&robot){const m=robot.maps.get(p.f);
  bmp=cells(k=>{const v=m?m[k]:0;if(!v)return (((k%N)+((k/N)|0))%4<2)?hex('#DADFDB'):hex('#E6E9E5');if(v===2)return hex(WALL);return p.zone[k]===Z.LOBBY?hex('#E3F1F1'):hex(FLOOR);});}
 else bmp=cells(k=>{const g=p.grid[k],z=p.zone[k];if(g===C.WALL)return hex(WALL);if(g===C.CLOSED)return z===Z.ROOM?hex(CLOSED):hex('#B9C0BC');if(g===C.CORE)return hex(CORE);if(g===C.DESK)return hex(DESK);
  if(g===C.SHAFT){let col='#9AA3A7';for(const b of layer?.layout.bays??[]){const x=centre(k%N),y=centre((k/N)|0);if(x>=b.x0&&x<=b.x1&&y>=b.z0&&y<=b.z1){col=groupColor(b.gr);break;}}return hex(col);}
  if(z===Z.LOBBY){const b=bay(k);const c=b?hex(groupColor(b.gr)):hex('#127F83');return [Math.round(c[0]*.22+255*.78),Math.round(c[1]*.22+255*.78),Math.round(c[2]*.22+255*.78),255];}
  if(z===Z.ROOM)return hex(ROOM);if(z===Z.CORRIDOR)return hex(CORR);if(z===Z.RECLAIMED)return hex('#EEF6EE');if(z===Z.DOCK)return hex('#DDEFEF');return hex(FLOOR);});
 ctx.imageSmoothingEnabled=false;ctx.drawImage(bmp,ox,oy,side,side);
 // glare strips (truth view only: the robot does not know where the sun is)
 if(mode!=='robot')for(const g of view.glare){ctx.fillStyle=GLARE;const d=g.depth*s;if(g.side==='N')ctx.fillRect(ox,oy,side,d);if(g.side==='S')ctx.fillRect(ox,oy+side-d,side,d);if(g.side==='W')ctx.fillRect(ox,oy,d,side);if(g.side==='E')ctx.fillRect(ox+side-d,oy,d,side);}
 // crowd: people waiting for a lift
 if(mode!=='robot'){ctx.fillStyle=PEOPLE;let i=0;for(const k of view.crowd){if(i++%2)continue;ctx.beginPath();ctx.arc(X(centre(k%N)),Y(centre((k/N)|0)),Math.max(1.6,s*.32),0,7);ctx.fill();}}
 // labels: lobbies and rooms
 ctx.font=`${Math.max(9,Math.min(11,s*1.1))}px Archivo, sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
 if(mode==='robot'&&robot){for(const l of robot.landmarks.values()){if(l.f!==p.f)continue;ctx.fillStyle=l.type==='lobby'?(l.assumed?'#97A3A6':ROBOT):l.type==='dock'?ROBOT:INK;
   const x=X(l.x),y=Y(l.z);ctx.beginPath();if(l.type==='lobby'){ctx.rect(x-4,y-4,8,8);}else ctx.arc(x,y,3.5,0,7);ctx.fill();
   if(l.type==='lobby'&&l.assumed){ctx.strokeStyle=ROBOT;ctx.setLineDash([2,2]);ctx.strokeRect(x-6,y-6,12,12);ctx.setLineDash([]);}}}
 else{ctx.fillStyle=INK;for(const r of p.rooms){if(s<9&&r.kind!=='pantry'&&r.kind!=='print')continue;ctx.fillText(r.kind==='meeting'?'Meet':r.kind==='pantry'?(p.f===layer?.S?'Café':'Pantry'):r.kind==='print'?'Print':r.kind==='quiet'?'Quiet':'Office',X(r.goal.x),Y(r.goal.z));}
  for(const l of p.lobbies){const b=layer?.layout.bays[l.bay];if(!b)continue;ctx.fillStyle=groupColor(b.gr);const lbl=b.gr.kind==='shuttle'?'Shuttle':b.gr.kind==='service'?'Robots':`Z${b.gr.zone+1}`;ctx.fillText(lbl,X((l.rect.x0+l.rect.x1)/2),Y((l.rect.z0+l.rect.z1)/2));}
  if(p.dock){ctx.fillStyle=ROBOT;ctx.fillText('Dock',X(p.dock.x),Y(p.dock.z)-10);}}
 // robots, their paths and goals
 for(const r of view.robots){const isSel=selected&&r.id===selected;if(mode==='robot'&&robot&&r.id!==robot.id)continue;
  if(isSel&&r.path&&r.path.length>1){ctx.strokeStyle=ROBOT;ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(X(r.x),Y(r.z));for(const k of r.path)ctx.lineTo(X(centre(k%N)),Y(centre((k/N)|0)));ctx.stroke();ctx.setLineDash([]);}
  if(isSel&&r.goal){ctx.strokeStyle=r.goal.explore?'#F2A600':ROBOT;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(X(r.goal.x)-5,Y(r.goal.z)-5);ctx.lineTo(X(r.goal.x)+5,Y(r.goal.z)+5);ctx.moveTo(X(r.goal.x)+5,Y(r.goal.z)-5);ctx.lineTo(X(r.goal.x)-5,Y(r.goal.z)+5);ctx.stroke();}
  ctx.fillStyle=ROBOT;ctx.beginPath();ctx.arc(X(r.x),Y(r.z),Math.max(3,s*.45),0,7);ctx.fill();
  if(isSel){ctx.strokeStyle=INK;ctx.lineWidth=2;ctx.beginPath();ctx.arc(X(r.x),Y(r.z),Math.max(6,s*.8),0,7);ctx.stroke();
   if(mode==='robot'){ctx.strokeStyle='rgba(18,127,131,.35)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(X(r.x),Y(r.z),(layer?.inGlare(p.f,r.x,r.z)?5:8)*s,0,7);ctx.stroke();}}}
 ctx.strokeStyle=INK;ctx.lineWidth=1.5;ctx.strokeRect(ox,oy,side,side);
 if(title){ctx.fillStyle=INK;ctx.font='600 12px Archivo, sans-serif';ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillText(title,ox,14);}
 return {ox,oy,s};}
