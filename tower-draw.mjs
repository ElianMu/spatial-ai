// Drawings for the vertical-circulation study: building section with live cars and queues,
// a space–time diagram of every car (the classic lift-engineering chart), and the core plan.
import {deriveGroups,skyFloor,spaceReport,SPEC,SCENARIOS} from './tower-sim.mjs?v=20261202';

export const GROUP_COLORS=['#4F7CAC','#C07A2C','#6B8F4E','#8A5FA8','#B5525C'];
export const SHUTTLE='#3D4A52',SERVICE='#127F83',ROBOT='#127F83',PEOPLE='#D98B1C';
export function groupColor(gr){return gr.kind==='shuttle'?SHUTTLE:gr.kind==='service'?SERVICE:GROUP_COLORS[gr.zone%GROUP_COLORS.length];}
const INK='#1F2427',MUTED='#7C868B',RULE='#D2D7D2',SHEET='#F9FAF8';

function fit(canvas){const dpr=Math.min(2,window.devicePixelRatio||1),r=canvas.getBoundingClientRect(),w=Math.max(200,Math.round(r.width)),h=Math.max(160,Math.round(r.height));
 if(canvas.width!==w*dpr||canvas.height!==h*dpr){canvas.width=w*dpr;canvas.height=h*dpr;}const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return {ctx,w,h};}

// ---------------------------------------------------------------- section ---
// Shafts are columns grouped by bank. A shaft is drawn over every floor it passes through;
// a dot marks each floor where the car stops; the car is a block filled by its load.
export function drawSection(canvas,genome,snap,{compact=false,title=null}={}){const {ctx,w,h}=fit(canvas),groups=deriveGroups(genome),N=genome.floors,S=skyFloor(genome);
 ctx.fillStyle=SHEET;ctx.fillRect(0,0,w,h);
 const left=compact?30:64,right=compact?8:56,top=title?24:12,bottom=compact?10:26,fh=(h-top-bottom)/N,Y=f=>h-bottom-(f+1)*fh;
 const totalCars=groups.reduce((a,g)=>a+g.cars,0),gap=compact?6:12,cw=Math.min(compact?12:22,(w-left-right-gap*(groups.length+1))/totalCars);
 // floor slabs
 ctx.strokeStyle=RULE;ctx.lineWidth=1;for(let f=0;f<=N;f++){const y=h-bottom-f*fh;ctx.beginPath();ctx.moveTo(left-4,y);ctx.lineTo(w-right+4,y);ctx.stroke();}
 if(S!==null){ctx.fillStyle='rgba(18,127,131,.10)';ctx.fillRect(left-4,Y(S),w-left-right+8,fh);}
 ctx.fillStyle='rgba(31,36,39,.06)';ctx.fillRect(left-4,Y(0),w-left-right+8,fh);
 ctx.fillStyle=MUTED;ctx.font=`${compact?9:10.5}px Archivo, sans-serif`;ctx.textAlign='right';
 for(let f=0;f<N;f++)if(f%5===0||f===N-1||f===S)ctx.fillText(f===0?'G':f===S?`S${f}`:String(f),left-(compact?6:42),Y(f)+fh*.75);
 // banks
 let x=left+gap,ci=0;const carX=[];
 for(const gr of groups){const col=groupColor(gr);
  for(let k=0;k<gr.cars;k++){const cx=x+k*cw;ctx.fillStyle='rgba(31,36,39,.05)';ctx.fillRect(cx+1,Y(gr.hi),cw-2,(gr.hi-gr.lo+1)*fh);
   ctx.fillStyle=col;for(const s of gr.stops){ctx.globalAlpha=.55;ctx.fillRect(cx+cw/2-1,Y(s)+fh/2-1,2,2);}ctx.globalAlpha=1;carX.push(cx);}
  if(!compact){ctx.save();ctx.fillStyle=col;ctx.font='600 10px Archivo, sans-serif';ctx.textAlign='center';ctx.translate(x+gr.cars*cw/2,Y(gr.hi)-4);ctx.fillText(gr.kind==='shuttle'?'shuttle':gr.kind==='service'?'robots':`zone ${gr.zone+1}`,0,0);ctx.restore();}
  x+=gr.cars*cw+gap;}
 // cars
 if(snap)snap.cars.forEach((c,i)=>{const gr=groups.find(g=>g.id===c.g),cx=carX[i],y=Y(c.pos),col=groupColor(gr),ch=Math.max(fh,compact?4:6);
  ctx.fillStyle='#fff';ctx.fillRect(cx+1,y+fh-ch,cw-2,ch);ctx.fillStyle=col;const fill=Math.min(1,c.load/c.cap);ctx.fillRect(cx+1,y+fh-ch*fill,cw-2,ch*fill);
  ctx.strokeStyle=c.robot?ROBOT:col;ctx.lineWidth=c.robot?2.2:1;ctx.strokeRect(cx+1,y+fh-ch,cw-2,ch);});
 // queues: people (amber, left) and robots (teal, right)
 if(snap){const max=Math.max(10,...snap.wait);ctx.textAlign='left';
  for(let f=0;f<N;f++){if(snap.wait[f]){const L=Math.min(compact?22:38,snap.wait[f]/max*(compact?22:38));ctx.fillStyle=PEOPLE;ctx.fillRect(left-6-L,Y(f)+fh*.2,L,fh*.6);}
   const r=snap.rwait[f]+(snap.rfloor?.[f]??0);if(r&&!compact){for(let k=0;k<Math.min(r,8);k++){ctx.fillStyle=k<snap.rwait[f]?ROBOT:'rgba(18,127,131,.35)';ctx.beginPath();ctx.arc(w-right+10+k*5.5,Y(f)+fh/2,2.2,0,7);ctx.fill();}}}}
 if(title){ctx.fillStyle=INK;ctx.font='600 12px Archivo, sans-serif';ctx.textAlign='left';ctx.fillText(title,8,15);}
 ctx.textAlign='left';}

// ---------------------------------------------------------------- space–time ---
// Each car's floor over time. Thick teal = a robot is aboard. The band marks the peak.
export function drawSpaceTime(canvas,genome,trace,{window=null,title=null,compact=false}={}){const {ctx,w,h}=fit(canvas),groups=deriveGroups(genome),N=genome.floors,cars=groups.flatMap(g=>Array.from({length:g.cars},()=>g)),n=cars.length;
 ctx.fillStyle=SHEET;ctx.fillRect(0,0,w,h);if(!trace?.length)return;
 const t1=trace.at(-1)[0],t0=window?Math.max(0,t1-window):0,tEnd=window?Math.max(t1,window):Math.max(t1,SPEC.duration);
 const left=compact?22:36,right=10,top=title?24:10,bottom=compact?14:24,X=t=>left+(t-t0)/(tEnd-t0)*(w-left-right),Y=f=>h-bottom-f/(N-1)*(h-top-bottom);
 ctx.fillStyle='rgba(217,139,28,.08)';ctx.fillRect(X(Math.max(t0,SPEC.peak[0])),top,Math.max(0,X(Math.min(tEnd,SPEC.peak[1]))-X(Math.max(t0,SPEC.peak[0]))),h-top-bottom);
 ctx.strokeStyle=RULE;ctx.lineWidth=1;ctx.fillStyle=MUTED;ctx.font='9.5px Archivo, sans-serif';
 for(let f=0;f<N;f+=10){ctx.beginPath();ctx.moveTo(left,Y(f));ctx.lineTo(w-right,Y(f));ctx.stroke();ctx.fillText(f?String(f):'G',4,Y(f)+3);}
 const step=(tEnd-t0)>900?300:60;for(let t=Math.ceil(t0/step)*step;t<=tEnd;t+=step){ctx.fillText(`${Math.round(t/60)}′`,X(t)-6,h-4);}
 const S=skyFloor(genome);if(S!==null){ctx.strokeStyle='rgba(18,127,131,.4)';ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(left,Y(S));ctx.lineTo(w-right,Y(S));ctx.stroke();ctx.setLineDash([]);}
 const rows=trace.filter(r=>r[0]>=t0);
 for(let i=0;i<n;i++){const col=groupColor(cars[i]);ctx.lineWidth=compact?.7:1;ctx.strokeStyle=col;ctx.globalAlpha=.75;ctx.beginPath();rows.forEach((r,j)=>ctx[j?'lineTo':'moveTo'](X(r[0]),Y(r[1+i])));ctx.stroke();
  ctx.globalAlpha=.85;ctx.strokeStyle=ROBOT;ctx.lineWidth=compact?1.3:2.2;ctx.beginPath();let on=false;for(let j=1;j<rows.length;j++){const a=rows[j-1],b=rows[j];if(b[1+n+i]){if(!on){ctx.moveTo(X(a[0]),Y(a[1+i]));on=true;}ctx.lineTo(X(b[0]),Y(b[1+i]));}else on=false;}ctx.stroke();ctx.globalAlpha=1;}
 if(title){ctx.fillStyle=INK;ctx.font='600 12px Archivo, sans-serif';ctx.fillText(title,8,15);}}

// ---------------------------------------------------------------- core plan ---
// One typical floor: the 40 × 40 m plate, the fixed core, shafts and lift lobbies.
export function drawCore(canvas,genome,floor){const {ctx,w,h}=fit(canvas),groups=deriveGroups(genome),rep=spaceReport(genome,groups),p=rep.perFloor[floor],S=skyFloor(genome);
 ctx.fillStyle=SHEET;ctx.fillRect(0,0,w,h);const side=Math.min(w-20,h-46),s=side/40,ox=(w-side)/2,oy=26;
 ctx.fillStyle='#fff';ctx.fillRect(ox,oy,side,side);ctx.strokeStyle=INK;ctx.lineWidth=2;ctx.strokeRect(ox,oy,side,side);
 const coreSide=Math.sqrt(p.core),cx=ox+side/2-coreSide*s/2,cy=oy+side/2-coreSide*s/2;ctx.fillStyle='#E7EAE6';ctx.fillRect(cx,cy,coreSide*s,coreSide*s);ctx.strokeStyle=INK;ctx.lineWidth=1;ctx.strokeRect(cx,cy,coreSide*s,coreSide*s);
 // shafts as squares inside the core, coloured by bank (grey where the shaft passes without stopping)
 const shafts=[];for(const gr of groups)if(floor>=gr.lo&&floor<=gr.hi)for(let k=0;k<gr.cars;k++)shafts.push({gr,stop:gr.set.has(floor)});
 const sq=Math.sqrt(SPEC.shaftArea)*s,per=Math.max(1,Math.floor(coreSide*s/(sq+2)));shafts.forEach((sh,i)=>{const r=Math.floor(i/per),c=i%per;ctx.fillStyle=sh.stop?groupColor(sh.gr):'#B9C0BC';ctx.fillRect(cx+1+c*(sq+2),cy+1+r*(sq+2),sq,sq);});
 ctx.fillStyle=INK;ctx.font='600 12px Archivo, sans-serif';ctx.fillText(`Floor ${floor===0?'G':floor}${floor===S?' (sky lobby)':''}`,ox,16);
 ctx.font='11px Archivo, sans-serif';ctx.fillStyle=MUTED;ctx.fillText(`${p.shafts} shafts · core ${p.core.toFixed(0)} m² · usable ${p.usable.toFixed(0)} m² of ${SPEC.plate}`,ox,h-8);}

export function scenarioNote(g){return SCENARIOS[g.scenario]?.why??'';}
