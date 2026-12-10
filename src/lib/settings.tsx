"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setSoundEnabled } from "./sound";

export const BOARD_THEMES = {
  green: { label: "Tournament Green", light: "#eeeed2", dark: "#769656" },
  brown: { label: "Classic Wood", light: "#f0d9b5", dark: "#b58863" },
  blue: { label: "Ocean Blue", light: "#dee3e6", dark: "#8ca2ad" },
  purple: { label: "Royal Purple", light: "#efefef", dark: "#8877b7" },
  gray: { label: "Slate", light: "#d9d9d9", dark: "#7a7a7a" },
} as const;
export type BoardThemeKey = keyof typeof BOARD_THEMES;

export const PIECE_SETS = {
  cburnett: "Classic (Cburnett)",
  merida: "Merida",
  alpha: "Alpha",
  cardinal: "Cardinal",
} as const;
export type PieceSetKey = keyof typeof PIECE_SETS;

export interface Settings {
  theme: "dark" | "light";
  boardTheme: BoardThemeKey;
  pieceSet: PieceSetKey;
  sound: boolean;
  animations: boolean;
  orientation: "white" | "black" | "auto";
  coordinates: boolean;
  highlightMoves: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  boardTheme: "green",
  pieceSet: "cburnett",
  sound: true,
  animations: true,
  orientation: "white",
  coordinates: true,
  highlightMoves: true,
};

const KEY = "gambit.settings.v1";

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
      else if (window.matchMedia?.("(prefers-color-scheme: light)").matches)
        setSettings((s) => ({ ...s, theme: "light" }));
    } catch {
      /* ignore corrupt storage */
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    setSoundEnabled(settings.sound);
  }, [settings.theme, settings.sound]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* storage may be unavailable */
      }
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside SettingsProvider");
  return ctx;
}
