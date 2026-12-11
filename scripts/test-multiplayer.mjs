// End-to-end test of the multiplayer API against a running server:  BASE=http://localhost:3000 node scripts/test-multiplayer.mjs
const BASE = process.env.BASE ?? "http://localhost:3000";
let failed = 0;
const ok = (n, c, e = "") => { console.log(`${c ? "PASS" : "FAIL"}  ${n}${e ? "  — " + e : ""}`); if (!c) failed++; };
class Client {
  cookie = "";
  async req(method, path, body) {
    const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie");
    if (sc) this.cookie = sc.split(";")[0];
    let j = null; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Date.now().toString(36).slice(-5);
const A = new Client(), B = new Client(), C = new Client();
const soundNames = ["move", "capture", "check", "mate", "castle", "promotion", "start", "end", "illegal", "draw", "resign", "button"];
const accountSettings = {
  theme: "light", boardTheme: "wooden", pieceSet: "elegant", sound: true, soundVolume: 0.55, soundTheme: "soft",
  soundEffects: Object.fromEntries(soundNames.map((name) => [name, { enabled: true, volume: 0.72 }])),
  animations: true, animationSpeed: 220, orientation: "black", coordinates: false, highlightMoves: true,
  boardColors: { light: "#f3e0be", dark: "#82563a", background: "#151515", border: "#b78c55" },
  boardSize: 90, boardBorder: false, lastMoveHighlight: false, selectedHighlight: true, checkHighlight: true,
  legalMoveStyle: "rings", moveConfirmation: false, autoPromotion: "queen", localPresentationMode: "two-sided",
  computerDifficulty: 4, compactInterface: true, highContrast: false, reducedMotion: true, clearIndicators: true,
  largeControls: true, screenReaderAnnouncements: false,
};

let r = await A.req("POST", "/api/auth/register", { username: `alice_${tag}`, email: `a_${tag}@x.com`, password: "password123" });
ok("register alice", r.status === 201);
r = await A.req("POST", "/api/auth/register", { username: `alice_${tag}`, email: `z_${tag}@x.com`, password: "password123" });
ok("duplicate username rejected", r.status === 409);
r = await A.req("POST", "/api/auth/register", { username: "x", email: "bad", password: "1" });
ok("invalid registration rejected (validation)", r.status === 400);
await B.req("POST", "/api/auth/register", { username: `bob_${tag}`, email: `b_${tag}@x.com`, password: "password123" });
await C.req("POST", "/api/auth/register", { username: `carl_${tag}`, email: `c_${tag}@x.com`, password: "password123" });
r = await B.req("POST", "/api/auth/login", { identifier: `bob_${tag}`, password: "wrongpass" });
ok("wrong password rejected", r.status === 401);
r = await B.req("POST", "/api/auth/login", { identifier: `b_${tag}@x.com`, password: "password123" });
ok("login by email", r.status === 200);
r = await A.req("GET", "/api/auth/me");
ok("session cookie works", r.body.user?.username === `alice_${tag}`);
r = await new Client().req("GET", "/api/settings");
ok("account settings API requires the existing cookie session", r.status === 401);
r = await A.req("GET", "/api/settings");
ok("new account starts without a saved settings row", r.status === 200 && r.body.settings === null);
r = await A.req("PUT", "/api/settings", { settings: accountSettings });
ok("validated complete settings document persists for account", r.status === 200 && r.body.saved === true);
r = await A.req("GET", "/api/settings");
ok("account settings survive a server round-trip", r.status === 200 && r.body.settings?.pieceSet === "elegant" && r.body.settings?.localPresentationMode === "two-sided" && r.body.settings?.soundEffects?.move?.volume === 0.72);
r = await A.req("PUT", "/api/settings", { settings: { ...accountSettings, soundVolume: 3 } });
ok("invalid account settings are rejected by server validation", r.status === 400);

r = await new Client().req("POST", "/api/games", { base: 300, inc: 3, color: "w" });
ok("create game requires login", r.status === 401);
r = await A.req("POST", "/api/games", { base: 300, inc: 3, color: "w" });
const id = r.body.id;
ok("create room returns code", r.status === 201 && /^[A-Z0-9]{6}$/.test(id), id);
r = await A.req("GET", `/api/games/${id}`);
ok("waiting state, creator is white", r.body.status === "waiting" && r.body.color === "w");
r = await B.req("POST", `/api/games/${id}/join`);
ok("bob joins as black", r.status === 200 && r.body.status === "active" && r.body.color === "b");
r = await C.req("POST", `/api/games/${id}/join`);
ok("third player cannot join", r.status === 403);
r = await C.req("POST", `/api/games/${id}/move`, { from: "e2", to: "e4", ply: 0 });
ok("spectator cannot move", r.status === 403);
r = await B.req("POST", `/api/games/${id}/move`, { from: "e7", to: "e5", ply: 0 });
ok("moving out of turn rejected", r.status === 409);
r = await A.req("POST", `/api/games/${id}/move`, { from: "e2", to: "e5", ply: 0 });
ok("illegal move rejected by server", r.status === 400, r.body.error);
r = await A.req("POST", `/api/games/${id}/move`, { from: "e2", to: "e4", ply: 0 });
ok("legal move accepted", r.status === 200 && r.body.moves[0] === "e4" && r.body.turn === "b");
r = await A.req("POST", `/api/games/${id}/move`, { from: "d2", to: "d4", ply: 0 });
ok("duplicate/stale ply rejected", r.status === 409);
r = await B.req("GET", `/api/games/${id}`);
ok("opponent sees synchronized move + both online", r.body.moves.length === 1 && r.body.whiteOnline && r.body.blackOnline);
await B.req("POST", `/api/games/${id}/move`, { from: "e7", to: "e5", ply: 1 });
r = await A.req("POST", `/api/games/${id}/move`, { from: "g1", to: "f3", ply: 2 });
ok("clock: first moves free, then increment applies (3rd ply)", r.body.whiteTimeMs > 302000 && r.body.whiteTimeMs <= 303000 && r.body.moves.length === 3, String(r.body.whiteTimeMs));
await sleep(1500);
await B.req("POST", `/api/games/${id}/move`, { from: "b8", to: "c6", ply: 3 });
r = await A.req("GET", `/api/games/${id}`);
ok("clock: black spent ~1.5s then +3s increment", r.body.blackTimeMs > 300000 && r.body.blackTimeMs <= 301600, String(r.body.blackTimeMs));
r = await A.req("POST", `/api/games/${id}/action`, { type: "draw-offer" });
ok("draw offer recorded", r.body.drawOfferBy === "w");
r = await B.req("POST", `/api/games/${id}/action`, { type: "draw-decline" });
ok("draw declined", r.body.drawOfferBy === null && r.body.status === "active");
await B.req("POST", `/api/games/${id}/action`, { type: "draw-offer" });
r = await A.req("POST", `/api/games/${id}/action`, { type: "draw-accept" });
ok("draw accepted -> finished", r.body.status === "finished" && r.body.result === "1/2-1/2" && r.body.termination === "agreement");
r = await A.req("POST", `/api/games/${id}/move`, { from: "d2", to: "d4", ply: 4 });
ok("no moves after game end", r.status === 409);
r = await A.req("POST", `/api/games/${id}/action`, { type: "rematch" });
ok("rematch offered", r.body.rematchOfferBy === "w");
r = await B.req("POST", `/api/games/${id}/action`, { type: "rematch" });
const rid = r.body.rematchGameId;
ok("rematch accepted -> new game with swapped colours", !!rid);
r = await B.req("GET", `/api/games/${rid}`);
ok("rematch: bob now white, active", r.body.color === "w" && r.body.status === "active");

// Fool's mate in rematch: Bob (white) blunders
await B.req("POST", `/api/games/${rid}/move`, { from: "f2", to: "f3", ply: 0 });
await A.req("POST", `/api/games/${rid}/move`, { from: "e7", to: "e5", ply: 1 });
await B.req("POST", `/api/games/${rid}/move`, { from: "g2", to: "g4", ply: 2 });
r = await A.req("POST", `/api/games/${rid}/move`, { from: "d8", to: "h4", ply: 3 });
ok("server detects checkmate", r.body.status === "finished" && r.body.result === "0-1" && r.body.termination === "checkmate");
ok("ratings updated (winner +, loser -)", r.body.blackRatingDelta > 0 && r.body.whiteRatingDelta < 0, `${r.body.whiteRatingDelta}/${r.body.blackRatingDelta}`);
r = await A.req("GET", `/api/saved?online=${rid}`);
ok("finished game saved to history", !!r.body.id);
const savedId = r.body.id;
r = await A.req("GET", `/api/saved/${savedId}`);
ok("saved game retrievable by owner", r.body.game?.white && r.body.game.pgn.includes("Qh4#"));
r = await C.req("GET", `/api/saved/${savedId}`);
ok("other users cannot read saved game", r.status === 404 || r.status === 401);
r = await A.req("PUT", `/api/saved/${savedId}`, { analysis: { version: 1, depth: 10, positions: [] } });
ok("analysis can be persisted", r.status === 200);
r = await A.req("GET", `/api/users/alice_${tag}`);
ok("profile stats", r.body.stats.games >= 2 && r.body.stats.wins === 1, JSON.stringify(r.body.stats));

// Resign
r = await A.req("POST", "/api/games", { base: 60, inc: 0, color: "b" });
const id3 = r.body.id;
await B.req("POST", `/api/games/${id3}/join`);
r = await B.req("POST", `/api/games/${id3}/action`, { type: "resign" });
ok("resign ends game, opponent wins", r.body.result === "0-1" && r.body.termination === "resignation");

// Two requests for the same ply race on the database row lock.
r = await A.req("POST", "/api/games", { base: 60, inc: 1, color: "w" });
const concurrentId = r.body.id;
await B.req("POST", `/api/games/${concurrentId}/join`);
const simultaneous = await Promise.all([
  A.req("POST", `/api/games/${concurrentId}/move`, { from: "e2", to: "e4", ply: 0 }),
  A.req("POST", `/api/games/${concurrentId}/move`, { from: "d2", to: "d4", ply: 0 }),
]);
ok("simultaneous moves: exactly one committed", simultaneous.filter(x => x.status === 200).length === 1 && simultaneous.filter(x => x.status === 409).length === 1);
r = await B.req("GET", `/api/games/${concurrentId}`);
ok("reconnect reads one authoritative move", r.body.moves?.length === 1 && r.body.turn === "b");
const committedMove = r.body.moves?.[0];
r = await A.req("POST", `/api/games/${concurrentId}/move`, { from: "e2", to: "e4", ply: 0 });
ok("duplicate replay cannot create a second move", r.status === 409);
r = await B.req("GET", `/api/games/${concurrentId}`);
ok("duplicate replay leaves position intact", r.body.moves?.length === 1 && r.body.moves[0] === committedMove);

// Two games expire concurrently; only the late POST settles each game.
const lateIds = [];
for (let i = 0; i < 2; i++) {
  r = await A.req("POST", "/api/games", { base: 15, inc: 0, color: "w" });
  const gid = r.body.id;
  await B.req("POST", `/api/games/${gid}/join`);
  await A.req("POST", `/api/games/${gid}/move`, { from: "e2", to: "e4", ply: 0 });
  await B.req("POST", `/api/games/${gid}/move`, { from: "e7", to: "e5", ply: 1 });
  lateIds.push(gid);
}
console.log("   waiting 16s to test late POST settlement…");
await sleep(16000);
r = await A.req("POST", `/api/games/${lateIds[0]}/move`, { from: "g1", to: "f3", ply: 2 });
ok("late move rejected", r.status === 409);
r = await B.req("GET", `/api/games/${lateIds[0]}`);
ok("late-move timeout committed rather than rolled back", r.body.status === "finished" && r.body.termination === "timeout" && r.body.moves.length === 2);
r = await A.req("POST", `/api/games/${lateIds[1]}/action`, { type: "resign" });
ok("action after flag rejected", r.status === 409);
r = await B.req("GET", `/api/games/${lateIds[1]}`);
ok("action timeout committed rather than rolled back", r.body.status === "finished" && r.body.termination === "timeout");

// Timeout (15s control)
r = await A.req("POST", "/api/games", { base: 15, inc: 0, color: "w" });
const id4 = r.body.id;
await B.req("POST", `/api/games/${id4}/join`);
await A.req("POST", `/api/games/${id4}/move`, { from: "e2", to: "e4", ply: 0 });
await B.req("POST", `/api/games/${id4}/move`, { from: "e7", to: "e5", ply: 1 });
console.log("   waiting 16s for server-side time-out…");
for (let i = 0; i < 16; i++) { await sleep(1000); await B.req("GET", `/api/games/${id4}`); } // bob keeps heartbeat
r = await B.req("GET", `/api/games/${id4}`);
ok("server flags white on time", r.body.status === "finished" && r.body.result === "0-1" && r.body.termination === "timeout", `${r.body.result} ${r.body.termination}`);

r = await A.req("GET", "/api/games/ZZZZZZ");
ok("unknown room -> 404", r.status === 404);
r = await A.req("POST", "/api/auth/logout");
r = await A.req("GET", "/api/auth/me");
ok("logout clears session", r.body.user === null);

console.log(failed ? `\n${failed} FAILED` : "\nALL MULTIPLAYER TESTS PASSED");
process.exit(failed ? 1 : 0);
