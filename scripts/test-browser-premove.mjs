const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
import assert from "node:assert/strict";
const base = process.env.BASE || "http://127.0.0.1:3000";
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const white = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const black = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const tag = Date.now().toString(36);
for (const [ctx, c] of [[white, "w"], [black, "b"]]) {
  const res = await ctx.request.post(base + "/api/auth/register", { data: { username: c + "_" + tag, email: c + "_" + tag + "@example.test", password: "testing123" } });
  assert.equal(res.status(), 201);
}
const room = await white.request.post(base + "/api/games", { data: { base: 60, inc: 1, color: "w" } });
const { id } = await room.json();
assert.equal((await black.request.post(base + `/api/games/${id}/join`)).status(), 200);
const w = await white.newPage(), b = await black.newPage();
await Promise.all([w.goto(base + `/game/${id}`, { waitUntil: "domcontentloaded" }), b.goto(base + `/game/${id}`, { waitUntil: "domcontentloaded" })]);
await Promise.all([w.locator("[role=grid]").waitFor(), b.locator("[role=grid]").waitFor()]);
const move = async (page, from, to) => { await page.locator(`[data-square=${from}]`).click(); await page.locator(`[data-square=${to}]`).click(); };
let submitted = 0;
b.on("request", (request) => { if (request.url().endsWith(`/api/games/${id}/move`) && request.method() === "POST") submitted++; });
await move(b, "e7", "e5");
await b.getByText("Premove e7–e5 queued").waitFor();
assert.equal(await b.locator("[data-premove-square]").count(), 2);
assert.equal(submitted, 0, "premove must not be sent before opponent moves");
await move(b, "e7", "e6");
await b.getByText("Premove e7–e6 queued").waitFor();
await b.getByRole("button", { name: "Cancel premove" }).click();
assert.equal(await b.getByText("Premove e7–e6 queued").count(), 0);
await move(b, "e7", "e6");
await b.getByText("Premove e7–e6 queued").waitFor();
await b.keyboard.press("Escape");
assert.equal(await b.getByText("Premove e7–e6 queued").count(), 0);
await move(b, "e7", "e5");
await b.getByText("Premove e7–e5 queued").waitFor();
await w.getByRole("grid").waitFor();
await move(w, "e2", "e4");
await w.locator("[data-square=e5] img").waitFor({ timeout: 15000 });
await b.waitForTimeout(900);
let state = await (await white.request.get(base + `/api/games/${id}`)).json();
assert.deepEqual(state.moves, ["e4", "e5"]);
assert.equal(submitted, 1, "queued move sent exactly once");
console.log("PASS black premove, replacement, Escape cancellation, single submission");

// The e4 square remains occupied after Nf3; e5-e4 must be discarded.
await move(b, "e5", "e4");
await b.getByText("Premove e5–e4 queued").waitFor();
await move(w, "g1", "f3");
await b.getByText("Premove cancelled because it is no longer legal.").waitFor({ timeout: 15000 });
state = await (await white.request.get(base + `/api/games/${id}`)).json();
assert.deepEqual(state.moves, ["e4", "e5", "Nf3"]);
assert.equal(submitted, 1);
console.log("PASS illegal premove discarded without submission");

// White queues a bishop move while Black is thinking.
await w.locator("[data-square=f3] img").waitFor();
await move(w, "f1", "c4");
await w.getByText("Premove f1–c4 queued").waitFor();
await move(b, "b8", "c6");
await b.locator("[data-square=c4] img").waitFor({ timeout: 15000 });
state = await (await white.request.get(base + `/api/games/${id}`)).json();
assert.deepEqual(state.moves, ["e4", "e5", "Nf3", "Nc6", "Bc4"]);
console.log("PASS white premove automatically submitted after authoritative opponent move");

// A queued move survives a short disconnection within the same mounted game.
const second = await white.request.post(base + "/api/games", { data: { base: 60, inc: 0, color: "w" } });
const secondId = (await second.json()).id;
await black.request.post(base + `/api/games/${secondId}/join`);
await Promise.all([w.goto(base + `/game/${secondId}`, { waitUntil: "domcontentloaded" }), b.goto(base + `/game/${secondId}`, { waitUntil: "domcontentloaded" })]);
await Promise.all([w.locator("[role=grid]").waitFor(), b.locator("[role=grid]").waitFor()]);
await black.setOffline(true);
await move(b, "e7", "e5");
await b.getByText("Premove e7–e5 queued").waitFor();
await move(w, "e2", "e4");
await black.setOffline(false);
await w.locator("[data-square=e5] img").waitFor({ timeout: 15000 });
state = await (await white.request.get(base + `/api/games/${secondId}`)).json();
assert.deepEqual(state.moves, ["e4", "e5"]);
console.log("PASS queued premove reconciles after temporary disconnection");

// Black's promotion choice is retained while waiting for the opponent.
const third = await white.request.post(base + "/api/games", { data: { base: 300, inc: 0, color: "w" } });
const promotionId = (await third.json()).id;
await black.request.post(base + `/api/games/${promotionId}/join`);
const line = [["h2", "h4"], ["a7", "a5"], ["h4", "h5"], ["a5", "a4"], ["h5", "h6"], ["a4", "a3"], ["h6", "g7"], ["a3", "b2"]];
for (let ply = 0; ply < line.length; ply++) {
  const [from, to] = line[ply];
  const res = await (ply % 2 ? black : white).request.post(base + `/api/games/${promotionId}/move`, { data: { from, to, ply } });
  assert.equal(res.status(), 200);
}
await b.goto(base + `/game/${promotionId}`, { waitUntil: "domcontentloaded" });
await b.locator("[role=grid]").waitFor();
await move(b, "b2", "a1");
await b.getByRole("button", { name: "Promote to n" }).click();
await b.getByText("Premove b2–a1=N queued").waitFor();
assert.equal((await white.request.post(base + `/api/games/${promotionId}/move`, { data: { from: "g1", to: "f3", ply: 8 } })).status(), 200);
await b.waitForFunction(() => document.querySelector('[data-square="a1"] img')?.getAttribute("src")?.endsWith("bN.svg"), { timeout: 15000 });
state = await (await white.request.get(base + `/api/games/${promotionId}`)).json();
assert.equal(state.moves.length, 10);
assert.match(state.moves[9], /a1=N/);
console.log("PASS premove preserves underpromotion choice");

const fourth = await white.request.post(base + "/api/games", { data: { base: 60, inc: 0, color: "w" } });
const finishedId = (await fourth.json()).id;
await black.request.post(base + `/api/games/${finishedId}/join`);
await b.goto(base + `/game/${finishedId}`, { waitUntil: "domcontentloaded" });
await b.locator("[role=grid]").waitFor();
await move(b, "e7", "e5");
await b.getByText("Premove e7–e5 queued").waitFor();
assert.equal((await white.request.post(base + `/api/games/${finishedId}/action`, { data: { type: "resign" } })).status(), 200);
await b.getByText("Premove e7–e5 queued").waitFor({ state: "detached", timeout: 15000 });
state = await (await black.request.get(base + `/api/games/${finishedId}`)).json();
assert.equal(state.status, "finished");
assert.equal(state.moves.length, 0);
console.log("PASS game end clears queue without executing it");
await browser.close();
