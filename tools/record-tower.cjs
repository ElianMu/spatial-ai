// Records the two course videos (silent, with on-screen captions) and the screenshots in media/tower/.
//   node server.cjs 8099 &   then   node tools/record-tower.cjs [http://127.0.0.1:8099]
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const BASE=process.argv[2]||'http://127.0.0.1:8099',OUT=path.join(__dirname,'..','media','tower');fs.mkdirSync(OUT,{recursive:true});
const VIEW={width:1440,height:900};
// WebGL for the 3D view in headless Chromium; THREE_DIR=<unpacked three@0.170.0> serves three.js locally when the CDN is unreachable.
const GL={args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']},THREE_DIR=process.env.THREE_DIR;
async function local3(ctx){if(THREE_DIR)await ctx.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**',r=>r.fulfill({path:THREE_DIR+new URL(r.request().url()).pathname.replace('/npm/three@0.170.0',''),contentType:'text/javascript'}));}
async function caption(p,text){await p.evaluate(t=>{let c=document.getElementById('rec-cap');if(!c){c=document.createElement('div');c.id='rec-cap';
 c.style.cssText='position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:880px;background:rgba(31,36,39,.92);color:#fff;font:500 17px/1.4 Archivo,sans-serif;padding:12px 18px;border-radius:8px;z-index:9999;box-shadow:0 6px 24px rgba(0,0,0,.25);text-align:center';document.body.appendChild(c);}
 c.textContent=t;c.style.display=t?'block':'none';},text);}
const wait=(p,ms)=>p.waitForTimeout(ms);
async function video(name,fn){const b=await chromium.launch(GL);const ctx=await b.newContext({viewport:VIEW,recordVideo:{dir:OUT,size:VIEW}});await local3(ctx);const p=await ctx.newPage();
 await fn(p);const v=p.video();await ctx.close();const src=await v.path();fs.renameSync(src,path.join(OUT,name));await b.close();console.log('video',name);}

(async()=>{
 // ---------- instruction manual ----------
 await video('instruction-manual.webm',async p=>{
  await p.goto(`${BASE}/index.html`);await wait(p,1500);
  await caption(p,'Hearth Tower · robot-aware vertical circulation. Open the URL: the Simulate workspace shows the 40-storey office in 3D.');await wait(p,4500);
  await caption(p,'The right panel holds the lift system: zones, cars per zone, sky lobby, shuttles, robot service lifts and how robots share lifts.');await wait(p,4500);
  await caption(p,'Press Start. Cars move in their shafts, amber figures queue at each lift lobby, teal cubes are robots, a teal outline means a robot is aboard.');await p.selectOption('#t-speed','60');await p.click('#t-start');await wait(p,6000);
  await caption(p,'Drag to orbit and scroll to zoom. Each shaft is coloured by zone and spans only the floors it serves.');
  {const r=await (await p.$('#v3d')).boundingBox();const cx=r.x+r.width/2,cy=r.y+r.height/2;await p.mouse.move(cx,cy);await p.mouse.down();for(let i=1;i<=30;i++){await p.mouse.move(cx-i*8,cy+i*1.5);await wait(p,60);}await p.mouse.up();await wait(p,800);
   await p.mouse.move(cx,cy-80);for(let i=0;i<6;i++){await p.mouse.wheel(0,-180);await wait(p,250);}await wait(p,2500);for(let i=0;i<6;i++){await p.mouse.wheel(0,180);await wait(p,200);}}
  await caption(p,'Switch to Section for the flat 2D view of the same simulation: amber bars are queues, cars show their load.');await p.click('#view-seg [data-view=section]');await wait(p,4500);await p.click('#view-seg [data-view="3d"]');await wait(p,1000);
  await caption(p,'The space–time diagram draws every car over time. Thick teal segments: a robot is riding. The shaded band is the morning peak.');await wait(p,6000);
  await caption(p,'The core plan shows how many shafts pass each floor and how much floor area is left to rent. Drag the floor slider.');
  await p.evaluate(()=>document.querySelector('#ws-sim').scrollTo({top:600,behavior:'smooth'}));await wait(p,1200);
  for(const f of [1,5,12,20,30,38]){await p.fill('#core-floor',String(f));await p.dispatchEvent('#core-floor','input');await wait(p,1100);}await wait(p,1500);
  await p.evaluate(()=>document.querySelector('#ws-sim').scrollTo({top:0,behavior:'smooth'}));await wait(p,800);
  await caption(p,'Try another design: choose the “Sky lobby” preset and press Apply and restart.');await p.selectOption('#f-preset','sky');await wait(p,1500);await p.click('#f-apply');await p.click('#t-start');await wait(p,7000);
  await caption(p,'Generate a new environment: the Designer breeds two variants of the current design and runs them side by side.');await p.click('[data-ws=designer]');await wait(p,1500);await p.click('#cyoa-new');await wait(p,9000);
  await caption(p,'Orange text lists what changed. Keep the better one: two new variants are bred from your pick, and your choices are recorded.');await p.click('#opt-A .pick');await wait(p,7000);
  await caption(p,'Or let it evolve automatically: set epochs and variants, press Evolve. Each variant is simulated on two seeds and scored.');await p.click('[data-mode=evo]');await p.fill('#evo-epochs','4');await p.fill('#evo-pop','4');await p.click('#evo-run');await wait(p,14000);
  await caption(p,'Open best in Simulate to watch the winning design, or export the run as JSON.');await wait(p,3500);
  await caption(p,'Gallery: environments worth a look, each re-simulated, with a note on why it is interesting.');await p.click('[data-ws=gallery]');await wait(p,6000);await p.evaluate(()=>document.querySelector('#ws-gallery').scrollTo({top:700,behavior:'smooth'}));await wait(p,4000);
  await caption(p,'Findings: simulation → design insight → design proposal, from three-seed experiments.');await p.click('[data-ws=findings]');await wait(p,4000);
  for(const y of [700,1500,2300])await p.evaluate(y=>document.querySelector('#ws-findings').scrollTo({top:y,behavior:'smooth'}),y),await wait(p,3500);
  await caption(p,'Method explains the model, the score and its limits. The “3D floors” link opens the five-floor model where MOMO learns to find and ride lifts.');await p.click('[data-ws=method]');await wait(p,5000);await caption(p,'');});

 // ---------- demo: an environment created from a series of simulations ----------
 await video('demo-evolution.webm',async p=>{
  await p.goto(`${BASE}/index.html`);await wait(p,1200);
  await caption(p,'Starting design: three zones of six cars, 20 robots sharing every car. Score about 27: people wait over 100 s at the peak.');await p.selectOption('#t-speed','120');await p.click('#t-start');await wait(p,7000);
  await caption(p,'Two manual rounds: compare two variants, keep one.');await p.click('[data-ws=designer]');await p.click('#cyoa-new');await wait(p,8000);
  await p.evaluate(()=>{const a=towerApp.cy.options;const s=o=>(o.perf??o.tower.performance()).score;document.querySelector(s(a[0])>=s(a[1])?'#opt-A .pick':'#opt-B .pick').click();});await wait(p,8000);
  await p.evaluate(()=>{const a=towerApp.cy.options;const s=o=>(o.perf??o.tower.performance()).score;document.querySelector(s(a[0])>=s(a[1])?'#opt-A .pick':'#opt-B .pick').click();});await wait(p,4000);
  await caption(p,'Now automated: 10 epochs × 6 variants, each simulated for 30 minutes on two seeds. The best becomes the next parent.');await p.click('[data-mode=evo]');await p.fill('#evo-epochs','10');await p.fill('#evo-pop','6');await p.click('#evo-run');
  for(let i=0;i<60;i++){await wait(p,1000);if(await p.evaluate(()=>!towerApp.evo.running))break;}
  await caption(p,'The log lists each kept change. Open the best design and watch it run.');await wait(p,4000);await p.click('#evo-open');await p.selectOption('#t-speed','120');await p.click('#t-start');await wait(p,9000);
  await caption(p,'Compare with the study’s proposal: sky lobby plus three robot-only service lifts.');await p.click('[data-ws=gallery]');await wait(p,5000);
  await p.evaluate(()=>document.querySelector('#ws-gallery').scrollTo({top:1100,behavior:'smooth'}));await wait(p,5000);await caption(p,'');});

 // ---------- screenshots ----------
 const b=await chromium.launch(GL);const sctx=await b.newContext({viewport:VIEW,deviceScaleFactor:2});await local3(sctx);const p=await sctx.newPage();
 const shot=async(name,clip)=>{await p.screenshot({path:path.join(OUT,name),...(clip?{clip}:{})});console.log('png',name);};
 for(const [k,url]of [['baseline','zoned'],['proposal','sky']]){await p.goto(`${BASE}/index.html`);await p.selectOption('#f-preset',url);if(k==='proposal'){await p.fill('#f-service','3');await p.selectOption('#f-policy','dedicated');}
  await p.click('#f-apply');await p.selectOption('#t-speed','120');await p.click('#t-start');await wait(p,9000);await shot(`simulate-${k}.png`);
  await p.click('#view-seg [data-view=section]');await wait(p,600);await shot(`simulate-${k}-section.png`);}
 await p.goto(`${BASE}/index.html?ws=designer`);await wait(p,800);await p.click('#cyoa-new');await wait(p,9000);await shot('designer-compare.png');
 await p.click('[data-mode=evo]');await p.fill('#evo-epochs','6');await p.fill('#evo-pop','6');await p.click('#evo-run');for(let i=0;i<60;i++){await wait(p,1000);if(await p.evaluate(()=>!towerApp.evo.running))break;}await shot('designer-evolve.png');
 await p.goto(`${BASE}/index.html?ws=gallery`);await wait(p,5000);await shot('gallery.png');
 await p.goto(`${BASE}/index.html?ws=findings`);await wait(p,2000);
 const cards=await p.$$('.finding');for(let i=0;i<cards.length;i++){await cards[i].screenshot({path:path.join(OUT,`finding-${i+1}.png`)});console.log('png',`finding-${i+1}.png`);}
 // gallery cards: see tools/shoot-gallery.cjs
 await b.close();})();
