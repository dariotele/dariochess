// Builds src/data/openings.json from the lichess chess-openings TSV files (CC0).
// Source: https://github.com/lichess-org/chess-openings  (a.tsv ... e.tsv in scripts/openings/)
// Output maps the first 3 FEN fields (position, turn, castling) -> [ECO, name].
// Pass 1: every named line's final position gets its own name.
// Pass 2: intermediate positions along a named line that have no name of their own inherit the most recent
//         named ancestor *from the dataset* (so "book" moves like 4.Ba4 resolve to "Ruy Lopez: Morphy Defense").
import { readFileSync, writeFileSync } from "node:fs";
import { Chess } from "chess.js";

const lines = [];
for (const f of ["a", "b", "c", "d", "e"]) {
  const rows = readFileSync(new URL(`./openings/${f}.tsv`, import.meta.url), "utf8").trim().split("\n").slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split("\t");
    lines.push({ eco, name, pgn });
  }
}
const key = (c) => c.fen().split(" ").slice(0, 3).join(" ");
const out = {};
const paths = [];
for (const { eco, name, pgn } of lines) {
  const c = new Chess();
  try { c.loadPgn(pgn); } catch { continue; }
  out[key(c)] = [eco, name];
  paths.push(c.history());
}
let inherited = 0;
for (const moves of paths) {
  const c = new Chess();
  let last = null;
  for (const m of moves) {
    c.move(m);
    const k = key(c);
    if (out[k]) last = out[k];
    else if (last) { out[k] = last; inherited++; }
  }
}
writeFileSync(new URL("../src/data/openings.json", import.meta.url), JSON.stringify(out));
console.log("openings:", Object.keys(out).length, "(inherited:", inherited + ")");
