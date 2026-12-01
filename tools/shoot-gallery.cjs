// Screenshots each gallery card once its simulation has finished:  node tools/shoot-gallery.cjs [base-url]
const {chromium}=require('playwright');const path=require('path');
const BASE=process.argv[2]||'http://127.0.0.1:8099',OUT=path.join(__dirname,'..','media','tower');
const THREE_DIR=process.env.THREE_DIR;// serve three.js locally when the CDN is unreachable
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const ctx=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});
 if(THREE_DIR)await ctx.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**',r=>r.fulfill({path:THREE_DIR+new URL(r.request().url()).pathname.replace('/npm/three@0.170.0',''),contentType:'text/javascript'}));const p=await ctx.newPage();
 await p.goto(`${BASE}/index.html?ws=gallery`);await p.waitForFunction(()=>{const f=[...document.querySelectorAll('.gcard .facts')];return f.length&&f.every(x=>!x.textContent.includes('Simulating'));},null,{timeout:180000});
 await p.waitForTimeout(500);await p.screenshot({path:path.join(OUT,'gallery.png')});
 const cards=await p.$$('.gcard');for(let i=0;i<cards.length;i++)await cards[i].screenshot({path:path.join(OUT,`gallery-${i+1}.png`)});
 console.log(cards.length,'cards');await b.close();})();
