# Coach and board improvements: incremental patch

This patch is for the exact project state after applying the previously delivered `dariochess-quality-fixes.patch` and `dariochess-coach-after-premove.patch` (or the equivalent complete patch). It is **not** the earlier complete patch. Back up your work; from your repository root run:

```sh
git status --short
git apply --check /path/to/dariochess-coach-ui-improvements.patch
git apply /path/to/dariochess-coach-ui-improvements.patch
npm ci
npm test
npm run test:coach
npm run test:coach-consequences
npm run typecheck
npm run lint
npm run build
```

If the check fails, do not apply it blindly: reconcile your local changes first. Review, commit, and push to GitHub. The existing server-only `GEMINI_API_KEY` is still used; no new key or database migration is required. Never commit secrets or environment files. See COACH.md for privacy, free-tier and deployment considerations.

## Changelog

- Coach compares independent before/after analysis and exposes legal engine alternatives and replies. Capture, net material change in an example line, geometric loose-piece and fork patterns are distinguished from guaranteed wins. Gemini selects and orders verified facts; no unvalidated model text is displayed.
- Review adds clickable, replayable continuation previews with forward/back controls, last-move highlighting and a return to the game. The original review position and PGN are not overwritten. Line-start evaluation is shown; no uncomputed per-move scores are invented.
- Added colored review/coach accents and refined original annotation arrow geometry. Left-click clears user-drawn annotations without consuming normal move selection. Existing drawing colors and gestures remain.

## Important limitations

This is not a general natural-language chess tutor. Gemini chooses verified facts rather than writing unrestricted prose, to avoid unsupported tactical assertions. The feature cannot reliably identify every pin, discovery, king-safety or positional idea, nor prove that a sample line or apparent fork wins material. Depth-8 evaluations may change. Only line-start evaluations are available. Cache and rate limits remain per-process. The Google API was not tested with a real key. A move explanation sends derived move/evaluation facts to Google, and follow-up questions are sent for classification; do not include sensitive information in questions.

## Modified files

`COACH.md`, `IMPROVEMENTS-PATCH.md`, `package.json`, `src/components/AnnotationLayer.tsx`, `src/components/Board.tsx`, `src/components/review/CoachPanel.tsx`, `src/components/review/ReviewView.tsx`, `src/lib/annotations.ts`, `src/lib/coach-line.ts`, `src/server/coach/core.ts`, `scripts/test-browser-coach-improvements.mjs`, `scripts/test-coach-consequences.mts`.

## Testing report

The working project passed existing `npm test`, both coach test suites, TypeScript, lint, and production build. Headless Chromium against isolated PostgreSQL tested clearing highlighted squares and arrows while selecting pieces and making a legal move, and the mobile-width continuation replay and return-to-game flow. It also passed the existing coach ownership/origin/active-game browser checks. The browser tests used a fake provider key and did not validate a real Gemini call. Physical devices, real iOS Safari, non-Chromium browsers, full light/dark theme combinations, and all tactical classes were not tested. See COACH.md for remaining grounding and operational limits.
