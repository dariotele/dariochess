"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { StockfishEngine, type AnalysisResult, type Score } from "@/lib/engine";

/** Lazily creates one Stockfish worker per component and terminates it on unmount. */
export function useEngineRef() {
  const ref = useRef<StockfishEngine | null>(null);
  useEffect(() => {
    return () => {
      ref.current?.terminate();
      ref.current = null;
    };
  }, []);
  return useCallback(() => {
    if (!ref.current) ref.current = new StockfishEngine();
    return ref.current;
  }, []);
}

/** Live evaluation of a FEN for the evaluation bar (real Stockfish output). */
export function useLiveEval(fen: string, enabled: boolean, depth = 12) {
  const getEngine = useEngineRef();
  const [state, setState] = useState<{ fen: string; result: AnalysisResult | null; error: string | null }>({ fen: "", result: null, error: null });
  const getRef = useRef(getEngine);
  useEffect(() => {
    getRef.current = getEngine;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const engine = getRef.current();
    engine.stopAll();
    const h = engine.analyze(fen, { depth, multipv: 1 }, (r) => {
      if (!cancelled) setState({ fen, result: r, error: null });
    });
    h.promise
      .then((r) => {
        if (cancelled) return;
        if (r.error) setState({ fen, result: null, error: r.error });
        else if (!r.stopped && r.lines.length) setState({ fen, result: r, error: null });
      })
      .catch((e: Error) => {
        if (!cancelled) setState({ fen, result: null, error: e.message });
      });
    return () => {
      cancelled = true;
      h.cancel();
    };
  }, [fen, enabled, depth]);

  const current = state.fen === fen ? state : null;
  const score: Score | null = current?.result?.lines[0]?.score ?? null;
  return { score, result: current?.result ?? null, error: state.error, loading: enabled && !current?.result };
}
