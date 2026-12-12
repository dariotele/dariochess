// Uses an isolated test server with a fake, nonfunctional Gemini key and isolated PostgreSQL.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
const base = process.env.BASE || 'http://127.0.0.1:3002';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const a = await browser.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true });
const b = await browser.newContext();
const anon = await browser.newContext();
const unique = Date.now().toString(36);
async function post(ctx, path, data, headers = {}) { return ctx.request.post(base + path, { data, headers: { Origin: base, ...headers } }); }
async function register(ctx, suffix) {
  const res = await post(ctx, '/api/auth/register', { username: `coach${unique}${suffix}`, email: `coach${unique}${suffix}@example.test`, password: 'testpassword123' });
  assert.equal(res.status(), 201, await res.text());
}
try {
  await register(a, 'a'); await register(b, 'b');
  const saved = await post(a, '/api/saved', { pgn: '1. e4 e5 2. Nf3 Nc6 1-0', white: 'White', black: 'Black', result: '1-0', termination: null, mode: 'import', userColor: null, timeControl: null });
  assert.equal(saved.status(), 201, await saved.text());
  const { id } = await saved.json();
  const endpoint = `/api/saved/${id}/coach`;
  assert.equal((await post(anon, endpoint, { mode: 'move', ply: 1 })).status(), 401);
  assert.equal((await post(b, endpoint, { mode: 'move', ply: 1 })).status(), 404);
  assert.equal((await post(a, endpoint, { mode: 'move', ply: 1 }, { Origin: 'https://evil.example' })).status(), 403);
  assert.equal((await post(a, endpoint, { mode: 'move', ply: 99 })).status(), 400);
  assert.equal((await post(a, endpoint, { mode: 'move', ply: 1, score: 999 })).status(), 400);
  const response = await post(a, endpoint, { mode: 'move', ply: 1 });
  assert.equal(response.status(), 200, await response.text());
  assert.match((await response.json()).paragraphs.join(' '), /Stockfish/);
  console.log('PASS route permissions, origin, invalid input and real server Stockfish');
  const page = await a.newPage();
  await page.goto(base + `/review/${id}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'AI Chess Coach' }).waitFor();
  await page.getByRole('button', { name: 'Next move', exact: true }).click();
  await page.getByRole('button', { name: 'Explain move' }).click();
  await page.getByRole('heading', { name: 'Move coach' }).waitFor({ timeout: 30_000 });
  const size = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, view: innerWidth }));
  assert.ok(size.width <= size.view, JSON.stringify(size));
  assert.equal(await page.locator('#coach-question').getAttribute('maxlength'), '300');
  console.log('PASS mobile review layout and on-demand coach interaction');
  const created = await post(a, '/api/games', { base: 600, inc: 0, color: 'w' });
  assert.equal(created.status(), 201, await created.text());
  const game = await created.json();
  assert.equal((await post(b, `/api/games/${game.id}/join`, {})).status(), 200);
  assert.equal((await post(a, endpoint, { mode: 'summary', ply: 1 })).status(), 409);
  console.log('PASS coach blocked while player has an active online game');
} finally { await browser.close(); }
