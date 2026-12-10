/** Synthesised sound effects (Web Audio) so no audio assets are needed. */
export type SoundName = "move" | "capture" | "check" | "mate" | "start" | "end" | "illegal";

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(v: boolean) {
  enabled = v;
}

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, gain: number, endFreq?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noise(c: AudioContext, start: number, dur: number, gain: number, freq: number) {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(start);
}

export function playSound(name: SoundName) {
  if (!enabled) return;
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;
  switch (name) {
    case "move":
      noise(c, t, 0.06, 0.9, 900);
      tone(c, 180, t, 0.07, "triangle", 0.25, 110);
      break;
    case "capture":
      noise(c, t, 0.11, 1.4, 1400);
      tone(c, 220, t, 0.12, "triangle", 0.35, 90);
      break;
    case "check":
      noise(c, t, 0.06, 0.8, 900);
      tone(c, 660, t, 0.12, "square", 0.08);
      tone(c, 880, t + 0.09, 0.15, "square", 0.08);
      break;
    case "mate":
      noise(c, t, 0.1, 1, 1000);
      tone(c, 392, t + 0.02, 0.18, "sawtooth", 0.1);
      tone(c, 330, t + 0.18, 0.18, "sawtooth", 0.1);
      tone(c, 262, t + 0.34, 0.4, "sawtooth", 0.12);
      break;
    case "start":
      tone(c, 440, t, 0.12, "sine", 0.18);
      tone(c, 660, t + 0.1, 0.18, "sine", 0.18);
      break;
    case "end":
      tone(c, 523, t, 0.15, "sine", 0.18);
      tone(c, 392, t + 0.14, 0.15, "sine", 0.18);
      tone(c, 330, t + 0.28, 0.3, "sine", 0.18);
      break;
    case "illegal":
      tone(c, 140, t, 0.12, "square", 0.08);
      break;
  }
}

export function soundForMove(m: { captured?: string; san: string }, over: boolean): SoundName {
  if (over && m.san.includes("#")) return "mate";
  if (m.san.includes("+") || m.san.includes("#")) return "check";
  return m.captured || m.san.includes("x") ? "capture" : "move";
}
