import { Chess } from "chess.js";
import { toRecord, type MoveRecord } from "./chess-utils";

export interface HistoryChange {
  records: MoveRecord[];
  redo: MoveRecord[];
  changed: MoveRecord[];
}

/** Undo legal moves and retain their complete SAN/UCI/FEN metadata for deterministic redo. */
export function undoHistory(chess: Chess, records: MoveRecord[], redo: MoveRecord[], count = 1): HistoryChange {
  const undone: MoveRecord[] = [];
  for (let i = 0; i < Math.max(0, count); i++) {
    const move = chess.undo();
    if (!move) break;
    undone.push(toRecord(move));
  }
  const chronological = undone.reverse();
  return {
    records: records.slice(0, Math.max(0, records.length - chronological.length)),
    redo: [...chronological, ...redo],
    changed: chronological,
  };
}

/** Replay the next saved line using chess.js legality checks, preserving full FEN state. */
export function redoHistory(chess: Chess, records: MoveRecord[], redo: MoveRecord[], count = 1): HistoryChange {
  const remaining = [...redo];
  const replayed: MoveRecord[] = [];
  for (let i = 0; i < Math.max(0, count) && remaining.length; i++) {
    const next = remaining[0];
    try {
      const move = chess.move({ from: next.from, to: next.to, ...(next.promotion ? { promotion: next.promotion } : {}) });
      const record = toRecord(move);
      if (record.san !== next.san || record.uci !== next.uci) {
        chess.undo();
        break;
      }
      replayed.push(record);
      remaining.shift();
    } catch {
      break;
    }
  }
  return { records: [...records, ...replayed], redo: remaining, changed: replayed };
}
