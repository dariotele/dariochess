"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FileUp, History } from "lucide-react";
import { ErrorBox, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { parsePgn } from "@/lib/chess-utils";
import { listGames, saveGame, type SavedGame } from "@/lib/storage";

export default function ReviewIndex() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [pgn, setPgn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<SavedGame[]>([]);

  useEffect(() => {
    if (loading) return;
    listGames(!!user).then((g) => setRecent(g.slice(0, 5))).catch(() => {});
  }, [user, loading]);

  const importPgn = async () => {
    setError(null);
    setBusy(true);
    try {
      const p = parsePgn(pgn);
      const id = await saveGame(
        {
          pgn: pgn.trim(),
          white: p.headers.White ?? "White",
          black: p.headers.Black ?? "Black",
          result: p.result,
          termination: p.headers.Termination ?? null,
          mode: "import",
          userColor: null,
          timeControl: p.headers.TimeControl ?? null,
        },
        !!user,
      );
      router.push(`/review/${id}`);
    } catch (e) {
      setError(e instanceof Error && e.message ? `Could not read that PGN: ${e.message}` : "Could not read that PGN.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Game Review</h1>
        <p className="mt-1 text-muted">Import a PGN or pick a finished game. Stockfish grades every move, finds the best continuations and calculates accuracy.</p>
      </div>
      <div className="card space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold"><FileUp size={18} /> Import PGN</h2>
        <textarea className="input min-h-44 font-mono text-sm" placeholder={'[Event "Casual game"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...'} value={pgn} onChange={(e) => setPgn(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn btn-secondary cursor-pointer">
            Upload .pgn file
            <input
              type="file"
              accept=".pgn,.txt,text/plain"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setPgn(await f.text());
              }}
            />
          </label>
          <button className="btn btn-primary" disabled={!pgn.trim() || busy} onClick={importPgn}>{busy ? <Spinner /> : null} Import & review</button>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-extrabold"><History size={18} /> Recent games</h2>
          <Link href="/history" className="text-sm font-bold text-accent">All games →</Link>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-muted">No games yet. <Link href="/play" className="font-bold text-accent">Play one</Link> and come back for the review.</p>
        ) : (
          <div className="space-y-2">
            {recent.map((g) => (
              <Link key={g.id} href={`/review/${g.id}`} className="flex items-center justify-between rounded-lg bg-panel2 px-3 py-2 text-sm font-semibold hover:brightness-110">
                <span className="truncate">{g.white} vs {g.black}</span>
                <span className="text-muted">{g.result}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
