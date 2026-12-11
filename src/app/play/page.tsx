"use client";

import { useState } from "react";
import { Cpu, Globe, Users } from "lucide-react";
import { LEVELS, LocalGame, type LocalConfig } from "@/components/play/LocalGame";
import { OnlineLobby } from "@/components/play/OnlineLobby";
import { TimeControlPicker } from "@/components/TimeControlPicker";
import type { Color, TimeControl } from "@/lib/chess-utils";
import { useSettings, type Settings } from "@/lib/settings";

type Mode = "computer" | "local" | "online";

export default function PlayPage() {
  const { settings, update } = useSettings();
  const [mode, setMode] = useState<Mode>("computer");
  const [tc, setTc] = useState<TimeControl | null>({ base: 600, inc: 0 });
  const [colorOverride, setColorOverride] = useState<Color | "random" | null>(null);
  const color: Color | "random" = colorOverride ?? "w";
  const [levelOverride, setLevelOverride] = useState<number | null>(null);
  const level = levelOverride ?? settings.computerDifficulty;
  const [presentationOverride, setPresentationOverride] = useState<Settings["localPresentationMode"] | null>(null);
  const localPresentationMode = presentationOverride ?? settings.localPresentationMode;
  const [config, setConfig] = useState<LocalConfig | null>(null);
  const [gameKey, setGameKey] = useState(0);

  if (config)
    return <LocalGame key={gameKey} config={config} onExit={() => setConfig(null)} />;

  const tabs: { id: Mode; label: string; icon: typeof Cpu; desc: string }[] = [
    { id: "computer", label: "vs Computer", icon: Cpu, desc: "Play Stockfish" },
    { id: "local", label: "Two players", icon: Users, desc: "Same device" },
    { id: "online", label: "Online", icon: Globe, desc: "Play a friend" },
  ];

  const start = () => {
    // Starting a new game replaces the setup form; do not retain its scrolled position.
    window.scrollTo({ top: 0, behavior: "instant" });
    const pc: Color = color === "random" ? (Math.random() < 0.5 ? "w" : "b") : color;
    setGameKey((k) => k + 1);
    setConfig({ mode: mode as "local" | "computer", tc, playerColor: mode === "local" ? "w" : pc, level, localPresentationMode });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-4 text-3xl font-extrabold tracking-tight">Play chess</h1>
      <div className="mb-5 grid grid-cols-3 gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setMode(t.id)}
            className={`card flex flex-col items-center gap-1 p-3 text-center transition-all sm:flex-row sm:justify-center sm:gap-3 sm:p-4 ${mode === t.id ? "!border-accent bg-accent/10" : "hover:bg-panel2"}`}
          >
            <t.icon size={22} className={mode === t.id ? "text-accent" : "text-muted"} />
            <span>
              <span className="block text-sm font-extrabold sm:text-base">{t.label}</span>
              <span className="hidden text-xs text-muted sm:block">{t.desc}</span>
            </span>
          </button>
        ))}
      </div>

      {mode === "online" ? (
        <OnlineLobby />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card space-y-4 p-5">
            <h3 className="text-lg font-extrabold">Time control</h3>
            <TimeControlPicker value={tc} onChange={setTc} allowUnlimited />
          </div>
          <div className="card space-y-5 p-5">
            {mode === "computer" && (
              <>
                <div>
                  <h3 className="mb-2 text-lg font-extrabold">Difficulty</h3>
                  <div className="grid gap-2">
                    {LEVELS.map((l) => (
                      <button key={l.id} onClick={() => setLevelOverride(l.id)} className={`btn !justify-between ${level === l.id ? "btn-primary" : "btn-secondary"}`}>
                        <span>{l.name}</span>
                        <span className="text-xs opacity-80">Stockfish · skill {l.skill} · {l.elo}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted">Strength labels are rough estimates. Every level is the real Stockfish engine.</p>
                </div>
                <div>
                  <h3 className="mb-2 text-lg font-extrabold">Play as</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {(["w", "random", "b"] as const).map((c) => (
                      <button key={c} onClick={() => setColorOverride(c)} className={`btn ${color === c ? "btn-primary" : "btn-secondary"}`}>
                        {c === "w" ? "White" : c === "b" ? "Black" : "Random"}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {mode === "local" && (
              <div>
                <h3 className="mb-2 text-lg font-extrabold">Board presentation</h3>
                <div className="grid gap-2">
                  {([
                    ["standard", "Standard", "Keep your preferred starting orientation; use manual flip if needed."],
                    ["auto-turn", "Automatic turn-based flip", "After each committed move, the side to move is shown at the bottom."],
                    ["two-sided", "Two-sided phone/tablet", "Black-facing controls at the top and White-facing controls at the bottom around one shared board."],
                  ] as const).map(([value, label, description]) => (
                    <button
                      key={value}
                      onClick={() => {
                        setPresentationOverride(value);
                        update({ localPresentationMode: value });
                      }}
                      aria-pressed={localPresentationMode === value}
                      className={`rounded-lg border p-3 text-left transition-colors ${localPresentationMode === value ? "border-accent bg-accent/10" : "border-line bg-panel2 hover:border-accent"}`}
                    >
                      <span className="block font-bold">{label}</span>
                      <span className="mt-1 block text-xs text-muted">{description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button className="btn btn-primary w-full !py-3 text-base" onClick={start}>Start game</button>
          </div>
        </div>
      )}
    </div>
  );
}
