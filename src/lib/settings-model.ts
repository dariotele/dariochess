import { z } from "zod";

export const BOARD_THEMES = {
  classicBrown: { label: "Classic brown", light: "#f0d9b5", dark: "#b58863" },
  green: { label: "Green", light: "#eeeed2", dark: "#769656" },
  chesscom: { label: "Chess.com classic", light: "#eeeed2", dark: "#769656" },
  blue: { label: "Blue", light: "#dee3e6", dark: "#8ca2ad" },
  purple: { label: "Purple", light: "#efefef", dark: "#8877b7" },
  dark: { label: "Dark", light: "#777777", dark: "#252525" },
  minimalist: { label: "Minimalist", light: "#f2f2f2", dark: "#b8b8b8" },
  wooden: { label: "Wooden", light: "#e8c99b", dark: "#895b3c" },
  highContrast: { label: "High contrast", light: "#ffffff", dark: "#111111" },
  custom: { label: "Custom colors", light: "#f0d9b5", dark: "#b58863" },
} as const;
export type BoardThemeKey = keyof typeof BOARD_THEMES;

export const PIECE_SETS = {
  classic: "Classic",
  modern: "Modern",
  minimalist: "Minimalist",
  threeD: "3D-inspired",
  traditional: "Traditional",
  tournament: "Tournament",
  elegant: "Elegant",
} as const;
export type PieceSetKey = keyof typeof PIECE_SETS;

export const PIECE_COLOR_THEMES = {
  classic: "Classic ivory & charcoal",
  blueRed: "Blue & red",
  purpleGold: "Purple & gold",
  emerald: "Emerald & slate",
  monochrome: "Monochrome",
} as const;
export type PieceColorThemeKey = keyof typeof PIECE_COLOR_THEMES;
export const PIECE_COLOR_FILTERS: Record<PieceColorThemeKey, { w: string; b: string }> = {
  classic: { w: "none", b: "none" },
  blueRed: { w: "sepia(.25) saturate(2.8) hue-rotate(175deg) brightness(1.05)", b: "sepia(.35) saturate(4) hue-rotate(305deg) brightness(.92)" },
  purpleGold: { w: "sepia(.65) saturate(2.4) hue-rotate(235deg) brightness(1.05)", b: "sepia(.8) saturate(2.5) hue-rotate(5deg) brightness(1.08)" },
  emerald: { w: "sepia(.45) saturate(2.6) hue-rotate(85deg) brightness(1.02)", b: "sepia(.35) saturate(1.8) hue-rotate(175deg) brightness(.88)" },
  monochrome: { w: "grayscale(1) brightness(1.18)", b: "grayscale(1) brightness(.78)" },
};

/** Each choice resolves to its own complete, committed 12-piece SVG family. */
export const PIECE_SET_ASSETS: Record<PieceSetKey, string> = {
  classic: "cburnett",
  modern: "cardinal",
  minimalist: "alpha",
  threeD: "prism",
  traditional: "merida",
  tournament: "tournament",
  elegant: "ornate",
};

/** Optional presentation treatments complement the distinct scalable SVG artwork. */
export const PIECE_SET_FILTERS: Record<PieceSetKey, string> = {
  classic: "none",
  modern: "saturate(1.12)",
  minimalist: "contrast(1.06)",
  threeD: "drop-shadow(0 2px 1px rgba(0,0,0,.32))",
  traditional: "none",
  tournament: "contrast(1.12) saturate(.88)",
  elegant: "sepia(.12) contrast(1.04)",
};

export const SOUND_NAMES = [
  "move",
  "capture",
  "check",
  "mate",
  "castle",
  "promotion",
  "start",
  "end",
  "illegal",
  "draw",
  "resign",
  "button",
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];
export type SoundTheme = "classic" | "modern" | "soft" | "arcade" | "minimal";

const effectSettings = z.object({ enabled: z.boolean(), volume: z.number().min(0).max(1) });
const soundEffectsSchema = z.object({
  move: effectSettings,
  capture: effectSettings,
  check: effectSettings,
  mate: effectSettings,
  castle: effectSettings,
  promotion: effectSettings,
  start: effectSettings,
  end: effectSettings,
  illegal: effectSettings,
  draw: effectSettings,
  resign: effectSettings,
  button: effectSettings,
});
const boardColorsSchema = z.object({
  light: z.string().regex(/^#[\da-fA-F]{6}$/),
  dark: z.string().regex(/^#[\da-fA-F]{6}$/),
  background: z.string().regex(/^#[\da-fA-F]{6}$/),
  border: z.string().regex(/^#[\da-fA-F]{6}$/),
});

export const settingsSchema = z.object({
  theme: z.enum(["dark", "light"]),
  boardTheme: z.enum(["classicBrown", "green", "chesscom", "blue", "purple", "dark", "minimalist", "wooden", "highContrast", "custom"]),
  pieceSet: z.enum(["classic", "modern", "minimalist", "threeD", "traditional", "tournament", "elegant"]),
  pieceColorTheme: z.enum(["classic", "blueRed", "purpleGold", "emerald", "monochrome"]),
  annotationStyle: z.enum(["chesscom", "classic"]),
  sound: z.boolean(),
  soundVolume: z.number().min(0).max(1),
  soundTheme: z.enum(["classic", "modern", "soft", "arcade", "minimal"]),
  soundEffects: soundEffectsSchema,
  animations: z.boolean(),
  animationSpeed: z.number().int().min(60).max(1000),
  orientation: z.enum(["white", "black", "auto"]),
  coordinates: z.boolean(),
  highlightMoves: z.boolean(),
  boardColors: boardColorsSchema,
  boardSize: z.number().int().min(60).max(115),
  annotationArrowSize: z.number().int().min(50).max(150),
  boardBorder: z.boolean(),
  lastMoveHighlight: z.boolean(),
  selectedHighlight: z.boolean(),
  checkHighlight: z.boolean(),
  legalMoveStyle: z.enum(["dots", "rings", "glow"]),
  moveConfirmation: z.boolean(),
  autoPromotion: z.enum(["ask", "queen", "rook", "bishop", "knight"]),
  localPresentationMode: z.enum(["standard", "auto-turn", "two-sided"]),
  computerDifficulty: z.number().int().min(1).max(5),
  compactInterface: z.boolean(),
  highContrast: z.boolean(),
  reducedMotion: z.boolean(),
  clearIndicators: z.boolean(),
  largeControls: z.boolean(),
  screenReaderAnnouncements: z.boolean(),
});

export type Settings = z.infer<typeof settingsSchema>;
export const settingsUpdateSchema = z.object({ settings: settingsSchema });

const effects = (volume: number) => Object.fromEntries(SOUND_NAMES.map((name) => [name, { enabled: true, volume }])) as Settings["soundEffects"];

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  boardTheme: "green",
  pieceSet: "classic",
  pieceColorTheme: "classic",
  annotationStyle: "chesscom",
  sound: true,
  soundVolume: 0.65,
  soundTheme: "classic",
  soundEffects: effects(0.85),
  animations: true,
  animationSpeed: 180,
  orientation: "white",
  coordinates: true,
  highlightMoves: true,
  boardColors: { light: "#f0d9b5", dark: "#b58863", background: "#171614", border: "#3f3c38" },
  boardSize: 105,
  annotationArrowSize: 100,
  boardBorder: true,
  lastMoveHighlight: true,
  selectedHighlight: true,
  checkHighlight: true,
  legalMoveStyle: "dots",
  moveConfirmation: false,
  autoPromotion: "ask",
  localPresentationMode: "standard",
  computerDifficulty: 3,
  compactInterface: false,
  highContrast: false,
  reducedMotion: false,
  clearIndicators: false,
  largeControls: false,
  screenReaderAnnouncements: true,
};

function sanitizeBoardColors(value: unknown): Settings["boardColors"] {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const color = (key: keyof Settings["boardColors"]) => {
    const parsed = boardColorsSchema.shape[key].safeParse(raw[key]);
    return parsed.success ? parsed.data : DEFAULT_SETTINGS.boardColors[key];
  };
  return { light: color("light"), dark: color("dark"), background: color("background"), border: color("border") };
}

function sanitizeSoundEffects(value: unknown): Settings["soundEffects"] {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(SOUND_NAMES.map((name) => {
    const source = raw[name] && typeof raw[name] === "object" && !Array.isArray(raw[name]) ? raw[name] as Record<string, unknown> : {};
    const defaults = DEFAULT_SETTINGS.soundEffects[name];
    const enabled = z.boolean().safeParse(source.enabled);
    const volume = z.number().min(0).max(1).safeParse(source.volume);
    return [name, { enabled: enabled.success ? enabled.data : defaults.enabled, volume: volume.success ? volume.data : defaults.volume }];
  })) as Settings["soundEffects"];
}

/**
 * Reads old and current preference objects defensively. Unknown or malformed fields fall
 * back independently, so one corrupt value cannot discard the user's other preferences.
 */
export function sanitizeSettings(value: unknown): Settings {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const boardThemeAliases: Record<string, BoardThemeKey> = { brown: "classicBrown", gray: "minimalist" };
  const pieceAliases: Record<string, PieceSetKey> = {
    cburnett: "classic",
    cardinal: "modern",
    alpha: "minimalist",
    merida: "traditional",
  };
  const candidate: Record<string, unknown> = {
    ...raw,
    boardTheme: typeof raw.boardTheme === "string" ? boardThemeAliases[raw.boardTheme] ?? raw.boardTheme : raw.boardTheme,
    pieceSet: typeof raw.pieceSet === "string" ? pieceAliases[raw.pieceSet] ?? raw.pieceSet : raw.pieceSet,
    boardColors: sanitizeBoardColors(raw.boardColors),
    soundEffects: sanitizeSoundEffects(raw.soundEffects),
  };

  const result = { ...DEFAULT_SETTINGS } as Settings;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const parsed = settingsSchema.shape[key].safeParse(candidate[key]);
    if (parsed.success) (result as unknown as Record<string, unknown>)[key] = parsed.data;
  }
  return result;
}

export function pieceAssetPath(set: PieceSetKey, color: "w" | "b", piece: string): string {
  return `/pieces/${PIECE_SET_ASSETS[set]}/${color}${piece.toUpperCase()}.svg`;
}
