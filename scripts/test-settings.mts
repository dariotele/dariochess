import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { BOARD_THEMES, DEFAULT_SETTINGS, PIECE_SETS, PIECE_SET_ASSETS, PIECE_COLOR_THEMES, SOUND_NAMES, sanitizeSettings, settingsUpdateSchema } from "../src/lib/settings-model";
import { annotationColorsFromModifiers, DEFAULT_ANN_COLOR } from "../src/lib/annotations";
import { LEGACY_SETTINGS_KEYS, SETTINGS_STORAGE_KEY, loadSettings, saveSettings, type SettingsStorage } from "../src/lib/settings-storage";

let passed = 0;
function check(name: string, value: boolean) {
  assert.ok(value, name);
  passed++;
  console.log(`PASS  ${name}`);
}

class MemoryStorage implements SettingsStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const storage = new MemoryStorage();
storage.setItem(LEGACY_SETTINGS_KEYS[0], JSON.stringify({
  theme: "light",
  boardTheme: "brown",
  pieceSet: "cburnett",
  sound: false,
  coordinates: false,
  highlightMoves: false,
}));
const migrated = loadSettings(storage);
check("guest preferences load and migrate from the existing v1 localStorage key", migrated.migrated && migrated.settings.theme === "light");
check("legacy board/piece keys map to the new settings names", migrated.settings.boardTheme === "classicBrown" && migrated.settings.pieceSet === "classic");
check("legacy sound and coordinate preferences are preserved", !migrated.settings.sound && !migrated.settings.coordinates && !migrated.settings.highlightMoves);
check("migration writes a current settings record", storage.getItem(SETTINGS_STORAGE_KEY) !== null);

const partiallyInvalid = sanitizeSettings({ theme: "not-a-theme", coordinates: false, boardColors: { light: "red" } });
check("invalid local fields are sanitized independently", partiallyInvalid.theme === DEFAULT_SETTINGS.theme && !partiallyInvalid.coordinates && partiallyInvalid.boardColors.light === DEFAULT_SETTINGS.boardColors.light);
const partiallyInvalidNested = sanitizeSettings({
  boardColors: { light: "bad", dark: "#123456" },
  soundEffects: { move: { enabled: false, volume: 2 }, capture: { enabled: false, volume: 0.25 } },
});
check("nested board colors and sound fields recover independently", partiallyInvalidNested.boardColors.light === DEFAULT_SETTINGS.boardColors.light && partiallyInvalidNested.boardColors.dark === "#123456" && !partiallyInvalidNested.soundEffects.move.enabled && partiallyInvalidNested.soundEffects.move.volume === DEFAULT_SETTINGS.soundEffects.move.volume && !partiallyInvalidNested.soundEffects.capture.enabled && partiallyInvalidNested.soundEffects.capture.volume === 0.25);
saveSettings(storage, { ...migrated.settings, sound: true });
check("guest settings persist and reload", loadSettings(storage).settings.sound);

check("server settings API accepts the complete validated settings shape", settingsUpdateSchema.safeParse({ settings: DEFAULT_SETTINGS }).success);
check("server settings API rejects invalid volume and board colors", !settingsUpdateSchema.safeParse({ settings: { ...DEFAULT_SETTINGS, soundVolume: 2, boardColors: { ...DEFAULT_SETTINGS.boardColors, light: "invalid" } } }).success);
check("all nine built-in board palettes are present, including the Chess.com-inspired green preset", Object.keys(BOARD_THEMES).filter((key) => key !== "custom").length === 9);
check("custom colors are available as a separate board palette", BOARD_THEMES.custom.label === "Custom colors");
check("all seven requested piece-set choices are present", Object.keys(PIECE_SETS).length === 7);
check("five coordinated piece color themes are available", Object.keys(PIECE_COLOR_THEMES).length === 5);
check("Chess.com-style annotations are the default", DEFAULT_SETTINGS.annotationStyle === "chesscom");
check("the default annotation color is yellow", DEFAULT_ANN_COLOR === "yellow");
const noModifiers = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
const ctrl = { ...noModifiers, ctrlKey: true };
const alt = { ...noModifiers, altKey: true };
const shift = { ...noModifiers, shiftKey: true };
check("Chess.com mode defaults to a yellow arrow and red square", JSON.stringify(annotationColorsFromModifiers(noModifiers, "yellow", "chesscom")) === JSON.stringify({ arrow: "yellow", square: "red" }));
check("Ctrl draws a red arrow and yellow square", JSON.stringify(annotationColorsFromModifiers(ctrl, "yellow", "chesscom")) === JSON.stringify({ arrow: "red", square: "yellow" }));
check("Alt draws blue arrows and highlights", JSON.stringify(annotationColorsFromModifiers(alt, "yellow", "chesscom")) === JSON.stringify({ arrow: "blue", square: "blue" }));
check("Shift draws green arrows and highlights", JSON.stringify(annotationColorsFromModifiers(shift, "yellow", "chesscom")) === JSON.stringify({ arrow: "green", square: "green" }));
check("the board default is slightly larger than before", DEFAULT_SETTINGS.boardSize > 100);
check("arrow size defaults to 100%", DEFAULT_SETTINGS.annotationArrowSize === 100);
check("arrow size accepts the full 50% to 150% range", settingsUpdateSchema.safeParse({ settings: { ...DEFAULT_SETTINGS, annotationArrowSize: 50 } }).success && settingsUpdateSchema.safeParse({ settings: { ...DEFAULT_SETTINGS, annotationArrowSize: 150 } }).success);
check("arrow size rejects values outside 50% to 150%", !settingsUpdateSchema.safeParse({ settings: { ...DEFAULT_SETTINGS, annotationArrowSize: 49 } }).success && !settingsUpdateSchema.safeParse({ settings: { ...DEFAULT_SETTINGS, annotationArrowSize: 151 } }).success);
check("all seven choices use distinct, complete SVG families", new Set(Object.values(PIECE_SET_ASSETS)).size === 7);

const pieces = ["K", "Q", "R", "B", "N", "P"];
for (const set of Object.keys(PIECE_SETS) as (keyof typeof PIECE_SETS)[]) {
  for (const color of ["w", "b"]) {
    for (const piece of pieces) {
      check(`${set} has ${color}${piece} SVG`, existsSync(join(process.cwd(), "public", "pieces", PIECE_SET_ASSETS[set], `${color}${piece}.svg`)));
    }
  }
}
check("12 independent sound controls are declared", SOUND_NAMES.length === 12);

// Exercise every original Web Audio pattern with a lightweight browser-audio stub.
class FakeAudioContext {
  static latest: FakeAudioContext | null = null;
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  destination = {};
  oscillatorCount = 0;
  limiter: { curve: Float32Array | null; oversample: string; connect: (target: unknown) => unknown } | null = null;
  constructor() { FakeAudioContext.latest = this; }
  createOscillator() {
    this.oscillatorCount++;
    return { type: "sine", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (target: unknown) => target, start() {}, stop() {} };
  }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (target: unknown) => target }; }
  createDynamicsCompressor() { return { threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, connect: (target: unknown) => target }; }
  createWaveShaper() {
    this.limiter = { curve: null, oversample: "none", connect: (target: unknown) => target };
    return this.limiter;
  }
  createBuffer(_channels: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  createBufferSource() { return { buffer: null, connect: (target: unknown) => target, start() {} }; }
  createBiquadFilter() { return { type: "bandpass", frequency: { value: 0 }, connect: (target: unknown) => target }; }
  async resume() { this.state = "running"; }
}
Object.defineProperty(globalThis, "window", { value: { AudioContext: FakeAudioContext }, configurable: true });
const sound = await import("../src/lib/sound");
sound.configureSound(DEFAULT_SETTINGS);
for (const name of SOUND_NAMES) {
  const before = FakeAudioContext.latest?.oscillatorCount ?? 0;
  sound.previewSound(name);
  check(`sound synthesis runs for ${name}`, (FakeAudioContext.latest?.oscillatorCount ?? 0) > before);
}
const limiter = FakeAudioContext.latest?.limiter;
check("shared output has a bounded oversampled limiter", !!limiter?.curve && limiter.oversample === "2x" && Array.from(limiter.curve).every((sample) => Math.abs(sample) <= 0.851));
const beforeMuted = FakeAudioContext.latest?.oscillatorCount ?? 0;
sound.configureSound({ ...DEFAULT_SETTINGS, sound: false });
sound.playSound("move");
check("master switch mutes ordinary game effects", (FakeAudioContext.latest?.oscillatorCount ?? 0) === beforeMuted);
sound.previewSound("move");
check("preview works immediately while the master switch is off", (FakeAudioContext.latest?.oscillatorCount ?? 0) > beforeMuted);
sound.configureSound({ ...DEFAULT_SETTINGS, soundEffects: { ...DEFAULT_SETTINGS.soundEffects, capture: { enabled: false, volume: 1 } } });
const beforeDisabled = FakeAudioContext.latest?.oscillatorCount ?? 0;
sound.playSound("capture");
check("individual effect switches mute their own event", (FakeAudioContext.latest?.oscillatorCount ?? 0) === beforeDisabled);
sound.configureSound(DEFAULT_SETTINGS);
const beforeDedup = FakeAudioContext.latest?.oscillatorCount ?? 0;
sound.playSound("button", { eventId: "same-event" });
sound.playSound("button", { eventId: "same-event" });
check("duplicate sound events are suppressed", (FakeAudioContext.latest?.oscillatorCount ?? 0) === beforeDedup + 1);
check("move categories select one non-contradictory sound", sound.soundForMove({ san: "Qh4#" }, true) === "mate" && sound.soundForMove({ san: "O-O" }, false) === "castle" && sound.soundForMove({ san: "exd8=Q" }, false) === "promotion");

console.log(`\nSETTINGS AND SOUND TESTS PASSED (${passed} assertions)`);
