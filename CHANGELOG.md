# Changelog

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
