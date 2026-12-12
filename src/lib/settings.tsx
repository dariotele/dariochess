"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { configureSound, playSound } from "./sound";
import { useAuth } from "./auth-context";
import { loadSettings, saveSettings, SETTINGS_STORAGE_KEY, LEGACY_SETTINGS_KEYS, type SettingsStorage } from "./settings-storage";
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from "./settings-model";

export { BOARD_THEMES, PIECE_SETS, PIECE_SET_ASSETS, PIECE_SET_FILTERS, PIECE_COLOR_THEMES, PIECE_COLOR_FILTERS, pieceAssetPath } from "./settings-model";
export type { BoardThemeKey, PieceSetKey, Settings } from "./settings-model";
export { DEFAULT_SETTINGS } from "./settings-model";

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const SettingsContext = createContext<Ctx | null>(null);

function browserStorage(): SettingsStorage {
  return {
    getItem(key) {
      try { return window.localStorage.getItem(key); } catch { return null; }
    },
    setItem(key, value) {
      try { window.localStorage.setItem(key, value); } catch { /* Storage can be unavailable in private contexts. */ }
    },
  };
}

function mergeSettings(current: Settings, patch: Partial<Settings>): Settings {
  return sanitizeSettings({
    ...current,
    ...patch,
    boardColors: { ...current.boardColors, ...patch.boardColors },
    soundEffects: { ...current.soundEffects, ...patch.soundEffects },
  });
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [syncReadyUser, setSyncReadyUser] = useState<string | null>(null);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const revisionRef = useRef(0);
  const activeUserRef = useRef<string | null>(null);
  const accountReadyUserRef = useRef<string | null>(null);

  // AuthProvider is deliberately the parent, so this context can hydrate account settings
  // after a cookie session is resolved without moving authentication into a hosted auth SDK.
  const auth = useAuth();

  useEffect(() => {
    const storage = browserStorage();
    const hasStoredPreferences = [SETTINGS_STORAGE_KEY, ...LEGACY_SETTINGS_KEYS].some((key) => storage.getItem(key) !== null);
    const loaded = loadSettings(storage);
    const initial = !hasStoredPreferences && window.matchMedia?.("(prefers-color-scheme: light)").matches
      ? { ...loaded.settings, theme: "light" as const }
      : loaded.settings;
    settingsRef.current = initial;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(initial);
    setHydrated(true);
  }, []);

  // Load a user's server copy after login. Existing local preferences are migrated to the
  // account only when that account has no saved settings; edits made during the request win.
  useEffect(() => {
    if (!hydrated || auth.loading) return;
    const userId = auth.user?.id ?? null;
    if (!userId) {
      activeUserRef.current = null;
      accountReadyUserRef.current = null;
      return;
    }
    if (activeUserRef.current === userId) return;
    activeUserRef.current = userId;
    accountReadyUserRef.current = null;
    const revisionAtStart = revisionRef.current;
    let cancelled = false;
    void api<{ settings: unknown | null }>("/api/settings")
      .then(({ settings: saved }) => {
        if (cancelled) return;
        if (saved && revisionRef.current === revisionAtStart) {
          const next = sanitizeSettings(saved);
          settingsRef.current = next;
          saveSettings(browserStorage(), next);
          setSettings(next);
        }
        // If the account has no row, or the user edited during the request, preserve the
        // current local copy and let the sync effect upload that newer revision.
        accountReadyUserRef.current = userId;
        setSyncReadyUser(userId);
      })
      .catch(() => {
        if (cancelled) return;
        // Local settings remain usable during a temporary API/database outage.
        accountReadyUserRef.current = userId;
        setSyncReadyUser(userId);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.loading, auth.user?.id, hydrated]);

  // Debounced account synchronization avoids sending a request for every drag of a slider.
  useEffect(() => {
    const userId = auth.user?.id ?? null;
    if (!hydrated || auth.loading || !userId || syncReadyUser !== userId || accountReadyUserRef.current !== userId) return;
    const timer = window.setTimeout(() => {
      void api("/api/settings", { method: "PUT", json: { settings } }).catch(() => {
        // Keep the local copy; the next preference edit or login retries synchronization.
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [auth.loading, auth.user?.id, hydrated, settings, syncReadyUser]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.compactInterface = String(settings.compactInterface);
    document.documentElement.dataset.highContrast = String(settings.highContrast);
    document.documentElement.dataset.reducedMotion = String(settings.reducedMotion);
    document.documentElement.dataset.largeControls = String(settings.largeControls);
    configureSound({
      sound: settings.sound,
      soundVolume: settings.soundVolume,
      soundTheme: settings.soundTheme,
      soundEffects: settings.soundEffects,
    });
  }, [settings]);

  // A single delegated handler covers app-wide buttons/links without adding sound calls to
  // every existing screen. Controls can opt out with data-silent-sound (e.g. sound previews).
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest("button, [role='button'], a[href], input[type='button'], input[type='submit']");
      if (!control || control.hasAttribute("disabled") || control.closest("[data-silent-sound='true']")) return;
      playSound("button", { eventId: `click-${Math.round(event.timeStamp)}` });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SETTINGS_STORAGE_KEY || !event.newValue) return;
      try {
        const next = sanitizeSettings(JSON.parse(event.newValue));
        revisionRef.current++;
        settingsRef.current = next;
        setSettings(next);
      } catch {
        // Ignore incomplete cross-tab writes.
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    const next = mergeSettings(settingsRef.current, patch);
    revisionRef.current++;
    settingsRef.current = next;
    saveSettings(browserStorage(), next);
    setSettings(next);
  }, []);

  const reset = useCallback(() => {
    const next = { ...DEFAULT_SETTINGS };
    revisionRef.current++;
    settingsRef.current = next;
    saveSettings(browserStorage(), next);
    setSettings(next);
  }, []);

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside SettingsProvider");
  return ctx;
}
