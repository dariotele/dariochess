# Complete patch instructions

This patch includes the earlier quality/premove changes **and** AI Chess Coach. Apply it once to a clean checkout of base commit `0abc8f290f9205336564d03f5a17c2e0e84e9471`; do not apply it on top of the earlier quality-fixes patch.

```sh
git status --short                   # resolve or back up any local changes first
git rev-parse HEAD                   # confirm the base commit above
git apply --check /path/to/dariochess-complete.patch
git apply /path/to/dariochess-complete.patch
npm ci
npm test
npm run test:coach
npm run typecheck
npm run lint
npm run build
```

Inspect the changes with `git diff` and `git status`, then add, commit and push them to your GitHub repository. These changes do not require a new database migration. Existing first-time database setup still follows the upstream README.

For the coach, add `GEMINI_API_KEY` to your Railway **service variables**, not to GitHub or the patch. Optionally set `GEMINI_MODEL` (default: `gemini-3.5-flash-lite`). Deploy or redeploy after setting the variables. See `COACH.md` for free-tier terms, privacy, configuration and limitations. The coach is unavailable to local-only guests and uses bounded in-process controls that require additional shared infrastructure for multi-instance deployment. A real Gemini provider call has not been verified without a key.

The patch includes no environment files, secrets, `node_modules` or build output. See `TESTING-REPORT.md` for test details and important remaining multiplayer, device and scaling limitations. Optional browser and multiplayer tests require a separate Playwright installation and an isolated PostgreSQL-backed test server; never run those tests on production data.
