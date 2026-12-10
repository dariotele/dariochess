"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { History, Trophy } from "lucide-react";
import { ErrorBox, PageLoading } from "@/components/ui";
import { api } from "@/lib/api";

interface Data {
  user: { username: string; rating: number; createdAt: string };
  stats: { games: number; wins: number; losses: number; draws: number; online: number };
}

export function ProfileView({ username, own }: { username: string; own?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Data>(`/api/users/${encodeURIComponent(username)}`).then(setData).catch((e: Error) => setError(e.message));
  }, [username]);

  if (error) return <div className="mx-auto max-w-md py-10"><ErrorBox>{error}</ErrorBox></div>;
  if (!data) return <PageLoading />;
  const { user, stats } = data;
  const winPct = stats.games ? Math.round((stats.wins / stats.games) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="card flex items-center gap-4 p-5">
        <div className="grid h-16 w-16 place-items-center rounded-xl bg-accent text-3xl font-extrabold text-white">{user.username[0].toUpperCase()}</div>
        <div>
          <h1 className="text-2xl font-extrabold">{user.username}</h1>
          <p className="text-sm text-muted">Member since {new Date(user.createdAt).toLocaleDateString()}</p>
        </div>
        <div className="ml-auto text-right">
          <div className="flex items-center justify-end gap-1 text-xs font-bold uppercase tracking-wider text-muted"><Trophy size={14} /> Rating</div>
          <div className="text-3xl font-extrabold">{user.rating}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Games", stats.games],
          ["Wins", stats.wins],
          ["Losses", stats.losses],
          ["Draws", stats.draws],
        ].map(([l, v]) => (
          <div key={l} className="card p-4 text-center">
            <div className="text-2xl font-extrabold">{v}</div>
            <div className="text-xs font-bold uppercase tracking-wider text-muted">{l}</div>
          </div>
        ))}
      </div>
      <div className="card p-5">
        <div className="mb-2 flex justify-between text-sm font-bold"><span>Win rate</span><span>{winPct}%</span></div>
        <div className="flex h-3 overflow-hidden rounded-full bg-panel2">
          <div className="bg-green-600" style={{ width: `${stats.games ? (stats.wins / stats.games) * 100 : 0}%` }} />
          <div className="bg-gray-500" style={{ width: `${stats.games ? (stats.draws / stats.games) * 100 : 0}%` }} />
          <div className="bg-red-600" style={{ width: `${stats.games ? (stats.losses / stats.games) * 100 : 0}%` }} />
        </div>
        <p className="mt-3 text-xs text-muted">{stats.online} online games. Rating changes only in online games (Elo, K=32, start 1200).</p>
      </div>
      {own && <Link href="/history" className="btn btn-secondary w-fit"><History size={16} /> View game history</Link>}
    </div>
  );
}
