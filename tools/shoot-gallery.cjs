// Screenshots each gallery card once its simulation has finished:  node tools/shoot-gallery.cjs [base-url]
const {chromium}=require('playwright');const path=require('path');
const BASE=process.argv[2]||'http://127.0.0.1:8099',OUT=path.join(__dirname,'..','media','tower');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2});
 await p.goto(`${BASE}/index.html?ws=gallery`);await p.waitForFunction(()=>{const f=[...document.querySelectorAll('.gcard .facts')];return f.length&&f.every(x=>!x.textContent.includes('Simulating'));},null,{timeout:60000});
 await p.waitForTimeout(500);await p.screenshot({path:path.join(OUT,'gallery.png')});
 const cards=await p.$$('.gcard');for(let i=0;i<cards.length;i++)await cards[i].screenshot({path:path.join(OUT,`gallery-${i+1}.png`)});
 console.log(cards.length,'cards');await b.close();})();
