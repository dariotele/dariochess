"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { KeyRound, Plus, Swords } from "lucide-react";
import { ErrorBox, Spinner } from "@/components/ui";
import { TimeControlPicker } from "@/components/TimeControlPicker";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { tcLabel, type TimeControl } from "@/lib/chess-utils";

interface OpenGame {
  id: string;
  status: string;
  baseMs: number;
  incrementMs: number;
  moves: number;
}

export function OnlineLobby() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [tc, setTc] = useState<TimeControl | null>({ base: 600, inc: 0 });
  const [color, setColor] = useState<"w" | "b" | "random">("random");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenGame[]>([]);

  useEffect(() => {
    if (!user) return;
    api<{ games: OpenGame[] }>("/api/games")
      .then((r) => setOpen(r.games))
      .catch(() => {});
  }, [user]);

  if (loading) return <div className="flex justify-center py-10"><Spinner /></div>;
  if (!user)
    return (
      <div className="card p-6 text-center">
        <Swords className="mx-auto mb-3 text-accent" size={32} />
        <h3 className="mb-1 text-lg font-extrabold">Log in to play online</h3>
        <p className="mb-4 text-sm text-muted">Online games are tied to your account so moves, clocks and results are verified by the server.</p>
        <div className="flex justify-center gap-2">
          <Link href="/login?next=/play" className="btn btn-primary">Log in</Link>
          <Link href="/register?next=/play" className="btn btn-secondary">Create account</Link>
        </div>
      </div>
    );

  const create = async () => {
    if (!tc) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/games", { method: "POST", json: { base: tc.base, inc: tc.inc, color } });
      router.push(`/game/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const join = () => {
    const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length < 4) return setError("Enter the room code (6 characters).");
    router.push(`/game/${c}`);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card space-y-4 p-5">
        <h3 className="flex items-center gap-2 text-lg font-extrabold"><Plus size={18} /> Create a private game</h3>
        <TimeControlPicker value={tc} onChange={(t) => setTc(t ?? { base: 600, inc: 0 })} />
        <div>
          <div className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">Play as</div>
          <div className="grid grid-cols-3 gap-2">
            {(["w", "random", "b"] as const).map((c) => (
              <button key={c} onClick={() => setColor(c)} className={`btn ${color === c ? "btn-primary" : "btn-secondary"}`}>
                {c === "w" ? "White" : c === "b" ? "Black" : "Random"}
              </button>
            ))}
          </div>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <button className="btn btn-primary w-full" onClick={create} disabled={busy}>
          {busy ? <Spinner /> : null} Create room & get invite link
        </button>
      </div>
      <div className="space-y-4">
        <div className="card space-y-3 p-5">
          <h3 className="flex items-center gap-2 text-lg font-extrabold"><KeyRound size={18} /> Join with a room code</h3>
          <div className="flex gap-2">
            <input className="input font-mono uppercase tracking-widest" placeholder="ABC123" value={code} maxLength={8} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && join()} />
            <button className="btn btn-primary" onClick={join}>Join</button>
          </div>
          <p className="text-xs text-muted">Or just open the invitation link your friend sent you.</p>
        </div>
        {open.length > 0 && (
          <div className="card space-y-2 p-5">
            <h3 className="text-lg font-extrabold">Your open games</h3>
            {open.map((g) => (
              <Link key={g.id} href={`/game/${g.id}`} className="flex items-center justify-between rounded-lg bg-panel2 px-3 py-2 text-sm font-semibold hover:brightness-110">
                <span className="font-mono tracking-widest">{g.id}</span>
                <span className="text-muted">{tcLabel({ base: g.baseMs / 1000, inc: g.incrementMs / 1000 })} · {g.status === "waiting" ? "waiting for opponent" : `${g.moves} moves`}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
