"use client";

import { Board } from "@/components/Board";
import { BOARD_THEMES, PIECE_SETS, useSettings, type BoardThemeKey, type PieceSetKey } from "@/lib/settings";
import { playSound } from "@/lib/sound";

const DEMO = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";

function Toggle({ label, desc, checked, onChange }: { label: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
      <span>
        <span className="block font-semibold">{label}</span>
        {desc && <span className="block text-xs text-muted">{desc}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-accent" : "bg-line"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export default function SettingsPage() {
  const { settings, update, reset } = useSettings();
  return (
    <div className="mx-auto grid max-w-5xl gap-5 md:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <h1 className="text-3xl font-extrabold tracking-tight">Settings</h1>
        <section className="card space-y-2 p-5">
          <h2 className="text-lg font-extrabold">Appearance</h2>
          <div className="grid grid-cols-2 gap-2">
            {(["dark", "light"] as const).map((t) => (
              <button key={t} onClick={() => update({ theme: t })} className={`btn ${settings.theme === t ? "btn-primary" : "btn-secondary"}`}>{t === "dark" ? "🌙 Dark" : "☀️ Light"}</button>
            ))}
          </div>
          <div className="pt-2 text-sm font-semibold">Board colours</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(BOARD_THEMES) as BoardThemeKey[]).map((k) => (
              <button key={k} onClick={() => update({ boardTheme: k })} className={`flex items-center gap-2 rounded-lg border p-2 text-left text-xs font-bold ${settings.boardTheme === k ? "border-accent bg-accent/10" : "border-line"}`}>
                <span className="grid grid-cols-2 overflow-hidden rounded">
                  <span className="h-4 w-4" style={{ background: BOARD_THEMES[k].light }} />
                  <span className="h-4 w-4" style={{ background: BOARD_THEMES[k].dark }} />
                  <span className="h-4 w-4" style={{ background: BOARD_THEMES[k].dark }} />
                  <span className="h-4 w-4" style={{ background: BOARD_THEMES[k].light }} />
                </span>
                {BOARD_THEMES[k].label}
              </button>
            ))}
          </div>
          <div className="pt-2 text-sm font-semibold">Piece style</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(PIECE_SETS) as PieceSetKey[]).map((k) => (
              <button key={k} onClick={() => update({ pieceSet: k })} className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs font-bold ${settings.pieceSet === k ? "border-accent bg-accent/10" : "border-line"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/pieces/${k}/wN.svg`} alt="" className="h-10 w-10" />
                {PIECE_SETS[k]}
              </button>
            ))}
          </div>
        </section>
        <section className="card divide-y divide-line px-5 py-3">
          <Toggle label="Sound effects" desc="Moves, captures, check, checkmate, game start and end" checked={settings.sound} onChange={(v) => { update({ sound: v }); if (v) setTimeout(() => playSound("move"), 50); }} />
          <Toggle label="Piece animations" desc="Slide pieces smoothly when they move" checked={settings.animations} onChange={(v) => update({ animations: v })} />
          <Toggle label="Board coordinates" checked={settings.coordinates} onChange={(v) => update({ coordinates: v })} />
          <Toggle label="Highlight legal moves" checked={settings.highlightMoves} onChange={(v) => update({ highlightMoves: v })} />
          <div className="py-3">
            <div className="mb-2 font-semibold">Preferred board orientation</div>
            <div className="grid grid-cols-2 gap-2">
              {(["white", "black"] as const).map((o) => (
                <button key={o} onClick={() => update({ orientation: o })} className={`btn ${settings.orientation === o ? "btn-primary" : "btn-secondary"}`}>{o === "white" ? "White at bottom" : "Black at bottom"}</button>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">Used for local games and as the default view for online games where you pick the side yourself.</p>
          </div>
        </section>
        <button className="btn btn-secondary" onClick={reset}>Reset to defaults</button>
      </div>
      <div className="md:sticky md:top-20 md:self-start">
        <div className="mb-2 text-sm font-bold text-muted">Preview</div>
        <Board fen={DEMO} orientation={settings.orientation === "black" ? "b" : "w"} movable={null} lastMove={{ from: "d1", to: "h5" }} animate={false} />
      </div>
    </div>
  );
}
