# Changelog

## AI Chess Coach

- Added an on-demand coach panel to account-saved Game Review, with independent server-side Stockfish review, deterministic grounded move/summary output, and Gemini-classified follow-up topics.
- Added ownership and active-game checks, request validation, bounded process-local resource controls, private in-memory caching, legal-variation validation and safe failure states. Guest games remain local-only.
- Added coach unit, engine and browser tests; no database migration. See COACH.md for deployment, privacy and scaling limitations.

## Complete settings and local-play update

- Expanded settings into General, Board, Pieces, Sounds, Gameplay and Accessibility categories, with search, descriptions, live board/piece previews, reset-category and reset-all actions.
- Added validated, sanitized account settings storage through the existing cookie-session API and a new Drizzle `user_settings` table; guests continue to use localStorage, with migration from the existing v1 key and stale-default protection during account sync.
- Added eight built-in board palettes, custom square/background/border colors, board sizing, coordinates, border, move/check/selection highlights, legal-move styles and animation controls.
- Added seven complete white/black SVG piece-set choices, scalable previews and drag-piece rendering with presentation filters.
- Replaced the small sound toggle with five original Web Audio themes, twelve sound effects, master and per-effect volume/switches, previews, and event deduplication. Move sounds select one category so checkmate does not also emit a check sound.
- Added Standard, automatic turn-based flip and two-sided phone/tablet presentation modes for Local 2 Player only. Automatic flipping is presentation-only and follows committed moves; the two-sided layout gives each player facing controls around one shared game.
- Added chess.js-backed undo/redo/reset, preserving complete FEN history (including castling rights, en passant, promotion, repetition and move counters).
- Added a cancellable 1000 ms computer-move presentation delay, thinking status, stale-position checks, and Stockfish worker crash reporting/retry. Stockfish continues calculating immediately during the delay.
- Added tests for preferences/migration/schema validation, audio synthesis and duplicate prevention, board and piece assets, local presentation and history, exact computer delay, chess rules, Stockfish WASM/UCI, Game Review and PGN behavior.
- Preserved the existing Next.js architecture, online game server, accounts, saved games and review flow.

## Quality fixes (base 0abc8f290f9205336564d03f5a17c2e0e84e9471)

- Reject out-of-order game snapshots, poll more frequently while visible, and estimate server time using the request midpoint. Keep the server clock running during optimistic submissions. Existing row locks, turn/ply checks, and optimistic rollback remain in place.
- Use one post-lock timestamp to settle and switch a move clock, and commit a timeout/abandonment before rejecting a late move. No schema change.
- Rotate Black's pieces, promotion choices and dragged piece in shared two-sided local mode without rotating chess coordinates.
- Scroll only the move list, not the page, when the active move changes.
- Route synthesized effects and previews through a shared gain/compressor; retain master, effect, and theme settings.
- Use dynamic viewport units and remove fixed minimum widths in game/review board containers.
- Add snapshot-ordering regression tests and update the audio test double for the new compressor.

This is a partial update, not a verified comprehensive resolution. See TESTING-REPORT.md for important limitations, especially live clock fairness, actual delivery latency, and browser/device validation.

### Continued validation and responsive fixes

- Preserve timeout results when an action, rather than a move, first detects the flag; freeze the active clock when any game ends.
- Make standard landscape games place both player bars alongside the board, cap the desktop board to leave room for clocks, and keep the two-sided layout usable in small portrait and landscape viewports. Apply safe-area padding; defer full navigation to wider screens to avoid tablet overflow. Reset the setup page's scroll position when starting a game.
- Extend the PostgreSQL API test with simultaneous and duplicate submissions, reconnect reads, and late POST settlement. Add opt-in Playwright browser scripts for viewport, review, local-mode and two-client online checks.

Limitations: polling is not instantaneous, network compensation is approximate, and physical-device/audio tests and production load testing remain outstanding. See TESTING-REPORT.md.

### Additional audio verification

- Added an oversampled soft-limiting output stage after the compressor after a Chromium stress test found transient overshoot during an extreme burst of overlapping previews. Added an audio-graph unit assertion and optional Chromium stress test. This is not a certified true-peak limiter.
- Added optional browser regressions for special chess moves, Black promotion orientation, and stale/lost online responses. See TESTING-REPORT.md for measured results and limitations.

### Online premoves

- Added a single replaceable online premove while the opponent is thinking, highlighted on the board and cancellable via a button or Escape. Promotion choices are preserved. The queue is local and cleared on refresh or game end.
- Validate against the immediately following authoritative position and submit through the existing move API exactly once; discard invalid or stale moves. Added unit and two-client PostgreSQL/Chromium integration coverage, including disconnect/reconnect and underpromotion. No database or server clock changes.
