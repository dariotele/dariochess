import data from "@/data/openings.json";
import type { MoveRecord } from "./chess-utils";

/**
 * ECO opening lookup. Data comes from the lichess-org/chess-openings dataset (CC0),
 * compiled by scripts/build-openings.mjs into a map of "position castling-rights" -> [ECO, name].
 * No opening names are invented: if a position is not in the dataset, nothing is shown.
 */
const DB = data as unknown as Record<string, [string, string]>;

export interface Opening {
  eco: string;
  name: string;
}

function key(fen: string) {
  return fen.split(" ").slice(0, 3).join(" ");
}

export function openingForFen(fen: string): Opening | null {
  const hit = DB[key(fen)];
  return hit ? { eco: hit[0], name: hit[1] } : null;
}

/** Latest known opening reached at or before `ply` (number of half-moves played). */
export function openingAtPly(records: MoveRecord[], ply: number): Opening | null {
  for (let i = Math.min(ply, records.length); i >= 1 && i > ply - 40; i--) {
    const o = openingForFen(records[i - 1].fenAfter);
    if (o) return o;
  }
  return null;
}
