"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, Trash2, Eye, FileUp } from "lucide-react";
import { ErrorBox, PageLoading, downloadText } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { resultFor } from "@/lib/chess-utils";
import { deleteGame, getGame, listGames, type SavedGame } from "@/lib/storage";

export default function HistoryPage() {
  const { user, loading } = useAuth();
  const [games, setGames] = useState<SavedGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    listGames(!!user).then(setGames).catch((e: Error) => setError(e.message));
  }, [user, loading]);

  const remove = async (id: string) => {
    if (!confirm("Delete this game from your history?")) return;
    try {
      await deleteGame(id);
      setGames((g) => g?.filter((x) => x.id !== id) ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const exportPgn = async (id: string) => {
    const g = await getGame(id);
    if (g) downloadText(`${g.white}-vs-${g.black}.pgn`, g.pgn);
  };

  if (loading || (!games && !error)) return <PageLoading label="Loading games…" />;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-extrabold tracking-tight">Game history</h1>
        <Link href="/review" className="btn btn-secondary"><FileUp size={16} /> Import PGN</Link>
      </div>
      {!user && (
        <div className="rounded-xl bg-panel2 px-4 py-3 text-sm">
          These games are stored only in this browser. <Link href="/login" className="font-bold text-accent">Log in</Link> to save games to your account and play online.
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {games && games.length === 0 && (
        <div className="card p-10 text-center text-muted">
          No games yet. <Link href="/play" className="font-bold text-accent">Play your first game</Link>.
        </div>
      )}
      <div className="space-y-2">
        {games?.map((g) => {
          const r = resultFor(g.result, g.userColor);
          const badge = r === "win" ? "bg-green-600" : r === "loss" ? "bg-red-600" : r === "draw" ? "bg-gray-500" : "bg-panel2 text-muted";
          return (
            <div key={g.id} className="card flex flex-wrap items-center gap-3 p-3">
              <span className={`grid h-10 w-14 shrink-0 place-items-center rounded-lg text-xs font-extrabold text-white ${badge}`}>
                {r === "win" ? "WIN" : r === "loss" ? "LOSS" : r === "draw" ? "DRAW" : g.result}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{g.white} <span className="font-normal text-muted">vs</span> {g.black}</div>
                <div className="text-xs text-muted">
                  {g.result} · {g.mode} {g.timeControl ? `· ${g.timeControl}` : ""} · {new Date(g.createdAt).toLocaleString()}
                  {g.analysis ? " · analysed" : ""}
                </div>
              </div>
              <div className="flex gap-1.5">
                <Link href={`/review/${g.id}`} className="btn btn-primary !min-h-9 !px-3"><Eye size={15} /> Review</Link>
                <button className="btn btn-secondary !min-h-9 !px-2.5" onClick={() => exportPgn(g.id)} aria-label="Export PGN"><Download size={15} /></button>
                <button className="btn btn-secondary !min-h-9 !px-2.5" onClick={() => remove(g.id)} aria-label="Delete"><Trash2 size={15} /></button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
