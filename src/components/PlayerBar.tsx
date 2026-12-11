"use client";

import type { Color, PieceSymbol } from "@/lib/chess-utils";
import { formatClock } from "@/lib/chess-utils";
import { PIECE_SET_FILTERS, pieceAssetPath, useSettings } from "@/lib/settings";

export function Captured({ pieces, by, adv }: { pieces: PieceSymbol[]; by: Color; adv: number }) {
  const { settings } = useSettings();
  const color = by === "w" ? "b" : "w"; // captured pieces belong to the opposite colour
  return (
    <div className="flex h-5 items-center">
      <div className="flex">
        {pieces.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={pieceAssetPath(settings.pieceSet, color, p)} alt="" className="-mr-1.5 h-5 w-5 first:ml-0" draggable={false} style={{ filter: PIECE_SET_FILTERS[settings.pieceSet] }} />
        ))}
      </div>
      {adv > 0 && <span className="ml-3 text-xs font-bold text-muted">+{adv}</span>}
    </div>
  );
}

export function PlayerBar({
  name,
  subtitle,
  color,
  clockMs,
  active,
  online,
  captured,
  advantage,
}: {
  name: string;
  subtitle?: string;
  color: Color;
  clockMs?: number | null;
  active?: boolean;
  online?: boolean | null;
  captured: PieceSymbol[];
  advantage: number;
}) {
  const low = clockMs != null && clockMs < 20_000;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-1 py-1">
      <div className="flex min-w-0 items-center gap-3">
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg text-lg font-extrabold ${color === "w" ? "bg-white text-gray-800" : "bg-gray-800 text-white"}`}>
          {name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 truncate text-sm font-bold">
            {online !== undefined && online !== null && (
              <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${online ? "bg-green-500" : "bg-gray-500"}`} title={online ? "Connected" : "Disconnected"} />
            )}
            <span className="truncate">{name}</span>
            {subtitle && <span className="text-xs font-semibold text-muted">{subtitle}</span>}
          </div>
          <Captured pieces={captured} by={color} adv={advantage} />
        </div>
      </div>
      {clockMs != null && (
        <div
          className={`rounded-lg px-3 py-1.5 font-mono text-xl font-bold tabular-nums transition-colors sm:text-2xl ${
            active ? (low ? "bg-red-600 text-white" : "bg-white text-gray-900") : "bg-panel2 text-muted"
          }`}
          aria-label="Clock"
        >
          {formatClock(clockMs)}
        </div>
      )}
    </div>
  );
}
