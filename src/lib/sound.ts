import type { Settings, SoundName, SoundTheme } from "./settings-model";

export type { SoundName } from "./settings-model";

type SoundConfiguration = Pick<Settings, "sound" | "soundVolume" | "soundTheme" | "soundEffects">;

interface ThemeVoice {
  pitch: number;
  wave: OscillatorType;
  noise: number;
  duration: number;
}

const THEME_VOICES: Record<SoundTheme, ThemeVoice> = {
  classic: { pitch: 1, wave: "triangle", noise: 1, duration: 1 },
  modern: { pitch: 1.13, wave: "sine", noise: 0.48, duration: 0.82 },
  soft: { pitch: 0.88, wave: "sine", noise: 0.3, duration: 1.25 },
  arcade: { pitch: 1.28, wave: "square", noise: 0.72, duration: 0.9 },
  minimal: { pitch: 0.96, wave: "triangle", noise: 0, duration: 0.62 },
};

let audio: AudioContext | null = null;
let output: DynamicsCompressorNode | null = null;
let soundInput: GainNode | null = null;
let configuration: SoundConfiguration = {
  sound: true,
  soundVolume: 0.65,
  soundTheme: "classic",
  soundEffects: {
    move: { enabled: true, volume: 0.85 }, capture: { enabled: true, volume: 0.85 }, check: { enabled: true, volume: 0.85 },
    mate: { enabled: true, volume: 0.85 }, castle: { enabled: true, volume: 0.85 }, promotion: { enabled: true, volume: 0.85 },
    start: { enabled: true, volume: 0.85 }, end: { enabled: true, volume: 0.85 }, illegal: { enabled: true, volume: 0.85 },
    draw: { enabled: true, volume: 0.85 }, resign: { enabled: true, volume: 0.85 }, button: { enabled: true, volume: 0.85 },
  },
};
const lastEventAt = new Map<string, number>();

export function configureSound(next: SoundConfiguration) {
  configuration = next;
}

function getAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audio) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    audio = new AC();
    // Shared headroom and peak control also protect against overlapping effects.
    const boost = audio.createGain();
    boost.gain.value = 2;
    output = audio.createDynamicsCompressor();
    output.threshold.value = -10;
    output.knee.value = 6;
    output.ratio.value = 12;
    output.attack.value = 0.003;
    output.release.value = 0.15;
    // The compressor alone can overshoot during the first few milliseconds of
    // a burst. A gently saturated, bounded final stage leaves additional
    // headroom when several effects start at once.
    const limiter = audio.createWaveShaper();
    const curve = new Float32Array(4097);
    const strength = 1.3;
    const scale = 0.85 / Math.tanh(strength);
    for (let i = 0; i < curve.length; i++) {
      const x = (2 * i) / (curve.length - 1) - 1;
      curve[i] = scale * Math.tanh(strength * x);
    }
    limiter.curve = curve;
    limiter.oversample = "2x";
    boost.connect(output).connect(limiter).connect(audio.destination);
    soundInput = boost;
  }
  if (audio.state === "suspended") void audio.resume();
  return audio;
}

function tone(c: AudioContext, freq: number, start: number, duration: number, wave: OscillatorType, gain: number, endFreq?: number) {
  const oscillator = c.createOscillator();
  const envelope = c.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(Math.max(30, freq), start);
  if (endFreq) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), start + duration);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), start + Math.min(0.012, duration / 3));
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(envelope).connect(soundInput ?? c.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

function noise(c: AudioContext, start: number, duration: number, gain: number, centerHz: number) {
  const length = Math.max(1, Math.floor(c.sampleRate * duration));
  const buffer = c.createBuffer(1, length, c.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = c.createBufferSource();
  source.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = centerHz;
  const envelope = c.createGain();
  envelope.gain.setValueAtTime(gain, start);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(envelope).connect(soundInput ?? c.destination);
  source.start(start);
}

function playPattern(c: AudioContext, name: SoundName, volume: number, theme: SoundTheme) {
  const voice = THEME_VOICES[theme];
  const now = c.currentTime;
  const d = voice.duration;
  const wave = voice.wave;
  const t = (hz: number, offset: number, seconds: number, gain: number, endHz?: number) =>
    tone(c, hz * voice.pitch, now + offset * d, seconds * d, wave, gain * volume, endHz ? endHz * voice.pitch : undefined);
  const n = (offset: number, seconds: number, gain: number, hz: number) => {
    if (voice.noise > 0) noise(c, now + offset * d, seconds * d, gain * volume * voice.noise, hz);
  };

  switch (name) {
    case "move":
      n(0, 0.055, 0.13, 900);
      t(190, 0, 0.075, 0.18, 130);
      break;
    case "capture":
      n(0, 0.09, 0.22, 1450);
      t(245, 0, 0.13, 0.22, 95);
      break;
    case "check":
      t(660, 0, 0.1, 0.17);
      t(880, 0.09, 0.13, 0.17);
      break;
    case "mate":
      n(0, 0.08, 0.12, 1000);
      t(440, 0.02, 0.16, 0.18);
      t(349, 0.18, 0.17, 0.2);
      t(262, 0.35, 0.32, 0.23);
      break;
    case "castle":
      n(0, 0.045, 0.08, 1050);
      t(392, 0, 0.095, 0.16);
      t(587, 0.1, 0.13, 0.18);
      break;
    case "promotion":
      t(392, 0, 0.11, 0.17);
      t(523, 0.08, 0.12, 0.18);
      t(659, 0.16, 0.18, 0.21);
      break;
    case "start":
      t(440, 0, 0.12, 0.16);
      t(660, 0.1, 0.17, 0.18);
      break;
    case "end":
      t(523, 0, 0.13, 0.16);
      t(392, 0.13, 0.14, 0.17);
      t(330, 0.27, 0.24, 0.19);
      break;
    case "illegal":
      t(140, 0, 0.13, 0.17, 105);
      break;
    case "draw":
      t(392, 0, 0.16, 0.17);
      t(392, 0.2, 0.16, 0.17);
      break;
    case "resign":
      t(494, 0, 0.13, 0.15);
      t(370, 0.12, 0.17, 0.17);
      t(247, 0.28, 0.26, 0.19);
      break;
    case "button":
      t(theme === "arcade" ? 880 : 720, 0, 0.035, 0.08);
      break;
  }
}

/**
 * Synthesizes original Web Audio sound effects; no third-party audio files or external
 * network resources are used. `preview` auditions a disabled effect without changing it.
 */
export function playSound(name: SoundName, options: { preview?: boolean; eventId?: string } = {}) {
  const { preview = false, eventId } = options;
  const effect = configuration.soundEffects[name];
  if (!preview && (!configuration.sound || !effect.enabled)) return;
  const volume = Math.max(0, Math.min(1, configuration.soundVolume * effect.volume));
  if (volume <= 0) return;

  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  const key = eventId ? `${name}:${eventId}` : `short:${name}`;
  const previous = lastEventAt.get(key);
  const windowMs = eventId ? 1800 : 48;
  if (!preview && previous !== undefined && now - previous < windowMs) return;
  lastEventAt.set(key, now);
  if (lastEventAt.size > 200) {
    for (const [k, t] of lastEventAt) if (now - t > 5000) lastEventAt.delete(k);
  }

  const c = getAudio();
  if (!c) return;
  playPattern(c, name, volume, configuration.soundTheme);
}

export function previewSound(name: SoundName) {
  playSound(name, { preview: true });
}

/** Choose one non-contradictory move sound; mate supersedes check, then move-specific effects. */
export function soundForMove(m: { captured?: string; san: string; promotion?: string; flags?: string }, over: boolean): SoundName {
  if (over && m.san.includes("#")) return "mate";
  if (m.san.includes("+") || m.san.includes("#")) return "check";
  if (m.promotion || m.san.includes("=")) return "promotion";
  if (m.san.startsWith("O-O")) return "castle";
  if (m.captured || m.san.includes("x") || m.flags?.includes("e")) return "capture";
  return "move";
}
