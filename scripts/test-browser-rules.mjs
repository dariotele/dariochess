const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'); import assert from 'node:assert/strict';
const base=process.env.BASE || 'http://127.0.0.1:3000'; const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const plans=[
 ['castling',[['e2','e4'],['e7','e5'],['g1','f3'],['b8','c6'],['f1','c4'],['g8','f6'],['e1','g1']]],
 ['en-passant',[['e2','e4'],['a7','a6'],['e4','e5'],['d7','d5'],['e5','d6']]],
 ['promotion',[['a2','a4'],['h7','h5'],['a4','a5'],['h5','h4'],['a5','a6'],['h4','h3'],['a6','b7'],['h3','g2'],['b7','a8']]],
 ['checkmate',[['f2','f3'],['e7','e5'],['g2','g4'],['d8','h4']]],
];
for(const mode of ['Standard','Automatic turn-based flip','Two-sided phone/tablet']) for(const [label,moves] of plans){
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.addInitScript(()=>localStorage.setItem('gambit.settings.v2',JSON.stringify({animations:false,reducedMotion:true}))); await page.goto(base+'/play',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Two players/}).click();if(mode!=='Standard')await page.getByRole('button',{name:new RegExp('^'+mode)}).click(); await page.getByRole('button',{name:'Start game'}).click(); await page.locator('[role=grid]').waitFor();
 for (const [f,t] of moves) { await page.locator(`[data-square=${f}]`).click(); await page.locator(`[data-square=${t}]`).click(); }
 if(label==='promotion'){await page.getByRole('button',{name:'Promote to q'}).click();assert((await page.locator('[data-square=a8] img').getAttribute('src')).includes('/wQ.svg'));}
 if(label==='castling'){assert((await page.locator('[data-square=g1] img').getAttribute('src')).includes('/wK.svg')); assert((await page.locator('[data-square=f1] img').getAttribute('src')).includes('/wR.svg'));}
 if(label==='en-passant'){assert((await page.locator('[data-square=d6] img').getAttribute('src')).includes('/wP.svg'));assert.equal(await page.locator('[data-square=d5] img').count(),0);}
 if(label==='checkmate') {await page.getByText('Game over',{exact:true}).waitFor(); assert(await page.getByText('0-1',{exact:true}).count());}
 console.log('PASS', mode,label);await page.close();
}
await browser.close();
