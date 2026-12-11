const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
const base=process.env.BASE || 'http://127.0.0.1:3000';
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
async function setup(w,h,mode='Standard'){
 const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:true,isMobile:w<600});
 await page.goto(base+'/play',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Two players/}).click();
 if(mode!=='Standard') await page.getByRole('button',{name:new RegExp('^'+mode)}).click();
 await page.getByRole('button',{name:'Start game'}).click(); await page.locator('[role=grid]').waitFor(); return page;
}
async function metrics(page) {return page.evaluate(()=>({viewport:[innerWidth,innerHeight],scrollY,scrollWidth:document.documentElement.scrollWidth, board:document.querySelector('[role=grid]').getBoundingClientRect().toJSON(), clocks:[...document.querySelectorAll('[aria-label=Clock]')].map(x=>x.getBoundingClientRect().toJSON())}));}
for (const [w,h] of [[320,568],[390,844],[844,390],[768,1024],[1366,768],[1920,1080]]){
 const p=await setup(w,h);const m=await metrics(p);console.log('layout',w,h,JSON.stringify(m)); assert(m.scrollWidth<=w,'horizontal overflow'); assert(Math.abs(m.board.width-m.board.height)<1); assert(m.clocks.length === 2 && m.clocks.every(c=>c.top>=0 && c.bottom<=h),'clocks fit in viewport');await p.close();
}
for (const [w,h] of [[320,568],[390,844],[844,390]]) {
 const p=await setup(w,h,'Two-sided phone/tablet');const m=await metrics(p);
 assert(m.scrollWidth<=w,'two-sided horizontal overflow');
 assert(m.board.width>150 && m.board.top>=0 && m.board.bottom<=h,'two-sided board visible');
 assert(m.clocks.length===2 && m.clocks.every(c=>c.top>=0 && c.bottom<=h),'two-sided clocks visible');
 console.log('two-sided layout',w,h,'PASS');await p.close();
}
for(const mode of ['Standard','Automatic turn-based flip','Two-sided phone/tablet']){
 const p=await setup(390,844,mode); let first=await p.locator('[role=grid] [data-square]').first().getAttribute('data-square');assert.equal(first,'a8');
 const black=p.locator('[data-square="a8"] img');assert.equal(await black.evaluate(e=>getComputedStyle(e).rotate), mode.startsWith('Two-sided')?'180deg':'none');
 await p.locator('[data-square=e2]').click();await p.locator('[data-square=e4]').click();
 await p.waitForFunction(()=>document.querySelector('[role=grid]')?.getAttribute('aria-label')?.includes('Black to move'));
 first=await p.locator('[role=grid] [data-square]').first().getAttribute('data-square'); assert.equal(first,mode.startsWith('Automatic')?'h1':'a8');
 await p.locator('[data-square=e7]').click();await p.locator('[data-square=e5]').click();
 await p.waitForFunction(()=>document.querySelector('[role=grid]')?.getAttribute('aria-label')?.includes('White to move'));
 let undo=p.getByRole('button',{name:mode.startsWith('Two-sided')?'Undo last move':'Undo',exact:true}).first();await undo.click();
 assert(await p.locator('[data-square=e7] img').count());
 let redo=p.getByRole('button',{name:mode.startsWith('Two-sided')?'Redo move':'Redo',exact:true}).first();await redo.click();
 assert(await p.locator('[data-square=e5] img').count());
 console.log('mode',mode,'move, orientation, undo/redo PASS',JSON.stringify(await metrics(p))); await p.close();
}
const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await p.goto(base+'/review',{waitUntil:'domcontentloaded'});await p.waitForTimeout(600);await p.locator('textarea').fill('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 *');await p.getByRole('button',{name:'Import & review'}).click();await p.locator('[role=grid]').waitFor();await p.evaluate(()=>window.scrollTo(0,0));
const initial=await p.evaluate(()=>scrollY);await p.getByRole('button',{name:'Next move'}).click();await p.getByRole('button',{name:'Next move'}).click();await p.getByRole('button',{name:'Previous move'}).click();await p.waitForTimeout(200);const after=await p.evaluate(()=>scrollY);assert.equal(after,initial);console.log('review next/previous page scroll',initial,after,'PASS');
const notation=p.getByRole('list',{name:'Move list'}).getByRole('button',{name:'Nc6',exact:true}); await notation.scrollIntoViewIfNeeded();const beforeSelect=await p.evaluate(()=>scrollY);await notation.click();await p.waitForTimeout(100);assert.equal(await p.evaluate(()=>scrollY),beforeSelect);console.log('review notation selection preserves page scroll PASS');await p.close();await browser.close();
