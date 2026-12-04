// Chachou's voice: a tiny WebAudio synth for cute babble (one chirp per syllable, like a
// little creature talking) and soft pitter-patter footsteps. Shared by the 3D mascot and the chat.
// Browsers only allow sound after a user gesture, so the context is created on the first one.

let audio: AudioContext | null = null;
let armed = false;

function context() {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  if (!audio) audio = new AudioContext();
  if (audio.state === "suspended") void audio.resume();
  return audio.state === "running" ? audio : null;
}

/** Call once on the client: unlocks audio on the visitor's first click, tap or key press. */
export function armVoice() {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const unlock = () => { context(); };
  ["pointerdown", "keydown"].forEach((type) => window.addEventListener(type, unlock, { once: true, capture: true }));
}

function chirp(ctx: AudioContext, at: number, from: number, to: number, length: number, volume: number, type: OscillatorType = "triangle") {
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + .012);
  gain.gain.exponentialRampToValueAtTime(.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at); osc.stop(at + length + .02);
}

let babbleUntil = 0;

/** Cute babble for a line of text: a chirp per syllable, rising at the end of questions and exclamations. */
export function babble(text: string, { pitch = 1, max = 16 } = {}) {
  const ctx = context(); if (!ctx) return;
  const now = Math.max(ctx.currentTime, babbleUntil); // don't talk over itself
  const syllables = Math.max(2, Math.min(max, Math.round((text.match(/[aeiouyàâéèêëîïôûü]+/gi)?.length ?? text.length / 3))));
  const lively = /[!?]\s*$/.test(text.trim());
  let t = now;
  for (let i = 0; i < syllables; i++) {
    const last = i === syllables - 1;
    const base = (560 + Math.random() * 380) * pitch * (last && lively ? 1.3 : 1);
    const length = .055 + Math.random() * .04;
    chirp(ctx, t, base, base * (last && lively ? 1.6 : .85 + Math.random() * .4), length, .045);
    t += length + .018 + Math.random() * .03;
  }
  babbleUntil = t;
}

/** A happy two-note "hm-hm!", e.g. when hovered or clicked. */
export function giggle() {
  const ctx = context(); if (!ctx) return;
  const t = ctx.currentTime;
  chirp(ctx, t, 820, 1100, .07, .05);
  chirp(ctx, t + .09, 980, 1450, .09, .05);
}

let stepSide = 0;
/** One soft footstep: a tiny low "pit", alternating feet. */
export function footstep() {
  const ctx = context(); if (!ctx) return;
  const t = ctx.currentTime;
  stepSide ^= 1;
  const base = stepSide ? 300 : 360;
  chirp(ctx, t, base * 1.4, base, .045, .03, "sine");
}
