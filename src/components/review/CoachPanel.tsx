"use client";

import { useEffect, useRef, useState } from "react";
import { Lightbulb } from "lucide-react";
import type { CoachResponse } from "@/server/coach/core";

type Mode = "move" | "summary" | "question";
export function CoachPanel({ gameId, ply }: { gameId: string | null; ply: number }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<CoachResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resultPly, setResultPly] = useState<number | null>(null);
  const [resultMode, setResultMode] = useState<Mode | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function ask(mode: Mode) {
    if (!gameId || loading) return;
    const controller = new AbortController(); abort.current = controller;
    setLoading(true); setError(""); setResult(null);
    try {
      const res = await fetch(`/api/saved/${encodeURIComponent(gameId)}/coach`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ mode, ply, ...(mode === "question" ? { question } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Coach is unavailable.");
      setResult(data as CoachResponse); setResultPly(ply); setResultMode(mode);
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Coach is unavailable."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  return <section className="space-y-3 rounded-xl bg-panel2 p-3" aria-labelledby="coach-title">
    <div className="flex items-center gap-2"><Lightbulb size={17} aria-hidden="true" /><h3 id="coach-title" className="font-extrabold">AI Chess Coach</h3></div>
    {!gameId ? <p className="text-sm text-muted">Coach is available for games saved to your account. Guest games stay on this device and cannot be verified by the server.</p> : <>
      <p className="text-xs text-muted">On demand only. Independent Stockfish supplies the facts; Gemini sorts follow-up questions into supported topics. Only your question is sent to Google; do not include private information in it. Google&apos;s free-tier data terms may apply.</p>
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <button type="button" className="btn btn-secondary w-full" disabled={loading || ply === 0} onClick={() => ask("move")}>Explain move</button>
        <button type="button" className="btn btn-secondary w-full" disabled={loading} onClick={() => ask("summary")}>Game summary</button>
      </div>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void ask("question"); }}>
        <label htmlFor="coach-question" className="block text-sm font-bold">Ask about this move</label>
        <textarea id="coach-question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} rows={2} placeholder="What was the best continuation?" className="w-full resize-y rounded-lg border border-white/20 bg-bg p-2 text-sm" />
        <button type="submit" className="btn btn-primary w-full" disabled={loading || !question.trim() || ply === 0}>Ask coach</button>
      </form>
      <div aria-live="polite" aria-busy={loading} className="text-sm">
        {loading && <p>Analyzing securely… The first request can take a while.</p>}
        {error && <p role="alert" className="text-red-400">{error}</p>}
        {result && <div className="space-y-2"><h4 className="font-bold">{result.heading}{resultMode !== "summary" && resultPly !== ply ? ` (move ${resultPly})` : ""}</h4>{result.paragraphs.map((p, i) => <p key={i}>{p}</p>)}<p className="text-xs text-muted">{result.caveat}</p></div>}
      </div>
    </>}
  </section>;
}
