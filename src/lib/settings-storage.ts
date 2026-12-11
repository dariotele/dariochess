import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from "./settings-model";

export const SETTINGS_STORAGE_KEY = "gambit.settings.v2";
export const LEGACY_SETTINGS_KEYS = ["gambit.settings.v1"] as const;

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LoadedSettings {
  settings: Settings;
  migrated: boolean;
}

export function loadSettings(storage: SettingsStorage): LoadedSettings {
  for (const key of [SETTINGS_STORAGE_KEY, ...LEGACY_SETTINGS_KEYS]) {
    try {
      const raw = storage.getItem(key);
      if (raw === null) continue;
      const settings = sanitizeSettings(JSON.parse(raw));
      const migrated = key !== SETTINGS_STORAGE_KEY;
      if (migrated) saveSettings(storage, settings);
      return { settings, migrated };
    } catch {
      // A malformed old preference should not prevent startup or erase a later valid key.
    }
  }
  return { settings: DEFAULT_SETTINGS, migrated: false };
}

export function saveSettings(storage: SettingsStorage, settings: Settings): void {
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage may be disabled, full, or unavailable in a private context.
  }
}
