const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'); import assert from 'node:assert/strict';
const base=process.env.BASE || 'http://127.0.0.1:3000'; const browser=await chromium.launch({args:['--no-sandbox']});
const a=await browser.newContext({viewport:{width:1280,height:800}}), b=await browser.newContext({viewport:{width:390,height:844}});
const tag=Date.now().toString(36);
for(const [ctx,letter] of [[a,'a'],[b,'b']]) {const r=await ctx.request.post(base+'/api/auth/register',{data:{username:`${letter}_${tag}`,email:`${letter}_${tag}@example.test`,password:'testing123'}});assert.equal(r.status(),201);}
let r=await a.request.post(base+'/api/games',{data:{base:60,inc:2,color:'w'}});const {id}=await r.json();assert.equal(r.status(),201);assert.equal((await b.request.post(base+`/api/games/${id}/join`)).status(),200);
const pa=await a.newPage(),pb=await b.newPage(); await Promise.all([pa.goto(base+`/game/${id}`,{waitUntil:'domcontentloaded'}),pb.goto(base+`/game/${id}`,{waitUntil:'domcontentloaded'})]);await Promise.all([pa.locator('[role=grid]').waitFor(),pb.locator('[role=grid]').waitFor()]);
const move=async(p,f,t)=>{await p.locator(`[data-square=${f}]`).click();await p.locator(`[data-square=${t}]`).click()};
let start=Date.now();await move(pa,'e2','e4');await pb.locator('[data-square=e4] img').waitFor({timeout:4000});console.log('opponent received e4 in',Date.now()-start,'ms');
await move(pb,'e7','e5');await pa.locator('[data-square=e5] img').waitFor({timeout:4000});console.log('alternating move delivered');
await b.setOffline(true);await pb.waitForTimeout(700);await move(pa,'g1','f3');await pa.locator('[data-square=f3] img').waitFor();await pb.waitForTimeout(600);await b.setOffline(false);await pb.locator('[data-square=f3] img').waitFor({timeout:6000});console.log('offline/reconnect restores committed move');
await pb.route(`**/api/games/${id}`, async route=>{await new Promise(r=>setTimeout(r,500)); await route.continue()});
await move(pb,'b8','c6');await pa.locator('[data-square=c6] img').waitFor({timeout:5000});await pb.waitForTimeout(1200);
const va=await (await a.request.get(base+`/api/games/${id}`)).json();const vb=await (await b.request.get(base+`/api/games/${id}`)).json();assert.deepEqual(va.moves,vb.moves);assert.equal(va.moves.length,4);assert.equal(va.lastMoveAt,vb.lastMoveAt);assert.equal(va.whiteTimeMs,vb.whiteTimeMs);assert.equal(va.blackTimeMs,vb.blackTimeMs);console.log('delayed polling, four plies and shared authoritative clocks PASS');
await browser.close();
