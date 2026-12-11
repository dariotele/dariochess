import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { COMPUTER_PRESENTATION_DELAY_MS, scheduleComputerMovePresentation } from "../src/lib/computer-delay";
import { detectGameEnd, START_FEN, toRecord } from "../src/lib/chess-utils";
import { localPresentation } from "../src/lib/local-presentation";
import { redoHistory, undoHistory } from "../src/lib/local-history";

let passed = 0;
function check(name: string, value: boolean) {
  assert.ok(value, name);
  passed++;
  console.log(`PASS  ${name}`);
}

function play(chess: Chess, san: string) {
  return toRecord(chess.move(san));
}

// Presentation modes are pure view mappings and never mutate a chess position.
const unchanged = new Chess();
const initialFen = unchanged.fen();
const standard = localPresentation("standard", "w");
const standardAfterBlackTurn = localPresentation("standard", "b");
const standardManualFlip = localPresentation("standard", "w", true);
const autoWhite = localPresentation("auto-turn", "w");
const autoBlack = localPresentation("auto-turn", "b");
const twoSidedWhiteTurn = localPresentation("two-sided", "w");
const twoSidedBlackTurn = localPresentation("two-sided", "b");
check("Local Standard defaults to White at bottom without auto-flipping", standard.boardOrientation === "w" && standardAfterBlackTurn.boardOrientation === "w" && !standard.automaticFlip);
check("Local Standard retains optional manual flip", standardManualFlip.boardOrientation === "b");
check("Automatic mode follows each committed side-to-move", autoWhite.boardOrientation === "w" && autoBlack.boardOrientation === "b" && autoBlack.automaticFlip);
check("Two-sided mode is fixed and orients Black's station opposite White", twoSidedWhiteTurn.boardOrientation === "w" && twoSidedBlackTurn.boardOrientation === "w" && twoSidedBlackTurn.topPanelRotation === 180 && twoSidedBlackTurn.topColor === "b" && twoSidedBlackTurn.bottomColor === "w");
check("presentation changes never mutate the underlying FEN", unchanged.fen() === initialFen);

// Undo/redo restores the exact FEN, including rights, en-passant, counters and turn.
for (const [name, fen, san] of [
  ["castling rights and move counters", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "O-O"],
  ["en-passant target and counters", "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3", "exf6"],
  ["promotion state", "8/P7/8/8/8/8/7k/K7 w - - 0 1", "a8=Q"],
] as const) {
  const chess = new Chess(fen);
  const record = play(chess, san);
  const after = chess.fen();
  const undone = undoHistory(chess, [record], [], 1);
  check(`${name}: undo returns to the complete original FEN`, chess.fen() === fen && undone.records.length === 0 && undone.redo.length === 1);
  const redone = redoHistory(chess, undone.records, undone.redo, 1);
  check(`${name}: redo restores FEN and move history`, chess.fen() === after && redone.records.length === 1 && redone.records[0].san === record.san && redone.redo.length === 0);
}

const repetition = new Chess();
const repetitionRecords = ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"].map((san) => play(repetition, san));
check("chess.js recognizes threefold repetition", detectGameEnd(repetition).termination === "repetition");
const repFen = repetition.fen();
const repUndo = undoHistory(repetition, repetitionRecords, [], 1);
check("undo clears repetition outcome and retains rest of move history", !detectGameEnd(repetition).over && repUndo.records.length === 7);
const repRedo = redoHistory(repetition, repUndo.records, repUndo.redo, 1);
check("redo restores the repetition outcome and original FEN", repetition.fen() === repFen && detectGameEnd(repetition).termination === "repetition" && repRedo.records.length === 8);

const multi = new Chess();
const moves = ["e4", "e5", "Nf3", "Nc6"].map((san) => play(multi, san));
const multiFen = multi.fen();
const pairUndo = undoHistory(multi, moves, [], 2);
check("two-ply undo restores turn and exact move-history length", multi.fen() === moves[1].fenAfter && pairUndo.records.length === 2 && pairUndo.redo.map((r) => r.san).join(" ") === "Nf3 Nc6");
const pairRedo = redoHistory(multi, pairUndo.records, pairUndo.redo, 2);
check("two-ply redo replays the saved legal line", multi.fen() === multiFen && pairRedo.records.map((r) => r.san).join(" ") === "e4 e5 Nf3 Nc6");
check("start position matches the standard FEN", new Chess().fen() === START_FEN);

// Measure the actual timer used by LocalGame, then prove invalidated timers never commit.
check("computer presentation delay is configured as exactly 1000 ms", COMPUTER_PRESENTATION_DELAY_MS === 1000);
const started = performance.now();
await new Promise<void>((resolve) => scheduleComputerMovePresentation(resolve, () => true));
const elapsed = performance.now() - started;
check("computer move callback waits at least the configured one-second delay", elapsed >= 995 && elapsed < 3000);
let cancelledCommit = false;
const cancel = scheduleComputerMovePresentation(() => { cancelledCommit = true; }, () => true, 30);
cancel();
await new Promise((resolve) => setTimeout(resolve, 60));
check("reset/invalidation can cancel a pending delayed computer move", !cancelledCommit);
let staleCommit = false;
scheduleComputerMovePresentation(() => { staleCommit = true; }, () => false, 10);
await new Promise((resolve) => setTimeout(resolve, 30));
check("a delayed move is discarded when its position token is stale", !staleCommit);

console.log(`\nLOCAL GAME TESTS PASSED (${passed} assertions)`);
