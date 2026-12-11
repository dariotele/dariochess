# Applying the DarioChess settings/update patch

## Baseline

This patch is based on the original repository commit:

```text
cd65fa769354c781351a44ba69342288484bcfa6
```

## Apply to a clean checkout

```bash
git clone https://github.com/dariotele/dariochess.git
git -C dariochess checkout cd65fa769354c781351a44ba69342288484bcfa6
git -C dariochess apply --check /path/to/dariochess-settings-update.patch
git -C dariochess apply /path/to/dariochess-settings-update.patch
```

The delivered patch is a binary-capable Git diff with repository-relative paths. The independently verified copy applies cleanly to the commit above. Do not run `git apply` from inside a subdirectory.

## Database update

Authenticated settings use the existing cookie-session authentication and PostgreSQL/Drizzle database. The update adds the `user_settings` table to `src/db/schema.ts`; it does not add a new authentication provider or database dependency.

After setting `DATABASE_URL` (and `DATABASE_SSL=true` for managed PostgreSQL such as Supabase), apply the schema with:

```bash
DATABASE_URL="<your PostgreSQL URL>" DATABASE_SSL=true npx drizzle-kit push
```

For local PostgreSQL, omit `DATABASE_SSL=true`. Guest settings use browser `localStorage` and do not require a database. `drizzle.config.ts` reads credentials from the environment or `.env`; never commit secrets.

## Install and verify

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

The online API regression suite requires a running application and a reachable PostgreSQL database:

```bash
npm run dev
# in another terminal
npm run test:multiplayer
```
