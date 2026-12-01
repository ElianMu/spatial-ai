// Records the two course videos (on-screen captions, no sound) and the screenshots in media/tower/. Add the voice afterwards with tools/narrate-videos.py.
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
  const into=sel=>p.evaluate(s=>document.querySelector(s).scrollIntoView({behavior:'smooth',block:'start'}),sel);
  await p.goto(`${BASE}/index.html`);await wait(p,1500);
  await caption(p,'Hearth Tower: 20 service robots and 3,900 people share the lifts of a 40-storey office on the Avery Hall site. Open the URL: one simulation, in 3D.');await wait(p,5000);
  await caption(p,'The right panel holds the design: lift zones, cars, sky lobby, shuttles, robot service lifts, how robots share lifts, lobby depth, floor fit-out, and the maps robots are given.');await wait(p,5500);
  await caption(p,'Press Start. Cars move in their shafts, amber figures queue in each lift lobby, teal cubes are robots on their floors.');await p.selectOption('#t-speed','30');await p.click('#t-start');await wait(p,6000);
  await caption(p,'Drag to orbit and scroll to zoom. Shafts are coloured by lift bank and span only the floors they pass. Hover a floor and click it to open its plan.');
  {const r=await (await p.$('#v3d')).boundingBox();const cx=r.x+r.width/2,cy=r.y+r.height/2;await p.mouse.move(cx,cy);await p.mouse.down();for(let i=1;i<=30;i++){await p.mouse.move(cx-i*8,cy+i*1.5);await wait(p,60);}await p.mouse.up();await wait(p,800);
   await p.mouse.move(cx,cy-80);for(let i=0;i<6;i++){await p.mouse.wheel(0,-180);await wait(p,250);}await wait(p,1500);for(let i=0;i<6;i++){await p.mouse.wheel(0,180);await wait(p,200);}
   for(let i=0;i<8;i++){await p.mouse.move(cx,cy-120+i*30);await wait(p,250);}await p.mouse.click(cx,cy+40);await wait(p,1500);}
  await caption(p,'Every floor has a plan generated from the lifts: a bay per lift bank, lift lobbies only where a bank stops, a ring corridor, desks and rooms. Closed doors are red.');await into('.floor-sheet');await wait(p,6000);
  await caption(p,'Step through floors with the arrows. Glare from the low morning sun lies inside the east façade; people wait in the lobbies; the selected robot shows its path.');for(let i=0;i<4;i++){await p.click('#fl-up');await wait(p,900);}await wait(p,2500);
  await caption(p,'Robot’s map: what the selected robot knows. Grey is unknown. Its lidar fills the map as it walks; dashed squares are lift lobbies it assumes from a floor with the same core.');await p.click('#rb-follow');await p.click('#fl-mode [data-mode=robot]');await wait(p,7000);
  await caption(p,'The robot card: its task, its location in six frames, its distance to the goal in five metrics, and what it remembers. Pick any robot in the list.');await into('.robot-sheet');await wait(p,7000);
  await p.selectOption('#rb-select',{index:5});await wait(p,4000);await p.click('#fl-mode [data-mode=truth]');
  await caption(p,'The section and the space–time diagram show the same run as lift traffic: queues per floor, and every car over time (thick teal: a robot is aboard).');await into('.section-sheet');await p.click('#view-seg [data-view=section]');await wait(p,4500);await p.click('#view-seg [data-view="3d"]');await wait(p,800);
  await caption(p,'Real place and time: pick a date, or Today + live weather. The true sun moves the glare; rain or cold keeps people in at lunch.');await p.evaluate(()=>document.querySelector('#s-date').scrollIntoView({block:'center'}));await wait(p,1500);
  await p.fill('#s-date','2026-12-21');await p.dispatchEvent('#s-date','change');await wait(p,3500);await p.fill('#s-date','2026-03-20');await p.dispatchEvent('#s-date','change');await wait(p,2000);
  await caption(p,'Try another design: choose the “Sky lobby” preset and press Apply and restart. The core and all 40 plans regenerate.');await p.selectOption('#f-preset','sky');await wait(p,1500);await p.click('#f-apply');await p.click('#t-start');await wait(p,7000);
  await caption(p,'Generate a new environment: the Designer breeds two variants of the current design and runs them side by side.');await p.click('[data-ws=designer]');await wait(p,1500);await p.click('#cyoa-new');await wait(p,12000);
  await caption(p,'Orange text lists what changed. Keep the better one: two new variants are bred from your pick, and your choices are recorded.');await p.click('#opt-A .pick');await wait(p,8000);
  await caption(p,'Or let it evolve automatically: set epochs and variants, press Evolve. Each variant is simulated on two seeds and scored.');await p.click('[data-mode=evo]');await p.fill('#evo-epochs','3');await p.fill('#evo-pop','4');await p.click('#evo-run');
  for(let i=0;i<60;i++){await wait(p,1000);if(await p.evaluate(()=>!towerApp.evo.running))break;}await wait(p,1500);
  await caption(p,'Open best in Simulate to watch the winning design, export the run as JSON, or add it to the gallery.');await wait(p,3500);
  await caption(p,'Gallery: environments worth a look, each re-simulated with a typical floor plan and a note on why it is interesting.');await p.click('[data-ws=gallery]');await wait(p,8000);await p.evaluate(()=>document.querySelector('#ws-gallery').scrollTo({top:900,behavior:'smooth'}));await wait(p,4000);
  await caption(p,'Findings: simulation → design insight → design proposal, from three-seed experiments on the whole building.');await p.click('[data-ws=findings]');await wait(p,4000);
  for(const y of [800,1700,2600,3500])await p.evaluate(y=>document.querySelector('#ws-findings').scrollTo({top:y,behavior:'smooth'}),y),await wait(p,3500);
  await caption(p,'Method explains the model, the genes, the agents, the score and its limits.');await p.click('[data-ws=method]');await wait(p,5000);await caption(p,'');});

 if(process.env.ONLY_MANUAL)return;
 // ---------- demo: an environment created from a series of simulations ----------
 await video('demo-evolution.webm',async p=>{
  await p.goto(`${BASE}/index.html`);await wait(p,1200);
  await caption(p,'Starting design: three zones of six cars, 20 robots sharing every car. Each robot knows only the floor it works on; people wait about 90 s at the peak.');await p.selectOption('#t-speed','120');await p.click('#t-start');await wait(p,7000);
  await caption(p,'Two manual rounds: compare two variants, keep one.');await p.click('[data-ws=designer]');await p.click('#cyoa-new');await wait(p,8000);
  await wait(p,4000);await p.evaluate(()=>{const a=towerApp.cy.options;const s=o=>(o.perf??o.tower.performance()).score;document.querySelector(s(a[0])>=s(a[1])?'#opt-A .pick':'#opt-B .pick').click();});await wait(p,8000);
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
  await p.click('#view-seg [data-view=section]');await wait(p,600);await shot(`simulate-${k}-section.png`);await p.click('#view-seg [data-view="3d"]');
  if(k==='baseline'){await p.click('#t-start');await p.click('#rb-follow');await wait(p,800);const fl=await p.$('.floor-sheet');await fl.screenshot({path:path.join(OUT,'floor-plan.png')});
   await p.click('#fl-mode [data-mode=robot]');await wait(p,800);await fl.screenshot({path:path.join(OUT,'floor-robot-map.png')});await (await p.$('.robot-sheet')).screenshot({path:path.join(OUT,'robot-card.png')});
   await p.evaluate(()=>document.querySelector('#s-date').scrollIntoView({block:'center'}));await (await p.$('#s-info')).screenshot({path:path.join(OUT,'site-time.png')});console.log('png floor-plan, floor-robot-map, robot-card, site-time');}}
 await p.goto(`${BASE}/index.html?ws=designer`);await wait(p,800);await p.click('#cyoa-new');await wait(p,9000);await shot('designer-compare.png');
 await p.click('[data-mode=evo]');await p.fill('#evo-epochs','6');await p.fill('#evo-pop','6');await p.click('#evo-run');for(let i=0;i<60;i++){await wait(p,1000);if(await p.evaluate(()=>!towerApp.evo.running))break;}await shot('designer-evolve.png');
 await p.goto(`${BASE}/index.html?ws=gallery`);await wait(p,5000);await shot('gallery.png');
 await p.goto(`${BASE}/index.html?ws=findings`);await wait(p,2000);
 const cards=await p.$$('.finding');for(let i=0;i<cards.length;i++){await cards[i].screenshot({path:path.join(OUT,`finding-${i+1}.png`)});console.log('png',`finding-${i+1}.png`);}
 // gallery cards: see tools/shoot-gallery.cjs
 await b.close();})();
