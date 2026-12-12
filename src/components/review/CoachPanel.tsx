"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lightbulb } from "lucide-react";
import { makeCoachLine, type CoachLine } from "@/lib/coach-line";
import { CLASS_META } from "@/lib/review";
import type { MoveRecord } from "@/lib/chess-utils";
import type { CoachResponse } from "@/server/coach/core";

type Mode = "move" | "summary" | "question";
export interface CoachPreview { fen: string; lastMove: { from: string; to: string } | null }
export function CoachPanel({ gameId, ply, records, onPreview }: { gameId: string | null; ply: number; records: MoveRecord[]; onPreview: (p: CoachPreview | null) => void }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<CoachResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resultPly, setResultPly] = useState<number | null>(null);
  const [resultMode, setResultMode] = useState<Mode | null>(null);
  const [lastQuestion, setLastQuestion] = useState("");
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function ask(mode: Mode) {
    if (!gameId || loading) return;
    const controller = new AbortController(); abort.current = controller;
    setLoading(true); setError(""); setResult(null); setActiveLine(null); onPreview(null);
    setLastQuestion(mode === "question" ? question.trim() : "");
    try {
      const res = await fetch(`/api/saved/${encodeURIComponent(gameId)}/coach`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ mode, ply, ...(mode === "question" ? { question } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Coach is unavailable.");
      const parsed = data as CoachResponse;
      // Revalidate received lines against this exact game position before offering previews.
      if (parsed.lines) parsed.lines = parsed.lines.flatMap((line: CoachLine) => {
        try {
          const record = records[ply - 1];
          const expected = line.label === "After the played move" ? record?.fenAfter : line.label === "Engine alternative" ? record?.fenBefore : null;
          if (!expected || line.startFen !== expected || !Array.isArray(line.moves) || line.moves.length > 8) return [];
          return [makeCoachLine(line.label, expected, line.moves.map((m) => m.uci), line.evaluation)];
        } catch { return []; }
      });
      setResult(parsed); setResultPly(ply); setResultMode(mode);
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Coach is unavailable."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  function showLine(index: number, position: number) {
    const line = result?.lines?.[index]; if (!line) return;
    const next = Math.max(0, Math.min(position, line.moves.length));
    const move = next ? line.moves[next - 1] : null;
    setActiveLine(index); setStep(next);
    onPreview({ fen: move?.fen ?? line.startFen, lastMove: move ? { from: move.from, to: move.to } : null });
  }
  return <section className="coach-panel space-y-3 rounded-xl border border-amber-500/25 bg-panel2 p-3 shadow-sm" aria-labelledby="coach-title">
    <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-amber-400/15 text-amber-400"><Lightbulb size={17} aria-hidden="true" /></span><div><h3 id="coach-title" className="font-extrabold">AI Chess Coach</h3><p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Your move, explained</p></div></div>{result?.classification && <span className="rounded-full px-2.5 py-1 text-xs font-extrabold text-white shadow-sm" style={{ backgroundColor: CLASS_META[result.classification].color }}>{CLASS_META[result.classification].label}</span>}</div>
    {!gameId ? <p className="text-sm text-muted">Coach is available for games saved to your account. Guest games stay on this device and cannot be verified by the server.</p> : <>
      <p className="text-xs text-muted">Ask about a move, a tactic, or what you could have done differently. Your coach uses the game itself to answer.</p>
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <button type="button" className="coach-action btn btn-secondary w-full" disabled={loading || ply === 0} onClick={() => ask("move")}><Lightbulb size={15}/> Explain move</button>
        <button type="button" className="btn btn-secondary w-full" disabled={loading} onClick={() => ask("summary")}>Game summary</button>
      </div>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void ask("question"); }}>
        <label htmlFor="coach-question" className="block text-sm font-bold">Chat with your coach</label>
        <textarea id="coach-question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} rows={2} placeholder="Why was that move a mistake? What should I have played instead?" className="w-full resize-y rounded-lg border border-white/20 bg-bg p-2 text-sm" />
        <button type="submit" className="btn btn-primary w-full" disabled={loading || !question.trim() || ply === 0}>Ask coach <ChevronRight size={16}/></button>
      </form>
      <div aria-live="polite" aria-busy={loading} className="text-sm">
        {loading && <p>Analyzing securely… The first request can take a while.</p>}
        {error && <p role="alert" className="text-red-400">{error}</p>}
        {result && <div className="space-y-3">
          {resultMode === "question" && lastQuestion && <div className="ml-auto max-w-[92%] rounded-2xl rounded-br-sm bg-accent/15 px-3 py-2.5 text-sm"><span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-muted">You</span>{lastQuestion}</div>}
          <h4 className="rounded-lg border-l-4 bg-bg px-3 py-2 font-bold" style={{ borderColor: result.classification ? CLASS_META[result.classification]?.color : "#eab308" }}>{resultMode === "question" ? "Coach" : result.heading}{resultMode !== "summary" && resultPly !== ply ? ` (move ${resultPly})` : ""}</h4>
          <div className="space-y-2">{result.paragraphs.map((p, i) => <div key={i} className={`coach-explanation rounded-lg border px-3 py-2.5 leading-relaxed ${i === 0 ? "coach-explanation-primary" : ""}`} style={{ borderInlineStartColor: i === 0 && result.classification ? CLASS_META[result.classification].color : undefined }}><p className="text-sm">{p}</p></div>)}</div>
          {result.selectionUnavailable && <p className="text-xs text-muted">Gemini is unavailable; showing the verified engine facts instead.</p>}
          {result.lines?.map((line, index) => <div key={line.label} className="coach-line space-y-2 rounded-lg border border-line bg-bg p-3">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-bold"><span>{line.label}</span><span className="text-muted">Start: {line.evaluation ?? "—"} · White</span></div>
            <div className="flex flex-wrap gap-1">{line.moves.map((m, i) => <button key={`${m.uci}-${i}`} type="button" aria-label={`Preview ${line.label}: ${m.san}`} onClick={() => showLine(index, i + 1)} className={`rounded-md px-2 py-1 font-mono text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent ${activeLine === index && step === i + 1 ? "bg-accent text-white" : "bg-panel2 hover:bg-accent/30"}`}>{m.san}</button>)}</div>
            {activeLine === index && <div className="flex flex-wrap items-center gap-1"><button type="button" className="btn btn-secondary !min-h-8 !px-2" onClick={() => showLine(index, step - 1)} disabled={step === 0} aria-label="Previous continuation move"><ChevronLeft size={16}/></button><span className="px-2 text-xs">{step}/{line.moves.length}</span><button type="button" className="btn btn-secondary !min-h-8 !px-2" onClick={() => showLine(index, step + 1)} disabled={step === line.moves.length} aria-label="Next continuation move"><ChevronRight size={16}/></button><button type="button" className="btn btn-secondary !min-h-8 !px-2 text-xs" onClick={() => { setActiveLine(null); onPreview(null); }}>Return to game</button></div>}
          </div>)}
          <p className="text-xs text-muted">{result.caveat}</p>
        </div>}
      </div>
    </>}
  </section>;
}
