# Gambit — a complete chess platform

Play chess against **Stockfish**, on one device, or online against a friend — then get a full **Stockfish-powered Game Review** (evaluation bar, move classification, accuracy, best lines, opening names).

> **Architecture.** This repository uses the Next.js App Router, React, TypeScript, chess.js, Stockfish workers, the existing custom cookie-session authentication, PostgreSQL and Drizzle. The settings/local-play update preserves that architecture; Supabase is optional as a PostgreSQL host only, not an authentication provider.

## Features

- **Complete rules** (chess.js): legal moves only, check, checkmate, stalemate, castling, en passant, promotion picker, threefold repetition, fifty-move rule, insufficient material, resignation, draw offers.
- **Board**: drag & drop, click-to-move, legal-move dots, last-move + check highlights, coordinates, flip, slide animation, captured pieces & material, touch-friendly.
- **Modes**: local two-player, vs Stockfish (5 levels, choose White/Black/random), online private rooms.
- **Clocks**: Bullet/Blitz/Rapid/Classical presets + custom, increment support. Online clocks are server-authoritative; time-outs are detected on the server (a flagged player loses, or a draw if the opponent cannot mate).
- **Online**: room codes + invitation URLs (`/game/ABC123`), opposite colours, resign, draw offers, rematch, presence indicator, auto-reconnect, abandonment detection (90 s without heartbeat), duplicate/out-of-order move protection (`ply` check + row locking), a single cancellable premove, Elo ratings (K=32).
- **Stockfish 19** (stockfish.js, WASM) in a **Web Worker** over UCI: depth control, MultiPV, stop/cancel, position cache, skill levels for play.
- **Game Review**: every position analysed (MultiPV 2); each move classified **Brilliant / Great / Best / Excellent / Good / Book / Inaccuracy / Mistake / Missed win / Blunder**; per-colour accuracy; eval graph; vertical **evaluation bar** (pawn units, mate scores, smooth animation); best move arrow + best continuation; opening name + ECO code; Quick/Normal/Deep analysis; cancellable; results saved so they are not recomputed.
- **History & PGN**: games saved to your account (or this browser for guests), import/export PGN, replay and review old games.
- **Accounts & profile**: register/login/logout, rating, win/loss/draw stats.
- **Settings**: six responsive categories with search, live previews, per-category reset, and reset-all. Preferences persist in localStorage for guests and sync through the existing cookie session to the Drizzle/PostgreSQL `user_settings` table for accounts.
- **Board and pieces**: eight built-in board palettes plus custom square/background/border colors; board size, border, coordinates, last/selected/check highlights, legal-move indicator styles, and animation speed. Seven piece-set choices use complete, scalable white/black SVG families.
- **Sounds**: five original synthesized Web Audio themes (Classic, Modern, Soft, Arcade, Minimal), a master switch/volume, twelve individually switchable/level-adjustable effects, immediate previews, and duplicate-event protection.
- **Local 2 Player**: Standard (default), automatic side-to-move flipping after committed moves, or a two-sided phone/tablet layout with opposing player-facing controls on one shared board. Undo/redo/reset preserve the full chess.js state.
- **Computer play**: Stockfish searches immediately; the selected move is presented after a cancellable 1000 ms thinking interval with a visible status indicator.

### Online premoves

While the opponent is thinking, select or drag one of your pieces to its intended square. The highlighted move is queued locally; choosing another replaces it. Cancel it with **Cancel premove** or Escape. The opponent's committed move is received first, then your queued move is checked against the new position and sent through the normal authoritative move API. An illegal or outdated premove is discarded. Promotion choices are preserved. Premoves are kept in memory only, survive a short disconnect while the page remains open, and are cleared on reload or when the game ends. Candidates are geometric hints, not guaranteed legal moves; clicking a square occupied by your own piece selects that piece instead. Because this uses existing polling and normal server validation, it is not a zero-time premove and network/polling delays still count against the clock.

### How Game Review classifies moves

Evaluations are converted to **winning chances** (Lichess logistic model, `50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)`), so losing 2 pawns when +9 is not treated like losing 2 pawns in an equal position. For each move the mover's loss in winning chances is:

| Loss | Class |
|---|---|
| move == engine best | Best |
| < 2 % | Excellent |
| < 5 % | Good |
| < 10 % | Inaccuracy |
| < 20 % | Mistake |
| ≥ 20 % | Blunder |

Special classes need more than "was it the top engine move":

- **Brilliant** — best/near-best move **and** a real material sacrifice (the engine's own continuation leaves you ≥ 2 points of material down after 4 plies) **and** you were not already winning (< 92 %) **and** you are not worse afterwards (≥ 45 %).
- **Great** — the engine's best move and an *only move*: the 2nd-best move is ≥ 15 % worse (needs MultiPV 2).
- **Missed win** — you were clearly winning (≥ 85 % or forced mate) and the move dropped you to 35–65 %.
- **Book** — the resulting position is in the ECO opening database.

**Accuracy** per move = `103.1668·e^(−0.04354·winLoss) − 3.1669 (+1)`; the game score is the mean of a volatility-weighted mean and the harmonic mean of the move accuracies (the Lichess method). These are model-based estimates; Chess.com's exact numbers are proprietary and will differ.

## Technologies

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · lucide-react · chess.js · Stockfish.js 19 (lite, single-threaded WASM) · PostgreSQL · Drizzle ORM · zod.

## Local development

Requirements: Node.js 20+ and a PostgreSQL database.

```bash
npm install
cp .env.example .env        # then edit DATABASE_URL
npx drizzle-kit push        # creates/updates tables, including user_settings
npm run dev                 # http://localhost:3000
```

The settings update adds the Drizzle `user_settings` table. Run `DATABASE_URL="<your PostgreSQL URL>" DATABASE_SSL=true npx drizzle-kit push` (omit `DATABASE_SSL=true` for local Postgres) once before using account-level settings. Guest settings need no database. `drizzle.config.ts` reads the URL from the environment or `.env`; do not commit credentials.

### Tests

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

`npm test` runs the core executable suites: settings/localStorage migration and server-schema validation (including sound synthesis/muting/deduplication and SVG asset completeness), Local 2 Player presentation + exact 1000 ms delay + chess.js undo/redo state restoration, and the existing integration suite against the **same committed Stockfish JS/WASM assets used by the browser**. The engine suite checks UCI startup, returned legal moves, MultiPV, mate detection (`Qxf7#` → `M1`), score perspective, cache, stop/recovery, Game Review, PGN and openings.

The multiplayer/API regression script (including authenticated settings persistence and invalid-payload checks) needs a running app and a configured PostgreSQL database:

```bash
npm run dev
# in another terminal
npm run test:multiplayer
```

### Stockfish setup

The engine files are committed in `public/stockfish/` (`stockfish-19-lite-single.js` + `.wasm`, ≈1.7 MB) and loaded with `new Worker("/stockfish/stockfish-19-lite-single.js")`. The single-threaded build needs **no** `SharedArrayBuffer` or COOP/COEP headers, so it works on Vercel with zero configuration, and the `.wasm` is served as `application/wasm` by Next. To upgrade: `npm i stockfish@latest && node scripts/copy-stockfish.mjs`. Stockfish.js is GPLv3 (`public/stockfish/COPYING.txt`).

### Opening database

`src/data/openings.json` is generated from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) by `node scripts/build-openings.mjs`. Nothing is invented; unknown positions show no opening.

## Environment variables

| Name | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `DATABASE_SSL` | no | `true` for managed databases that need TLS (Supabase, Neon…) |

No secret is ever sent to the browser, and there are no `NEXT_PUBLIC_*` variables.

## Supabase setup (optional PostgreSQL host)

Supabase can host the PostgreSQL database; the app continues to use its existing cookie-session authentication and server-side Drizzle queries.

1. Create a project at <https://supabase.com>.
2. In *Project Settings → Database → Connection string*, copy a PostgreSQL URI and set `DATABASE_URL`. For a managed connection that requires TLS, also set `DATABASE_SSL=true`.
3. Apply the schema from this repository:
   ```bash
   DATABASE_URL="<your PostgreSQL URL>" DATABASE_SSL=true npx drizzle-kit push
   ```
4. Add those same environment variables to your deployment.

No Supabase Auth or Realtime SDK is used. The browser does not connect directly to the database; authenticated reads and writes go through the app's API routes.

## Deploy: GitHub → Vercel

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

1. On <https://vercel.com/new> import the GitHub repo. Framework preset: **Next.js** (auto-detected; no `vercel.json` is needed, and SPA-style refresh/deep links such as `/game/ABC123` work natively).
2. Add the environment variables `DATABASE_URL` (and `DATABASE_SSL=true`).
3. Deploy. Make sure you ran `drizzle-kit push` against that database first.
4. Open the site, register two accounts (use a second browser/incognito), create a room, open the invite link in the other browser and play.

## Project structure

```
src/app            pages + API routes (/api/auth, /api/games, /api/saved, /api/settings, /api/users, /api/health)
src/components     Board, EvalBar, MoveList, PlayerBar, play/*, review/*
src/lib            engine.ts (Stockfish/UCI), review.ts, chess-utils.ts, settings model/storage/context, sound.ts, local-game helpers
src/server         auth.ts, games.ts (authoritative online game service)
src/db             Drizzle schema (including user_settings)
public/stockfish   engine files    public/pieces   existing Lichess SVG families plus three additional complete piece families
scripts            settings/local/engine tests, multiplayer + settings API regression, build-openings.mjs, copy-stockfish.mjs
```

## Known limitations

- Multiplayer uses foreground polling every 400 ms plus request/server latency, not websockets; actual move latency varies and optimistic local moves appear immediately.
- Server timeouts are applied when a player/spectator next polls, so a finished-on-time game may be recorded up to ~1 s after the flag falls.
- The lite Stockfish network is weaker than the full 94 MB engine (still far above human level) and review depth on phones is slower. "Deep" can take several minutes on a long game.
- Move classification / accuracy are model-based approximations of Chess.com's proprietary Game Review.
- No matchmaking pool or spectator chat; online play requires an account. Guests can use local/computer play and review (stored in the browser).
- Passwords reset / email verification are not implemented.

## Deploy: Railway

1. Create a Railway service from this GitHub repo (Nixpacks auto-detects Next.js; build = `npm run build`, start = `npm run start`, Railway injects `PORT`).
2. Set service variables: `DATABASE_URL` (Supabase pooler URI) and `DATABASE_SSL=true`.
3. Create the tables once from your machine: `DATABASE_URL="<uri>" DATABASE_SSL=true npx drizzle-kit push` (`drizzle.config.ts` reads the environment; no credentials are stored in the repo).
4. Health check path: `/api/health` (returns 500 if the database is unreachable).

The build does **not** need a database: the Drizzle/pg connection in `src/db/index.ts` is created lazily on the first query, so `next build` can import API routes without `DATABASE_URL`. At runtime a missing `DATABASE_URL` still fails loudly.

## AI Chess Coach

For setup, privacy, tested behavior, and operational limitations, see [COACH.md](COACH.md).
