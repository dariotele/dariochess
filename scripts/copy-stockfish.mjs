// Copies the Stockfish.js engine files from node_modules into public/stockfish.
// Run after upgrading the `stockfish` npm package:  node scripts/copy-stockfish.mjs
// We ship the "lite, single-threaded" build: ~1.7 MB, no SharedArrayBuffer / COOP+COEP headers required.
import { copyFileSync, mkdirSync } from "node:fs";
const src = new URL("../node_modules/stockfish/bin/", import.meta.url);
const dst = new URL("../public/stockfish/", import.meta.url);
mkdirSync(dst, { recursive: true });
for (const f of ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"]) copyFileSync(new URL(f, src), new URL(f, dst));
copyFileSync(new URL("../node_modules/stockfish/Copying.txt", import.meta.url), new URL("COPYING.txt", dst));
console.log("Stockfish engine files copied to public/stockfish");
