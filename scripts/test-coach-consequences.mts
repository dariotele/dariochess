import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { makeCoachLine, materialBalance, forkTargets } from "../src/lib/coach-line";
import { runCoach, type TopicProvider } from "../src/server/coach/core";
const start = new Chess().fen();
const line = makeCoachLine("test", start, ["e2e4", "d7d5", "e4d5", "d8d5"], null);
assert.deepEqual(line.moves.map((m) => m.san), ["e4", "d5", "exd5", "Qxd5"]);
assert.equal(line.moves[2].capture, "pawn");
assert.equal(materialBalance(line.moves.at(-1)!.fen), 0); // a recapture, not a lasting pawn gain
assert.throws(() => makeCoachLine("test", start, ["e2e5"], null));
assert.throws(() => makeCoachLine("test", start, ["e2e4", "e7e5", "a1a8"], null));
assert.deepEqual(forkTargets("4k3/8/8/8/3N4/8/2q1r3/4K3 w - - 0 1", "d4").sort(), ["queen on c2", "rook on e2"]);
console.log("PASS legal and illegal lines, captures, recaptures and geometric fork detection");
process.env.GEMINI_API_KEY = "test-only-not-real";
let calls = 0;
const mock: TopicProvider = { async select() { return "alternative"; }, async selectFacts(facts) { calls++; assert.ok(facts.some((f) => f.includes("Stockfish"))); return [facts.length - 1]; } };
const pgn = "1. f3 e5 2. g4 Qh4# 0-1";
const response = await runCoach("new-test-user", pgn, { mode: "move", ply: 3 }, mock);
assert.equal(calls, 1);
assert.ok(response.lines?.length);
for (const l of response.lines!) {
  const replay = makeCoachLine(l.label, l.startFen, l.moves.map((m) => m.uci), l.evaluation);
  assert.deepEqual(replay.moves.map((m) => m.fen), l.moves.map((m) => m.fen));
}
await runCoach("new-test-user", pgn, { mode: "move", ply: 3 }, mock);
assert.equal(calls, 1);
const invalid: TopicProvider = { async select() { return "unsupported"; }, async selectFacts() { return [999]; } };
const fallback = await runCoach("other-new-test-user", pgn, { mode: "move", ply: 3 }, invalid);
assert.equal(fallback.selectionUnavailable, true);
assert.ok(!JSON.stringify(fallback).includes("999"));
console.log("PASS fact selection validation, bounded fallback, legal lines and response cache");
const proseProvider: TopicProvider = {
  async select() { return "classification"; },
  async explainMove(facts) {
    assert.ok(facts.some((fact) => fact.includes("The review classifies it as")));
    return ["This move gave your opponent a useful chance to attack.", "Before playing it, check which of your pieces could be taken next."];
  },
};
const prose = await runCoach("natural-language-coach-test", pgn, { mode: "move", ply: 3 }, proseProvider);
assert.equal(prose.paragraphs.length, 2);
assert.ok(!JSON.stringify(prose.paragraphs).includes("Stockfish"));
assert.ok(prose.paragraphs[0].startsWith("This move gave"));
console.log("PASS coach provider generates simple natural-language teaching paragraphs");
let questionCalls = 0;
const chatProvider: TopicProvider = {
  async select() { return "classification"; },
  async answerQuestion(question, facts) {
    questionCalls++;
    assert.equal(question, "Why was this move risky?");
    assert.ok(facts.some((fact) => fact.includes("The review classifies it as")));
    return ["Your move left an important piece vulnerable, so your opponent had a chance to put pressure on it.", "Before making a move like this, check whether every piece you leave behind is still protected."];
  },
};
const chat = await runCoach("plain-language-chat-test", pgn, { mode: "question", ply: 3, question: "Why was this move risky?" }, chatProvider);
assert.equal(questionCalls, 1);
assert.equal(chat.heading, "Coach answer");
assert.deepEqual(chat.lines, []);
assert.ok(!chat.caveat.toLowerCase().includes("stockfish"));
assert.ok(!JSON.stringify(chat.paragraphs).match(/centipawn|winning percentage|depth|stockfish prefers/i));
assert.ok(chat.paragraphs[0].startsWith("Your move left"));
console.log("PASS conversational questions use direct plain-language answers without engine dumps");

