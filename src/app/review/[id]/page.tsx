"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ReviewView } from "@/components/review/ReviewView";
import { ErrorBox, PageLoading } from "@/components/ui";
import { parsePgn } from "@/lib/chess-utils";
import type { GameReview } from "@/lib/review";
import { getGame, saveAnalysis, type SavedGame } from "@/lib/storage";

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const [game, setGame] = useState<SavedGame | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getGame(id)
      .then((g) => {
        if (!alive) return;
        if (!g) setError("Game not found. It may have been deleted, or it was saved in a different browser.");
        else setGame(g);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [id]);

  const parsed = useMemo(() => {
    if (!game) return null;
    try {
      return parsePgn(game.pgn);
    } catch {
      return null;
    }
  }, [game]);

  const onDone = useCallback(
    (r: GameReview) => {
      saveAnalysis(id, r).catch(() => {});
    },
    [id],
  );

  if (error)
    return (
      <div className="mx-auto max-w-md space-y-4 py-16 text-center">
        <ErrorBox>{error}</ErrorBox>
        <Link href="/history" className="btn btn-primary">Back to history</Link>
      </div>
    );
  if (!game) return <PageLoading label="Loading game…" />;
  if (!parsed) return <ErrorBox>This game&apos;s PGN could not be read.</ErrorBox>;

  // The list endpoint only sends a "cached" flag; the single-game endpoint includes the full analysis.
  const cached = game.analysis && "positions" in (game.analysis as object) ? game.analysis : null;

  return (
    <ReviewView
      coachGameId={id.startsWith("local_") ? null : id}
      records={parsed.records}
      white={game.white}
      black={game.black}
      result={game.result}
      termination={game.termination}
      cached={cached}
      onAnalysisDone={onDone}
    />
  );
}
