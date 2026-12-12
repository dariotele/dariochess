# Testing report

Base: `0abc8f290f9205336564d03f5a17c2e0e84e9471`. The tests below used an isolated local PostgreSQL 19 database and a local Next.js server; no production database or credentials were used.

## Executed

- `npm ci`: passed. npm reported four moderate dependency vulnerabilities; these were not remediated as part of this task.
- `npm run typecheck`, `npm run lint`, `npm run build`: passed.
- `npm test`: passed, including settings/sound stubs, local game and Stockfish/engine tests, plus six snapshot-ordering assertions.
- `BASE=<local test server> npm run test:multiplayer`: passed against temporary PostgreSQL, including authentication, account settings, alternating moves, increments, checkmate, game history, draw, rematch, real 15-second timeout, two simultaneous submissions, duplicate replay, re-read/reconnect, and timeout settlement triggered by late move and action POSTs.
- `scripts/test-browser-ui-check.mjs`: passed in headless Chromium with Playwright. Checks standard, auto-flip and two-sided modes; e4/e5, piece orientation and undo/redo; review forward/back and notation selection without changing page scroll; square board, no horizontal overflow and both clocks initially visible at 320×568, 390×844, 844×390, 768×1024, 1366×768, 1920×1080. Two-sided layout checked at 320×568, 390×844 and 844×390.
- `scripts/test-browser-online-browser.mjs`: passed with two separate Chromium contexts and local PostgreSQL. Checked alternating moves, temporary offline/reconnect, a 500 ms delayed poll, and matching server clock snapshots. A measured e4 propagation was 517 ms in one local run; this is not a production latency guarantee.
- An earlier clean checkout at the base passed `git apply --check`, application, tests, typecheck, lint and production build. See delivery message for final-patch verification.

Browser scripts require Playwright and a Chromium binary, installed separately (not a production dependency). They run against `BASE`, defaulting to localhost port 3000; the online script registers test accounts and must only be run against a disposable test database. For example, install Playwright locally without saving it and run `npx playwright install chromium`, then invoke the scripts with Node. Alternatively set `PLAYWRIGHT_MODULE` to the file URL of an existing Playwright module.

## Limitations and remaining risks

- Chromium was emulated, not real iOS Safari or Android hardware. No physical-device or subjective listening tests were performed. Synthesized audio uses a shared compressor and oversampled soft-limiting stage, but this is not a certified true-peak limiter; clipping and subjective loudness across physical hardware have not been proven.
- Chromium checks exercised castling, en passant, promotion and checkmate in all three local presentation modes, but not every chess interaction or settings combination. Drag, annotations, review variations, additional browsers and accessibility still need wider coverage.
- Polling remains: foreground interval is 400 ms plus request/server latency, and increases request volume. Production scalability, asymmetric latency, distributed server time skew, long disconnections and sustained bullet play need staging/load tests. Timestamp midpoint correction is an estimate, not exact synchronization. The post-lock move timestamp prevents charging the mover for subsequent processing, but processing/response latency may still charge the opponent; no guarantee of equal network compensation or tournament-grade fairness is made.
- The existing first two plies remain untimed and do not receive increment, matching existing online and local behavior. A change requires a product decision.
- Small screens may still need scrolling for secondary controls. A 320×568 two-sided board was 216 px wide in the automated check. Different settings, browser chrome, fonts, safe areas and localized/long names require additional testing.
- Browser tests simulated a short disconnect and 500 ms delayed polling; they do not prove behavior under all delayed-response, packet-loss, or process-crash races. More production-like testing is required before declaring the synchronization issue fully resolved.

## Additional verification

- The previously delivered patch passed `git apply --check` and was applied to a clean checkout. Its clean-checkout `npm test`, `npm run typecheck`, `npm run lint`, production build, PostgreSQL multiplayer suite, and Chromium local/online UI scripts all passed on re-run.
- Headless Chromium exercised castling, en passant, white promotion and checkmate in each of the three local presentation modes (12 checks); a separate two-sided test verified Black's promotion chooser and promoted queen orientation.
- A two-client browser test held a stale GET until after an opponent move had committed; the board did not roll back. A POST response was deliberately dropped after server commit; both clients recovered the committed move without duplication.
- Chromium loaded all seven piece-set families, selected all eight built-in board themes, and retained the chosen theme on reload.
- Real Chromium Web Audio sampling on desktop-sized and emulated mobile viewports showed that the original compressor could briefly exceed digital full scale under an artificial burst of 36 overlapping previews. The new oversampled soft limiter reduced measured output peaks below 1.0 in the repeated burst test, with all five themes producing measurable sound. Sampling was not a certified true-peak or subjective audio test. Separate browser checks confirmed that master and individual volume reductions reduced measured output, zero master volume prevented oscillators, and sound theme/volume persisted on reload.
- Firefox and WebKit binaries were downloaded, but neither could launch: required system libraries are missing and the environment cannot install system packages. Physical-device testing remains outstanding.

## Revised patch verification

The revised patch including the soft limiter was applied to a clean checkout. On that checkout, `npm test`, `npm run typecheck`, a production build, targeted ESLint of source/scripts/root configuration, the PostgreSQL multiplayer suite, and the new Chromium audio, special-rules, promotion and network-race scripts passed. `npm run lint` passed on the working project; one clean-checkout `npm run lint` attempt stalled on a filesystem read, after which targeted ESLint passed. No tests were disabled.

## Premove verification

- `npm run test:premove`: passed 13 candidate-generation and authoritative-resolution assertions for both colors, stale history, invalid moves, game end and underpromotion.
- Production `npm run build`, `npm run lint`, and `npm test`: passed on the updated working project. TypeScript was checked with `tsc --noEmit --incremental false` and passed.
- `scripts/test-browser-premove.mjs`: passed in headless Chromium against an isolated PostgreSQL-backed production server. Checked both colors, replacement, cancel button, Escape, no early/duplicate submission, illegal premove discard, temporary disconnect/reconnect, Black knight underpromotion, and game-end clearing.
- `scripts/test-browser-premove-mock.mjs`: passed in Chromium using the actual OnlineGame and Board with mocked transport, checking queue, cancellation, exactly-once submission and invalidation.
- Existing PostgreSQL multiplayer regression, Chromium online-game regression, local chess-rule browser tests and responsive/review browser tests passed after adding premoves.
- Premoves are client-side, not server-side zero-time moves: polling, network latency and server processing may consume clock time. The queue is not persisted across page reloads. Candidate hints are geometric and do not guarantee a move will be legal after the opponent moves. No physical mobile or non-Chromium browser tests were performed.
- The complete patch including premoves passed `git apply --check` and application to a clean base checkout; on that checkout, `npm run test:premove` and the mocked Chromium premove integration test passed. A clean-checkout TypeScript rerun timed out during an environment filesystem stall; the updated working project's non-incremental TypeScript check passed.

## AI Chess Coach verification

- On the working project, `npm test`, `npm run test:coach`, `npm run typecheck`, `npm run lint`, and production `npm run build` passed. The coach test used the real Stockfish WASM engine and a mocked provider, verifying valid variations, input validation, no-key behavior, cache/deduplication, per-user separation, provider errors and rate-limit expiry.
- Chromium on an isolated PostgreSQL-backed production server with a fake key passed owner/unauthenticated/origin checks, malformed input rejection, real-engine move explanation, 320 px mobile layout, and active-online-game blocking. A separate no-key HTTP request returned the expected unavailable response. No real Gemini key was supplied and a live provider call was not tested.
- The Gemini integration classifies a follow-up question into fixed topics; server-generated templates, not model-written tactical prose, form the answers. It is not a general conversational chess tutor. Engine depth is 8, game length is limited to 120 half-moves, and estimates can change with deeper searches. Guest games cannot be independently authorized by the server.
- Caches, concurrency bounds and rate limiting are per-process and reset on restart; a multi-instance production service needs distributed enforcement and provider quota monitoring. See COACH.md.
