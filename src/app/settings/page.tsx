"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Board } from "@/components/Board";
import {
  BOARD_THEMES,
  PIECE_SETS,
  PIECE_SET_FILTERS,
  PIECE_COLOR_THEMES,
  PIECE_COLOR_FILTERS,
  pieceAssetPath,
  useSettings,
  type BoardThemeKey,
  type PieceSetKey,
} from "@/lib/settings";
import { previewSound } from "@/lib/sound";
import { SOUND_NAMES, type Settings, type SoundName } from "@/lib/settings-model";

const DEMO = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";

type Category = "general" | "board" | "pieces" | "sounds" | "gameplay" | "accessibility";
const CATEGORIES: { id: Category; label: string; description: string }[] = [
  { id: "general", label: "General", description: "Appearance and interface preferences" },
  { id: "board", label: "Board", description: "Colors, size, coordinates and move indicators" },
  { id: "pieces", label: "Pieces", description: "Piece families and the live board preview" },
  { id: "sounds", label: "Sounds", description: "Themes, volume and individual effects" },
  { id: "gameplay", label: "Gameplay", description: "Move assistance, local games and computer play" },
  { id: "accessibility", label: "Accessibility", description: "Motion, contrast, readable indicators and controls" },
];

const CATEGORY_SEARCH_TEXT: Record<Category, string> = {
  general: "interface theme dark light preferred orientation white black default viewpoint computer online games local presentation compact interface spacing controls",
  board: "board theme palettes custom colors light dark background border board size scale coordinates file rank last-move selected-square check legal-move indicators dots rings glow piece animation duration speed Chess.com arrows yellow red square highlights annotation colors arrow size thickness scale",
  pieces: "piece set classic modern minimalist 3d-inspired traditional tournament elegant six chess pieces white black families live piece preview colors blue red purple gold emerald monochrome",
  sounds: "master sound master volume overall output sound theme classic modern soft arcade minimal individual effects move capture check checkmate castling promotion game start game end illegal move draw resignation button interaction enabled volume preview",
  gameplay: "move confirmation promotion choice ask queen rook bishop knight local 2 player presentation standard automatic turn-based flip two-sided phone tablet computer difficulty stockfish legal-move hints move animation",
  accessibility: "high contrast reduced motion clear move indicators large controls screen-reader announcements",
};

const SOUND_LABELS: Record<SoundName, string> = {
  move: "Normal move",
  capture: "Capture",
  check: "Check",
  mate: "Checkmate",
  castle: "Castling",
  promotion: "Promotion",
  start: "Game start",
  end: "Game end",
  illegal: "Illegal move",
  draw: "Draw",
  resign: "Resignation",
  button: "Button interaction",
};

const CATEGORY_DEFAULTS: Record<Category, Partial<Settings>> = {
  general: {
    theme: "dark",
    orientation: "white",
    compactInterface: false,
  },
  board: {
    boardTheme: "green",
    boardColors: { light: "#f0d9b5", dark: "#b58863", background: "#171614", border: "#3f3c38" },
    boardSize: 105,
    annotationArrowSize: 100,
    annotationStyle: "chesscom",
    boardBorder: true,
    coordinates: true,
    highlightMoves: true,
    lastMoveHighlight: true,
    selectedHighlight: true,
    checkHighlight: true,
    legalMoveStyle: "dots",
    animations: true,
    animationSpeed: 180,
  },
  pieces: { pieceSet: "classic", pieceColorTheme: "classic" },
  sounds: {
    sound: true,
    soundVolume: 0.65,
    soundTheme: "classic",
    soundEffects: {
      move: { enabled: true, volume: 0.85 }, capture: { enabled: true, volume: 0.85 }, check: { enabled: true, volume: 0.85 },
      mate: { enabled: true, volume: 0.85 }, castle: { enabled: true, volume: 0.85 }, promotion: { enabled: true, volume: 0.85 },
      start: { enabled: true, volume: 0.85 }, end: { enabled: true, volume: 0.85 }, illegal: { enabled: true, volume: 0.85 },
      draw: { enabled: true, volume: 0.85 }, resign: { enabled: true, volume: 0.85 }, button: { enabled: true, volume: 0.85 },
    },
  },
  gameplay: {
    moveConfirmation: false,
    autoPromotion: "ask",
    localPresentationMode: "standard",
    computerDifficulty: 3,
    highlightMoves: true,
    animations: true,
    animationSpeed: 180,
  },
  accessibility: {
    highContrast: false,
    reducedMotion: false,
    clearIndicators: false,
    largeControls: false,
    screenReaderAnnouncements: true,
  },
};

function SettingItem({ label, description, query, children }: { label: string; description: string; query: string; children: ReactNode }) {
  const matches = !query || `${label} ${description}`.toLowerCase().includes(query.toLowerCase());
  if (!matches) return null;
  return (
    <div className="flex flex-col gap-3 border-b border-line py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 sm:max-w-[58%]">
        <div className="font-semibold">{label}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
      </div>
      <div className="w-full sm:w-auto sm:min-w-[220px]">{children}</div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <input
      type="checkbox"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className="h-5 w-5 cursor-pointer accent-[var(--accent)]"
    />
  );
}

function SelectControl({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <select aria-label={label} className="input !py-2" value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

function RangeControl({ label, value, min, max, step = 1, suffix = "", onChange }: {
  label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        className="w-full accent-[var(--accent)]"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output className="w-16 shrink-0 text-right text-xs tabular-nums text-muted">{value}{suffix}</output>
    </div>
  );
}

export default function SettingsPage() {
  const { settings, update, reset } = useSettings();
  const [category, setCategory] = useState<Category>("general");
  const [search, setSearch] = useState("");
  const query = search.trim();
  const boardThemeKeys = Object.keys(BOARD_THEMES) as BoardThemeKey[];
  const pieceSetKeys = Object.keys(PIECE_SETS) as PieceSetKey[];

  const visibleCategories = useMemo(() => {
    if (!query) return CATEGORIES.filter((item) => item.id === category);
    const needle = query.toLowerCase();
    return CATEGORIES.filter((item) => `${item.label} ${item.description} ${CATEGORY_SEARCH_TEXT[item.id]}`.toLowerCase().includes(needle));
  }, [category, query]);

  const resetCategory = () => update(CATEGORY_DEFAULTS[category]);
  const updateSoundEffect = (name: SoundName, patch: Partial<Settings["soundEffects"][SoundName]>) => {
    update({ soundEffects: { ...settings.soundEffects, [name]: { ...settings.soundEffects[name], ...patch } } });
  };
  const setBoardColor = (name: keyof Settings["boardColors"], value: string) => {
    update({ boardTheme: "custom", boardColors: { ...settings.boardColors, [name]: value } });
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Settings</h1>
          <p className="mt-1 text-sm text-muted">Personalize the board, pieces, sound and gameplay. Changes apply immediately.</p>
        </div>
        <button className="btn btn-secondary" onClick={reset}>Reset all</button>
      </div>

      <label className="mb-4 block">
        <span className="sr-only">Search settings</span>
        <input className="input" type="search" placeholder="Search settings…" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(260px,320px)]">
        <nav className="card flex gap-2 overflow-x-auto p-2 lg:flex-col" aria-label="Settings categories">
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              onClick={() => { setCategory(item.id); setSearch(""); }}
              aria-current={!query && category === item.id ? "page" : undefined}
              className={`min-w-max rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors lg:min-w-0 ${!query && category === item.id ? "bg-accent/15 text-accent" : "text-muted hover:bg-panel2 hover:text-fg"}`}
            >
              <span className="block">{item.label}</span>
              <span className="hidden text-xs font-normal lg:block">{item.description}</span>
            </button>
          ))}
        </nav>

        <div className="space-y-4">
          {visibleCategories.map((item) => (
            <section key={item.id} className="card p-4 sm:p-5">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-xl font-extrabold">{item.label}</h2>
                  <p className="text-sm text-muted">{item.description}</p>
                </div>
                {!query && item.id === category && <button className="btn btn-secondary !min-h-9 !px-3 text-xs" onClick={resetCategory}>Reset category</button>}
              </div>

              {item.id === "general" && (
                <>
                  <SettingItem label="Interface theme" description="Choose a light or dark application theme." query={query}>
                    <div className="grid grid-cols-2 gap-2">
                      {(["dark", "light"] as const).map((theme) => (
                        <button key={theme} onClick={() => update({ theme })} className={`btn ${settings.theme === theme ? "btn-primary" : "btn-secondary"}`}>
                          {theme === "dark" ? "🌙 Dark" : "☀️ Light"}
                        </button>
                      ))}
                    </div>
                  </SettingItem>
                  <SettingItem label="Preferred orientation" description="Sets the default viewpoint for online games and Standard local play. Computer games follow your selected color; the other Local 2 Player modes control their own orientation." query={query}>
                    <SelectControl label="Preferred orientation" value={settings.orientation} onChange={(value) => update({ orientation: value as Settings["orientation"] })} options={[{ value: "white", label: "White at bottom" }, { value: "black", label: "Black at bottom" }, { value: "auto", label: "Choose my side" }]} />
                  </SettingItem>
                  <SettingItem label="Compact interface" description="Tighten page spacing while keeping controls usable." query={query}>
                    <Toggle label="Compact interface" checked={settings.compactInterface} onChange={(compactInterface) => update({ compactInterface })} />
                  </SettingItem>
                </>
              )}

              {item.id === "board" && (
                <>
                  <SettingItem label="Board theme" description="Eight built-in palettes plus a custom color scheme." query={query}>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {boardThemeKeys.map((key) => (
                        <button
                          key={key}
                          onClick={() => update({ boardTheme: key })}
                          aria-pressed={settings.boardTheme === key}
                          className={`flex items-center gap-2 rounded-lg border p-2 text-left text-xs font-bold ${settings.boardTheme === key ? "border-accent bg-accent/10" : "border-line"}`}
                        >
                          <span className="grid grid-cols-2 overflow-hidden rounded">
                            <span className="h-4 w-4" style={{ background: BOARD_THEMES[key].light }} />
                            <span className="h-4 w-4" style={{ background: BOARD_THEMES[key].dark }} />
                            <span className="h-4 w-4" style={{ background: BOARD_THEMES[key].dark }} />
                            <span className="h-4 w-4" style={{ background: BOARD_THEMES[key].light }} />
                          </span>
                          {BOARD_THEMES[key].label}
                        </button>
                      ))}
                    </div>
                  </SettingItem>
                  <SettingItem label="Custom board colors" description="Editing a color switches the live board to the Custom palette." query={query}>
                    <div className="grid grid-cols-2 gap-2">
                      {(["light", "dark", "background", "border"] as const).map((name) => (
                        <label key={name} className="flex items-center justify-between gap-2 rounded-lg bg-panel2 px-2 py-1.5 text-xs capitalize">
                          {name}
                          <input aria-label={`${name} board color`} type="color" value={settings.boardColors[name]} onChange={(event) => setBoardColor(name, event.target.value)} className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent p-0" />
                        </label>
                      ))}
                    </div>
                  </SettingItem>
                  <SettingItem label="Annotation colors" description="Chess.com mode draws a yellow arrow and red square highlight by default. The arrow appears only after you release right-click. Ctrl, Alt and Shift select other colors." query={query}>
                    <SelectControl label="Annotation color mode" value={settings.annotationStyle} onChange={(value) => update({ annotationStyle: value as Settings["annotationStyle"] })} options={[{ value: "chesscom", label: "Chess.com colors (default)" }, { value: "classic", label: "Classic selected-color mode" }]} />
                  </SettingItem>
                  <SettingItem label="Arrow size" description="Adjust the size of drawn and review arrows. 100% is the standard size." query={query}>
                    <RangeControl label="Arrow size" value={settings.annotationArrowSize} min={50} max={150} step={5} suffix="%" onChange={(annotationArrowSize) => update({ annotationArrowSize })} />
                  </SettingItem>
                  <SettingItem label="Board size" description="The board now starts slightly larger; increase it further when your screen has room." query={query}>
                    <RangeControl label="Board size" value={settings.boardSize} min={60} max={115} step={5} suffix="%" onChange={(boardSize) => update({ boardSize })} />
                  </SettingItem>
                  <SettingItem label="Board border" description="Show the selected border color around the board." query={query}>
                    <Toggle label="Board border" checked={settings.boardBorder} onChange={(boardBorder) => update({ boardBorder })} />
                  </SettingItem>
                  <SettingItem label="Coordinates" description="Show file and rank labels on the outer edges." query={query}>
                    <Toggle label="Coordinates" checked={settings.coordinates} onChange={(coordinates) => update({ coordinates })} />
                  </SettingItem>
                  <SettingItem label="Last-move highlight" description="Mark the origin and destination of the latest move." query={query}>
                    <Toggle label="Last-move highlight" checked={settings.lastMoveHighlight} onChange={(lastMoveHighlight) => update({ lastMoveHighlight })} />
                  </SettingItem>
                  <SettingItem label="Selected-square highlight" description="Emphasize the selected piece's square." query={query}>
                    <Toggle label="Selected-square highlight" checked={settings.selectedHighlight} onChange={(selectedHighlight) => update({ selectedHighlight })} />
                  </SettingItem>
                  <SettingItem label="Check highlight" description="Highlight the king in check." query={query}>
                    <Toggle label="Check highlight" checked={settings.checkHighlight} onChange={(checkHighlight) => update({ checkHighlight })} />
                  </SettingItem>
                  <SettingItem label="Legal-move indicators" description="Show legal destinations for the selected piece." query={query}>
                    <div className="flex items-center justify-between gap-3">
                      <Toggle label="Legal-move indicators" checked={settings.highlightMoves} onChange={(highlightMoves) => update({ highlightMoves })} />
                      <SelectControl label="Legal-move indicator style" value={settings.legalMoveStyle} onChange={(value) => update({ legalMoveStyle: value as Settings["legalMoveStyle"] })} options={[{ value: "dots", label: "Dots" }, { value: "rings", label: "Rings" }, { value: "glow", label: "Glow" }]} />
                    </div>
                  </SettingItem>
                  <SettingItem label="Piece animation" description="Adjust movement animation timing or disable it." query={query}>
                    <div className="space-y-2">
                      <Toggle label="Piece animation" checked={settings.animations} onChange={(animations) => update({ animations })} />
                      <RangeControl label="Animation duration" value={settings.animationSpeed} min={60} max={1000} step={20} suffix=" ms" onChange={(animationSpeed) => update({ animationSpeed })} />
                    </div>
                  </SettingItem>
                </>
              )}

              {item.id === "pieces" && (
                <>
                  <SettingItem label="Piece set" description="Seven complete white-and-black families. Every set contains all six chess pieces and scales with the board." query={query}>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {pieceSetKeys.map((key) => (
                        <button key={key} onClick={() => update({ pieceSet: key })} aria-pressed={settings.pieceSet === key} className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs font-bold ${settings.pieceSet === key ? "border-accent bg-accent/10" : "border-line"}`}>
                          <span className="flex h-11 items-center justify-center">
                            {(["K", "Q", "N"] as const).map((piece) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img key={piece} src={pieceAssetPath(key, "w", piece)} alt="" className="h-10 w-8" style={{ filter: `${PIECE_SET_FILTERS[key]} ${PIECE_COLOR_FILTERS[settings.pieceColorTheme].w}` }} />
                            ))}
                          </span>
                          {PIECE_SETS[key]}
                        </button>
                      ))}
                    </div>
                  </SettingItem>
                  <SettingItem label="Piece colors" description="Keep the original colors or tint both sides with coordinated color palettes." query={query}>
                    <SelectControl label="Piece color theme" value={settings.pieceColorTheme} onChange={(value) => update({ pieceColorTheme: value as Settings["pieceColorTheme"] })} options={Object.entries(PIECE_COLOR_THEMES).map(([value, label]) => ({ value, label }))} />
                  </SettingItem>
                  <SettingItem label="Live piece preview" description="The board preview uses the selected set, piece colors and all six piece types." query={query}>
                    <div className="grid grid-cols-6 gap-1 rounded-lg bg-panel2 p-2">
                      {(["K", "Q", "R", "B", "N", "P"] as const).map((piece) => (
                        <div key={piece} className="flex flex-col items-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={pieceAssetPath(settings.pieceSet, "w", piece)} alt={`White ${piece}`} className="h-8 w-8" style={{ filter: `${PIECE_SET_FILTERS[settings.pieceSet]} ${PIECE_COLOR_FILTERS[settings.pieceColorTheme].w}` }} />
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={pieceAssetPath(settings.pieceSet, "b", piece)} alt={`Black ${piece}`} className="h-8 w-8" style={{ filter: `${PIECE_SET_FILTERS[settings.pieceSet]} ${PIECE_COLOR_FILTERS[settings.pieceColorTheme].b}` }} />
                        </div>
                      ))}
                    </div>
                  </SettingItem>
                </>
              )}

              {item.id === "sounds" && (
                <>
                  <SettingItem label="Master sound" description="Turn every sound effect on or off." query={query}>
                    <Toggle label="Master sound" checked={settings.sound} onChange={(sound) => update({ sound })} />
                  </SettingItem>
                  <SettingItem label="Master volume" description="Overall output level, multiplied by each sound's own volume." query={query}>
                    <RangeControl label="Master volume" value={Math.round(settings.soundVolume * 100)} min={0} max={100} suffix="%" onChange={(v) => update({ soundVolume: v / 100 })} />
                  </SettingItem>
                  <SettingItem label="Sound theme" description="Original synthesized tones; no external audio files or network access." query={query}>
                    <SelectControl label="Sound theme" value={settings.soundTheme} onChange={(value) => update({ soundTheme: value as Settings["soundTheme"] })} options={[{ value: "classic", label: "Classic" }, { value: "modern", label: "Modern" }, { value: "soft", label: "Soft" }, { value: "arcade", label: "Arcade" }, { value: "minimal", label: "Minimal" }]} />
                  </SettingItem>
                  <div className="pt-2">
                    <h3 className="mb-1 font-bold">Individual sound effects</h3>
                    <p className="mb-2 text-xs text-muted">Toggle or preview each effect. Disabled effects can still be auditioned with Preview.</p>
                    {SOUND_NAMES.map((name) => (
                      <SettingItem key={name} label={SOUND_LABELS[name]} description="Enable this effect and set its individual level." query={query}>
                        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                          <Toggle label={SOUND_LABELS[name]} checked={settings.soundEffects[name].enabled} onChange={(enabled) => updateSoundEffect(name, { enabled })} />
                          <RangeControl label={`${SOUND_LABELS[name]} volume`} value={Math.round(settings.soundEffects[name].volume * 100)} min={0} max={100} suffix="%" onChange={(v) => updateSoundEffect(name, { volume: v / 100 })} />
                          <button className="btn btn-secondary !min-h-9 !px-2 text-xs" data-silent-sound="true" onClick={() => previewSound(name)}>Preview</button>
                        </div>
                      </SettingItem>
                    ))}
                  </div>
                </>
              )}

              {item.id === "gameplay" && (
                <>
                  <SettingItem label="Move confirmation" description="Show a confirm/cancel prompt before sending a legal move." query={query}>
                    <Toggle label="Move confirmation" checked={settings.moveConfirmation} onChange={(moveConfirmation) => update({ moveConfirmation })} />
                  </SettingItem>
                  <SettingItem label="Promotion choice" description="Ask every time or promote automatically to a selected piece." query={query}>
                    <SelectControl label="Automatic promotion" value={settings.autoPromotion} onChange={(value) => update({ autoPromotion: value as Settings["autoPromotion"] })} options={[{ value: "ask", label: "Ask each time" }, { value: "queen", label: "Always queen" }, { value: "rook", label: "Always rook" }, { value: "bishop", label: "Always bishop" }, { value: "knight", label: "Always knight" }]} />
                  </SettingItem>
                  <SettingItem label="Local 2 Player presentation" description="Applies only to Local 2 Player. Standard is the default; online and computer boards are unchanged." query={query}>
                    <SelectControl label="Local 2 Player presentation" value={settings.localPresentationMode} onChange={(value) => update({ localPresentationMode: value as Settings["localPresentationMode"] })} options={[{ value: "standard", label: "Standard" }, { value: "auto-turn", label: "Automatic turn-based flip" }, { value: "two-sided", label: "Two-sided phone/tablet" }]} />
                  </SettingItem>
                  <SettingItem label="Default computer difficulty" description="Preselect this Stockfish level on the Play screen. The level can still be changed before a game." query={query}>
                    <SelectControl label="Default computer difficulty" value={String(settings.computerDifficulty)} onChange={(value) => update({ computerDifficulty: Number(value) })} options={[{ value: "1", label: "Beginner" }, { value: "2", label: "Easy" }, { value: "3", label: "Medium" }, { value: "4", label: "Hard" }, { value: "5", label: "Expert" }]} />
                  </SettingItem>
                  <SettingItem label="Legal-move hints" description="Show legal destination markers while selecting a piece." query={query}>
                    <Toggle label="Legal-move hints" checked={settings.highlightMoves} onChange={(highlightMoves) => update({ highlightMoves })} />
                  </SettingItem>
                  <SettingItem label="Move animation" description="Use animated piece movement. Speed is configured under Board." query={query}>
                    <Toggle label="Move animation" checked={settings.animations} onChange={(animations) => update({ animations })} />
                  </SettingItem>
                </>
              )}

              {item.id === "accessibility" && (
                <>
                  <SettingItem label="High contrast" description="Use high-contrast board squares, stronger focus outlines and clearer UI borders." query={query}>
                    <Toggle label="High contrast" checked={settings.highContrast} onChange={(highContrast) => update({ highContrast })} />
                  </SettingItem>
                  <SettingItem label="Reduced motion" description="Reduce animations and transitions throughout the interface." query={query}>
                    <Toggle label="Reduced motion" checked={settings.reducedMotion} onChange={(reducedMotion) => update({ reducedMotion })} />
                  </SettingItem>
                  <SettingItem label="Clear move indicators" description="Use high-visibility legal move markers." query={query}>
                    <Toggle label="Clear move indicators" checked={settings.clearIndicators} onChange={(clearIndicators) => update({ clearIndicators })} />
                  </SettingItem>
                  <SettingItem label="Large controls" description="Increase the touch target height for buttons." query={query}>
                    <Toggle label="Large controls" checked={settings.largeControls} onChange={(largeControls) => update({ largeControls })} />
                  </SettingItem>
                  <SettingItem label="Screen-reader announcements" description="Announce the side to move and latest move on the chess board." query={query}>
                    <Toggle label="Screen-reader announcements" checked={settings.screenReaderAnnouncements} onChange={(screenReaderAnnouncements) => update({ screenReaderAnnouncements })} />
                  </SettingItem>
                </>
              )}
            </section>
          ))}
          {query && visibleCategories.length === 0 && (
            <p className="card p-5 text-sm text-muted">No settings matched “{query}”. Try a shorter or different search.</p>
          )}
        </div>

        <aside className="space-y-2 lg:sticky lg:top-20 lg:self-start">
          <div className="text-sm font-bold text-muted">Live board preview</div>
          <div className="card p-3">
            <Board fen={DEMO} orientation={settings.orientation === "black" ? "b" : "w"} movable={null} lastMove={{ from: "d1", to: "h5" }} animate={false} annotations={false} />
          </div>
          <p className="text-xs text-muted">The selected theme, piece family, coordinates and highlights are shown here.</p>
        </aside>
      </div>
    </div>
  );
}
