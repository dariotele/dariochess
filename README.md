# Gambit — a complete chess platform

Play chess against **Stockfish**, on one device, or online against a friend — then get a full **Stockfish-powered Game Review** (evaluation bar, move classification, accuracy, best lines, opening names).

> **Important — stack note.** The brief asked for React + Vite + Supabase. This project was built inside a fixed
> **Next.js (App Router) + PostgreSQL + Drizzle** environment, so it uses that stack instead. Next.js is first-class on
> Vercel, and Supabase can still be your database host (it *is* PostgreSQL — see [Supabase setup](#supabase-setup)).
> What differs from the brief:
>
> | Brief | What is implemented |
> |---|---|
> | Vite SPA | Next.js 16 App Router (React 19, TypeScript, Tailwind CSS 4) |
> | Supabase Auth | Own email/username + password auth: scrypt-hashed passwords, random session tokens (only a SHA-256 hash is stored), `httpOnly` cookies |
> | Supabase Realtime | Authoritative server + **1-second polling** with heartbeat (works on Vercel serverless, no websockets needed) |
> | Supabase RLS | The browser never talks to the database. All reads/writes go through API routes that check the logged-in user. (RLS would not add protection here; if you later expose tables to a client SDK you must add RLS.) |
> | Server-side move validation | ✅ chess.js replays the full game on the server for every move; clocks and results are computed on the server |

## Features

- **Complete rules** (chess.js): legal moves only, check, checkmate, stalemate, castling, en passant, promotion picker, threefold repetition, fifty-move rule, insufficient material, resignation, draw offers.
- **Board**: drag & drop, click-to-move, legal-move dots, last-move + check highlights, coordinates, flip, slide animation, captured pieces & material, touch-friendly.
- **Modes**: local two-player, vs Stockfish (5 levels, choose White/Black/random), online private rooms.
- **Clocks**: Bullet/Blitz/Rapid/Classical presets + custom, increment support. Online clocks are server-authoritative; time-outs are detected on the server (a flagged player loses, or a draw if the opponent cannot mate).
- **Online**: room codes + invitation URLs (`/game/ABC123`), opposite colours, resign, draw offers, rematch, presence indicator, auto-reconnect, abandonment detection (90 s without heartbeat), duplicate/out-of-order move protection (`ply` check + row locking), Elo ratings (K=32).
- **Stockfish 19** (stockfish.js, WASM) in a **Web Worker** over UCI: depth control, MultiPV, stop/cancel, position cache, skill levels for play.
- **Game Review**: every position analysed (MultiPV 2); each move classified **Brilliant / Great / Best / Excellent / Good / Book / Inaccuracy / Mistake / Missed win / Blunder**; per-colour accuracy; eval graph; vertical **evaluation bar** (pawn units, mate scores, smooth animation); best move arrow + best continuation; opening name + ECO code; Quick/Normal/Deep analysis; cancellable; results saved so they are not recomputed.
- **History & PGN**: games saved to your account (or this browser for guests), import/export PGN, replay and review old games.
- **Accounts & profile**: register/login/logout, rating, win/loss/draw stats.
- **Settings**: dark/light theme, 5 board colours, 4 piece sets, sound, animations, coordinates, legal-move hints, preferred orientation.
- **Sounds**: synthesised with Web Audio (move, capture, check, checkmate, start, end).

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
npx drizzle-kit push        # creates the tables (drizzle.config.json reads the URL; edit it if yours differs)
npm run dev                 # http://localhost:3000
```

> `drizzle.config.json` contains a local default URL (`postgresql://postgres:postgres@127.0.0.1:5432/app_db`). When pushing to a remote database, edit that `url` (don't commit real credentials) or temporarily export it.

### Tests

```bash
npx tsx scripts/test-engine.mts
```
Runs chess-rule checks (castling, en passant, promotion, mate, stalemate, draws), loads the **same Stockfish WASM files the browser uses**, and checks UCI handshake, MultiPV, mate detection (`Qxf7#` → `M1`), White-perspective scores, caching, stop/cancel, skill levels, a full Game Review (fool's-mate game), PGN import/export, opening detection and review cancellation.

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

## Supabase setup

Supabase is used purely as a **hosted PostgreSQL**:

1. Create a project at <https://supabase.com>.
2. *Project Settings → Database → Connection string* → copy the **Transaction pooler** URI (port 6543) and put your DB password in it.
3. Locally run once from your machine to create the tables:
   ```bash
   DATABASE_URL="<that uri>" DATABASE_SSL=true npx drizzle-kit push
   ```
   (`drizzle.config.json` has a hard-coded local URL — change its `url` to your Supabase URI for this one command and **don't commit it**.)
4. Add `DATABASE_URL` and `DATABASE_SSL=true` to Vercel (below).

Because every query happens server-side, you do not need to enable Supabase Auth/Realtime/RLS for this app. If you use the Supabase dashboard's table editor, keep RLS **enabled** on these tables (the app connects as the database owner through the pooler and is unaffected).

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
src/app            pages + API routes (/api/auth, /api/games, /api/saved, /api/users, /api/health)
src/components     Board, EvalBar, MoveList, PlayerBar, play/*, review/*
src/lib            engine.ts (Stockfish/UCI), review.ts (classification & accuracy), chess-utils.ts, openings.ts, sound.ts, settings.tsx
src/server         auth.ts, games.ts (authoritative online game service)
src/db             Drizzle schema
public/stockfish   engine files    public/pieces   SVG piece sets (lichess; cburnett GPL-2+, merida/alpha/cardinal see lichess repo licences)
scripts            test-engine.mts, build-openings.mjs, copy-stockfish.mjs
```

## Known limitations

- Multiplayer uses 1-second polling, not websockets; move latency is ≈ 0.5–1 s for the opponent's board (your own moves appear instantly).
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
