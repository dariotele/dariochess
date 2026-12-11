# Patch instructions

Base commit: `0abc8f290f9205336564d03f5a17c2e0e84e9471`.

From a clean checkout of that exact commit, run:

```sh
git apply --check /path/to/dariochess-quality-fixes.patch
git apply /path/to/dariochess-quality-fixes.patch
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

No database migration is included. Review TESTING-REPORT.md before deployment. A real PostgreSQL-backed staging environment and real browsers/devices are required to validate the unverified multiplayer and presentation requirements. The patch intentionally does not include secrets or environment files. Refer to the upstream README for local environment setup. The supplied ZIP omits all environment files; configure your own deployment environment separately.

## Optional integration checks

Point `BASE` at an isolated running test server connected to a disposable PostgreSQL database, then run `npm run test:multiplayer`. This creates accounts and games and waits for real timeouts. The optional `scripts/test-browser-*.mjs` scripts use Playwright/Chromium installed separately and the same `BASE`; the online browser test also creates accounts and games. Never run these tests against production data. See TESTING-REPORT.md for details and limitations.
