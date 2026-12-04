/* Synthesised machine sounds (Web Audio): grinder, vibration pump, pouring, milk steam, chimes. */

export type SoundMode = "off" | "grind" | "heat" | "coffee" | "water" | "milk" | "drip";

type Layer = "grind" | "pump" | "pour" | "hiss";

const MIX: Record<SoundMode, Partial<Record<Layer, number>>> = {
  off: {},
  grind: { grind: 0.42 },
  heat: { pump: 0.16, hiss: 0.02 },
  coffee: { pump: 0.2, pour: 0.22 },
  water: { pump: 0.18, pour: 0.34 },
  milk: { pump: 0.1, hiss: 0.2, pour: 0.18 },
  drip: { pour: 0.06 },
};

export class MachineSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private layers: Partial<Record<Layer, GainNode>> = {};
  private enabled = true;
  private mode: SoundMode = "off";

  /** Must run inside a user gesture the first time (browser autoplay rules). */
  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) this.build();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(on ? 0.9 : 0, now, 0.05);
    if (on) void this.ctx.resume();
    else window.setTimeout(() => this.ctx && !this.enabled && void this.ctx.suspend(), 300);
  }

  setMode(mode: SoundMode) {
    this.mode = mode;
    this.applyMix();
  }

  tap() {
    this.tone(1800, 0.025, 0.06, "sine");
  }

  chime() {
    this.tone(880, 0.5, 0.18, "sine", 0);
    this.tone(1318.5, 0.7, 0.16, "sine", 0.16);
  }

  alert() {
    this.tone(440, 0.12, 0.12, "square", 0);
    this.tone(440, 0.12, 0.12, "square", 0.18);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }

  private applyMix() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const mix = MIX[this.mode];
    for (const k of Object.keys(this.layers) as Layer[]) {
      this.layers[k]!.gain.setTargetAtTime(mix[k] ?? 0, now, k === "grind" ? 0.05 : 0.12);
    }
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType, delay = 0) {
    if (!this.enabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private build() {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.9 : 0;
    master.connect(ctx.destination);
    this.master = master;

    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      s.loop = true;
      s.loopStart = Math.random();
      s.start();
      return s;
    };
    const filter = (type: BiquadFilterType, freq: number, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    };
    const gain = (v: number) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const lfo = (freq: number, depth: number, target: AudioParam) => {
      const o = ctx.createOscillator();
      o.frequency.value = freq;
      const d = gain(depth);
      o.connect(d).connect(target);
      o.start();
    };
    const layer = (name: Layer) => {
      const g = gain(0);
      g.connect(master);
      this.layers[name] = g;
      return g;
    };

    // Grinder: rattling band-passed noise plus a burr motor whine.
    const grind = layer("grind");
    const rattle = gain(0.6);
    lfo(31, 0.45, rattle.gain);
    noise().connect(filter("bandpass", 1900, 0.8)).connect(rattle).connect(grind);
    const motor = ctx.createOscillator();
    motor.type = "sawtooth";
    motor.frequency.value = 148;
    lfo(5, 4, motor.frequency);
    motor.connect(filter("lowpass", 900)).connect(gain(0.22)).connect(grind);
    motor.start();

    // Vibration pump: 50 Hz buzz with its 100 Hz harmonic.
    const pump = layer("pump");
    const p1 = ctx.createOscillator();
    p1.type = "square";
    p1.frequency.value = 50;
    p1.connect(filter("lowpass", 360)).connect(gain(0.6)).connect(pump);
    p1.start();
    const p2 = ctx.createOscillator();
    p2.frequency.value = 100;
    p2.connect(gain(0.35)).connect(pump);
    p2.start();

    // Liquid pouring into the glass: wobbling low band noise.
    const pour = layer("pour");
    const trickle = gain(0.7);
    lfo(7, 0.3, trickle.gain);
    noise().connect(filter("bandpass", 620, 0.9)).connect(trickle).connect(pour);

    // Steam wand hiss for milk.
    const hiss = layer("hiss");
    noise().connect(filter("highpass", 2800)).connect(gain(0.5)).connect(hiss);

    this.applyMix();
  }
}

export const soundModeFor = (phase: string): SoundMode => {
  switch (phase) {
    case "grinding":
      return "grind";
    case "heating":
      return "heat";
    case "coffee":
    case "water":
    case "milk":
      return phase;
    case "finishing":
      return "drip";
    default:
      return "off";
  }
};
