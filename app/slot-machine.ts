// "Tomorrow Jackpot": a classic American slot machine with three reels showing a 3×3 grid.
// The first jackpot (nine 7s) is staged: the first spin teaches, then near-misses, and it lands
// by the fourth spin at the latest. It opens the secret room and switches coins on. After that,
// spins are random: every matching row or diagonal pays by symbol (PAYS), nine 7s pay JACKPOT_PAY.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

type SymbolName = "seven" | "cherry" | "bar" | "bell" | "star" | "lemon";
/** One reel's strip, top to bottom as it rolls past. Three 7s in a row make the 3×3 jackpot possible. */
const STRIP: SymbolName[] = ["seven", "seven", "seven", "cherry", "bar", "bell", "lemon", "star", "cherry", "bell", "bar", "lemon"];
const SEVENS_MIDDLE = 1; // stopping here shows 7 · 7 · 7 down the reel
/** Coins per winning line (a row or a diagonal of the same symbol). */
export const PAYS: Record<SymbolName, number> = { seven: 50, star: 30, bar: 25, bell: 20, cherry: 10, lemon: 5 };
export const JACKPOT_PAY = 500;
export type SlotResult = { jackpot: boolean; payout: number; lines: number; spins: number };

const cell = (index: number) => STRIP[((index % STRIP.length) + STRIP.length) % STRIP.length];
/** What the window shows when the reels stop on `stops` (each reel's middle row), and what it pays. */
function evaluate(stops: number[]) {
  // grid[row][reel], top row first: the cell above the middle is the next one along the strip.
  const grid = [1, 0, -1].map((row) => stops.map((index) => cell(index + row)));
  const lines = [...grid, [grid[0][0], grid[1][1], grid[2][2]], [grid[2][0], grid[1][1], grid[0][2]]];
  const jackpot = grid.every((row) => row.every((symbol) => symbol === "seven"));
  const winning = lines.filter((line) => line.every((symbol) => symbol === line[0]));
  const payout = jackpot ? JACKPOT_PAY : winning.reduce((sum, line) => sum + PAYS[line[0]], 0);
  return { jackpot, lines: winning.length, payout };
}
const STEP = (Math.PI * 2) / STRIP.length;
const REEL_R = .22, REEL_W = .16;
const W = .78, H = 1.32, D = .62; // main cabinet

/* Canvas art ------------------------------------------------------------ */

function canvas(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const element = document.createElement("canvas");
  element.width = width; element.height = height;
  draw(element.getContext("2d")!);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function drawSymbol(ctx: CanvasRenderingContext2D, symbol: SymbolName, s: number) {
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  switch (symbol) {
    case "seven": {
      ctx.font = `900 ${s * .78}px Georgia, serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = s * .07; ctx.strokeStyle = "#5a0a0a"; ctx.strokeText("7", 0, s * .04);
      ctx.fillStyle = "#e0161e"; ctx.fillText("7", 0, s * .04);
      break;
    }
    case "bar": {
      ctx.fillStyle = "#151515"; ctx.fillRect(-s * .36, -s * .17, s * .72, s * .34);
      ctx.fillStyle = "#f6f1e4"; ctx.font = `900 ${s * .24}px Arial, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("BAR", 0, s * .01);
      break;
    }
    case "cherry": {
      ctx.strokeStyle = "#2f7a1f"; ctx.lineWidth = s * .05;
      ctx.beginPath(); ctx.moveTo(-s * .14, s * .1); ctx.quadraticCurveTo(-s * .05, -s * .2, s * .12, -s * .3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * .15, s * .14); ctx.quadraticCurveTo(s * .14, -s * .1, s * .12, -s * .3); ctx.stroke();
      [[-s * .16, s * .17], [s * .16, s * .2]].forEach(([x, y]) => {
        ctx.fillStyle = "#c8102e"; ctx.beginPath(); ctx.arc(x, y, s * .15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff99"; ctx.beginPath(); ctx.arc(x - s * .05, y - s * .05, s * .04, 0, Math.PI * 2); ctx.fill();
      });
      break;
    }
    case "bell": {
      ctx.fillStyle = "#f2b705"; ctx.strokeStyle = "#8a5a00"; ctx.lineWidth = s * .03;
      ctx.beginPath(); ctx.moveTo(-s * .3, s * .2); ctx.quadraticCurveTo(-s * .26, -s * .3, 0, -s * .32); ctx.quadraticCurveTo(s * .26, -s * .3, s * .3, s * .2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#8a5a00"; ctx.beginPath(); ctx.arc(0, s * .25, s * .07, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "star": {
      ctx.fillStyle = "#1e63d6"; ctx.strokeStyle = "#0b2c66"; ctx.lineWidth = s * .03;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? s * .15 : s * .34, a = -Math.PI / 2 + i * Math.PI / 5;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    }
    case "lemon": {
      ctx.fillStyle = "#f5e04a"; ctx.strokeStyle = "#a88f10"; ctx.lineWidth = s * .03;
      ctx.beginPath(); ctx.ellipse(0, 0, s * .32, s * .22, -.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/** A reel strip: the symbols run around the cylinder (along u); each is drawn upright on the reel's face. */
function reelTexture() {
  // A cell's arc (REEL_R × STEP) against the reel's width keeps the symbols in proportion.
  const along = 144, across = Math.round(along * REEL_W / (REEL_R * STEP));
  return canvas(along * STRIP.length, across, (ctx) => {
    ctx.fillStyle = "#fbf7ec"; ctx.fillRect(0, 0, along * STRIP.length, across);
    STRIP.forEach((symbol, i) => {
      ctx.save();
      ctx.translate(along * (i + .5), across / 2);
      ctx.rotate(Math.PI / 2); // u runs vertically on the reel's face
      drawSymbol(ctx, symbol, along * .92);
      ctx.restore();
      ctx.fillStyle = "#00000026"; ctx.fillRect(along * i, 0, 3, across);
    });
  });
}

function marqueeTexture() {
  return canvas(1024, 300, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 300);
    g.addColorStop(0, "#2a0a3d"); g.addColorStop(1, "#11041c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 300);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "italic 900 64px Georgia, serif"; ctx.fillStyle = "#ffd65a"; ctx.shadowColor = "#ff9d00"; ctx.shadowBlur = 24;
    ctx.fillText("TOMORROW", 512, 92);
    ctx.font = "900 112px Georgia, serif"; ctx.fillStyle = "#ff3b3b"; ctx.shadowColor = "#ff0040";
    ctx.fillText("JACKPOT", 512, 196);
    ctx.shadowBlur = 0; ctx.font = "700 30px Arial, sans-serif"; ctx.fillStyle = "#ffe9a8";
    ctx.fillText("★  NINE 7s OPEN THE VAULT  ★", 512, 268);
  });
}

function panelTexture(text: string) {
  return canvas(512, 128, (ctx) => {
    ctx.fillStyle = "#0b0b0b"; ctx.fillRect(0, 0, 512, 128);
    ctx.font = "700 52px 'Courier New', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#ff4a3d"; ctx.shadowColor = "#ff2a1d"; ctx.shadowBlur = 16;
    ctx.fillText(text, 256, 66);
  });
}

/* Sound (tiny WebAudio synth, created on the click that spins) ----------- */

class SlotSound {
  private ctx: AudioContext | null = null;
  private get audio() {
    if (!this.ctx && typeof window !== "undefined" && "AudioContext" in window) this.ctx = new AudioContext();
    if (this.ctx?.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }
  beep(freq: number, at = 0, length = .07, type: OscillatorType = "square", volume = .05) {
    const ctx = this.audio; if (!ctx) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t); gain.gain.exponentialRampToValueAtTime(.0001, t + length);
    osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + length + .02);
  }
  lever() { this.beep(140, 0, .12, "sawtooth", .06); this.beep(90, .08, .15, "sawtooth", .05); }
  stop() { this.beep(220, 0, .09, "triangle", .12); }
  jackpot() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.beep(f, i * .11, .18, "square", .06)); }
  lose() { this.beep(330, 0, .14, "triangle", .07); this.beep(262, .14, .22, "triangle", .07); }
  dispose() { void this.ctx?.close(); this.ctx = null; }
}

/* The machine --------------------------------------------------------------- */

export function createSlotMachine() {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture>(t: T) => (textures.push(t), t);

  const lacquer = new THREE.MeshPhysicalMaterial({ color: "#a3101c", roughness: .28, metalness: .1, clearcoat: 1, clearcoatRoughness: .08 });
  const darkLacquer = new THREE.MeshPhysicalMaterial({ color: "#2a0d12", roughness: .35, clearcoat: .8 });
  const gold = new THREE.MeshStandardMaterial({ color: "#e2b04a", roughness: .22, metalness: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#e8eef2", roughness: .12, metalness: 1 });
  const black = new THREE.MeshStandardMaterial({ color: "#0c0c0e", roughness: .5 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: .02, transparent: true, opacity: .12, depthWrite: false });
  // Slightly self-lit, like reels behind backlit glass, so the symbols read even in the cavity's shadow.
  const reelStrip = keep(reelTexture());
  const reelMat = new THREE.MeshStandardMaterial({ map: reelStrip, emissiveMap: reelStrip, emissive: "#ffffff", emissiveIntensity: .45, roughness: .45 });
  const marqueeMat = new THREE.MeshStandardMaterial({ map: keep(marqueeTexture()), emissiveMap: textures[textures.length - 1], emissive: "#ffffff", emissiveIntensity: .9, roughness: .4 });
  const panelMat = new THREE.MeshStandardMaterial({ map: keep(panelTexture("INSERT FUTURE")), emissive: "#ffffff", emissiveIntensity: .8 });
  panelMat.emissiveMap = panelMat.map;
  const bulbOn = new THREE.MeshStandardMaterial({ color: "#fff3c4", emissive: "#ffcf5a", emissiveIntensity: 3 });
  const bulbOff = new THREE.MeshStandardMaterial({ color: "#fff3c4", emissive: "#ffcf5a", emissiveIntensity: .4 });
  const buttonMat = new THREE.MeshStandardMaterial({ color: "#ff2b2b", emissive: "#ff1a1a", emissiveIntensity: 1.2, roughness: .3 });
  const payline = new THREE.MeshBasicMaterial({ color: "#ff2b2b", transparent: true, opacity: .8 });

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  };

  // Base, cabinet, belly and coin tray.
  add(new RoundedBoxGeometry(W + .08, .12, D + .06, 3, .03), black, 0, .06, 0);
  // The cabinet is built around a real opening for the reels: a back block, then a front shell
  // (above, below and beside the window) with a dark cavity where the reels turn.
  const windowY = 1.0, windowW = .6, windowH = 2 * REEL_R * Math.sin(STEP * 1.5) + .01, front = D / 2 + .01;
  const SHELL = .3, bottom = .12, top = .12 + H;
  const winTop = windowY + windowH / 2, winBottom = windowY - windowH / 2;
  add(new RoundedBoxGeometry(W, H, D - SHELL + .04, 4, .04), lacquer, 0, bottom + H / 2, -SHELL / 2 + .02);
  const shellZ = D / 2 - SHELL / 2;
  add(new RoundedBoxGeometry(W, top - winTop, SHELL, 3, .03), lacquer, 0, (top + winTop) / 2, shellZ);
  add(new RoundedBoxGeometry(W, winBottom - bottom, SHELL, 3, .03), lacquer, 0, (winBottom + bottom) / 2, shellZ);
  [-1, 1].forEach((side) => add(new THREE.BoxGeometry((W - windowW) / 2, windowH + .02, SHELL), lacquer, side * (windowW + W) / 4, windowY, shellZ));
  // Inside the cavity: dark walls so only the reels stand out.
  add(new THREE.BoxGeometry(windowW, windowH, .01), black, 0, windowY, D / 2 - SHELL + .005);
  add(new THREE.BoxGeometry(windowW, .01, SHELL), black, 0, winTop - .005, shellZ);
  add(new THREE.BoxGeometry(windowW, .01, SHELL), black, 0, winBottom + .005, shellZ);
  [-1, 1].forEach((side) => add(new THREE.BoxGeometry(.025, H, .025), gold, side * (W / 2 + .004), .12 + H / 2, D / 2));
  add(new THREE.BoxGeometry(W - .12, .3, .02), darkLacquer, 0, .48, D / 2 + .005);
  add(new THREE.BoxGeometry(W - .22, .08, .18), chrome, 0, .25, D / 2 + .06); // coin tray
  add(new THREE.BoxGeometry(W - .26, .05, .14), black, 0, .29, D / 2 + .07);

  // Reel window: a dark bezel around three reels, glass and a red payline.
  // Three cells of each reel show through the window: a 3×3 grid.
  add(new THREE.BoxGeometry(windowW + .12, .05, .05), gold, 0, windowY + windowH / 2 + .025, front);
  add(new THREE.BoxGeometry(windowW + .12, .05, .05), gold, 0, windowY - windowH / 2 - .025, front);
  [-1, 1].forEach((side) => add(new THREE.BoxGeometry(.05, windowH + .1, .05), gold, side * (windowW / 2 + .035), windowY, front));
  const reels = [-1, 0, 1].map((slot) => {
    const reel = add(new THREE.CylinderGeometry(REEL_R, REEL_R, REEL_W, 72, 1, true).rotateZ(Math.PI / 2), reelMat, slot * .19, windowY, D / 2 - .03 - REEL_R);
    [-1, 1].forEach((side) => add(new THREE.CircleGeometry(REEL_R, 48).rotateY(side * Math.PI / 2), black, side * REEL_W / 2, 0, 0, reel));
    return reel;
  });
  [-.095, .095].forEach((x) => add(new THREE.BoxGeometry(.03, windowH, .02), darkLacquer, x, windowY, D / 2 - .02));
  add(new THREE.PlaneGeometry(windowW, windowH), glass, 0, windowY, front + .002);
  // Paylines: the middle row in red, the top and bottom rows marked faintly.
  add(new THREE.PlaneGeometry(windowW + .02, .006), payline, 0, windowY, front + .004);
  const rowLine = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: .35 });
  [-1, 1].forEach((side) => add(new THREE.PlaneGeometry(windowW, .004), rowLine, 0, windowY + side * REEL_R * Math.sin(STEP / 2), front + .003));

  // Credit display, SPIN button and side lever.
  add(new THREE.PlaneGeometry(.42, .1), panelMat, 0, .78, D / 2 + .012);
  add(new THREE.BoxGeometry(W - .06, .05, .2), chrome, 0, .64, D / 2 + .06); // button deck
  const spinButton = add(new THREE.CylinderGeometry(.055, .06, .035, 32), buttonMat, .2, .68, D / 2 + .08);
  add(new THREE.TorusGeometry(.062, .008, 8, 32).rotateX(Math.PI / 2), chrome, .2, .675, D / 2 + .08);
  [-.18, -.05].forEach((x) => add(new THREE.CylinderGeometry(.03, .032, .025, 24), bulbOff, x, .675, D / 2 + .08));
  const leverPivot = new THREE.Group(); leverPivot.position.set(W / 2 + .05, .95, 0); group.add(leverPivot);
  add(new THREE.CylinderGeometry(.06, .06, .08, 24).rotateZ(Math.PI / 2), chrome, 0, 0, 0, leverPivot);
  add(new THREE.CylinderGeometry(.014, .014, .48, 16), chrome, .03, .24, 0, leverPivot);
  add(new THREE.SphereGeometry(.05, 24, 16), buttonMat, .03, .5, 0, leverPivot);

  // Top box with the lit marquee and chasing bulbs.
  const topY = .12 + H;
  add(new RoundedBoxGeometry(W + .04, .5, D - .1, 4, .04), darkLacquer, 0, topY + .25, -.04);
  add(new THREE.PlaneGeometry(W - .08, .34), marqueeMat, 0, topY + .27, D / 2 - .085);
  const bulbs: THREE.Mesh[] = [];
  const bulbGeometry = new THREE.SphereGeometry(.018, 12, 8);
  for (let i = 0; i < 26; i++) {
    const t = i / 26, perimeter = 2 * (W - .02) + 2 * .44;
    let d = t * perimeter, x: number, y: number;
    if (d < W - .02) { x = -W / 2 + .01 + d; y = topY + .49; }
    else if ((d -= W - .02) < .44) { x = W / 2 - .01; y = topY + .49 - d; }
    else if ((d -= .44) < W - .02) { x = W / 2 - .01 - d; y = topY + .05; }
    else { d -= W - .02; x = -W / 2 + .01; y = topY + .05 + d; }
    bulbs.push(add(bulbGeometry, bulbOff, x, y, D / 2 - .07));
  }
  add(new THREE.CylinderGeometry(.06, .08, .1, 24), chrome, 0, topY + .56, -.04); // the candle light on top
  const candle = add(new THREE.SphereGeometry(.07, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#ff3b3b", emissive: "#ff1a1a", emissiveIntensity: .6, transparent: true, opacity: .9 }), 0, topY + .61, -.04);

  // Lift the cabinet onto a stand so the reels sit near eye level, like a real casino floor machine.
  const LIFT = .4;
  group.children.slice().forEach((child) => { child.position.y += LIFT; });
  add(new RoundedBoxGeometry(W + .02, LIFT, D - .04, 3, .02), black, 0, LIFT / 2, -.02);
  add(new THREE.BoxGeometry(W + .04, .03, D), gold, 0, LIFT - .015, 0);

  // Coins that burst out of the tray on a jackpot.
  const COINS = 48;
  const coinMat = new THREE.MeshStandardMaterial({ color: "#f1c24b", metalness: 1, roughness: .25, emissive: "#6b4a00", emissiveIntensity: .3 });
  const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(.028, .028, .006, 20), coinMat, COINS);
  coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage); coins.visible = false; coins.frustumCulled = false; group.add(coins);
  const coinState = Array.from({ length: COINS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: new THREE.Vector3() }));
  let coinsUntil = 0;

  const sound = new SlotSound();
  type Spin = { start: number; stops: number[]; from: number[]; to: number[]; result: number[]; done: (result: SlotResult) => void };
  let spin: Spin | null = null;
  let jackpots = 0, spins = 0, celebrateUntil = 0, lastTick = 0, leverAt = -10, stopped = 0;
  // Reels always rest on whole symbols, never half-way between two.
  const angles = [0, 0, 0].map(() => (Math.floor(Math.random() * STRIP.length) + .5) * STEP);

  const setDisplay = (text: string) => {
    panelMat.map?.dispose();
    panelMat.map = panelMat.emissiveMap = panelTexture(text);
    panelMat.needsUpdate = true;
  };

  const randomStop = () => Math.floor(Math.random() * STRIP.length);
  /** A stop whose three visible cells hold no 7 at all (the 7s are cells 0–2, so middles 4–10). */
  const stopWithoutSevens = () => 4 + Math.floor(Math.random() * 7);
  /** A random spin that pays nothing, for the staged spins before the first jackpot. */
  const losingStops = (make: () => number[]) => {
    for (let tries = 0; tries < 200; tries++) { const stops = make(); if (evaluate(stops).lines === 0) return stops; }
    return [stopWithoutSevens(), 7, 10]; // these two columns share no symbol on any line
  };
  /** The strip index each reel stops on (its middle row) for this spin. */
  const pickStops = () => {
    if (jackpots > 0) return [0, 1, 2].map(randomStop);
    // Before the first jackpot: spin 1 is a plain loss that teaches, then near-misses (two reels
    // full of 7s, the third with none), and the jackpot lands eventually: a 35% chance from
    // spin 2, certain on spin 4.
    if (spins >= 4 || (spins >= 2 && Math.random() < .35)) return [SEVENS_MIDDLE, SEVENS_MIDDLE, SEVENS_MIDDLE];
    if (spins === 1) return losingStops(() => [0, 1, 2].map(randomStop));
    const odd = Math.floor(Math.random() * 3);
    return [0, 1, 2].map((reel) => (reel === odd ? stopWithoutSevens() : SEVENS_MIDDLE));
  };

  /** Starts a spin; `done` gets the outcome once the last reel stops. */
  const start = (time: number, done: (result: SlotResult) => void) => {
    if (spin) return false;
    spins++;
    const result = pickStops();
    spin = {
      start: time, result, done,
      stops: [1.6, 2.2, 2.8].map((s) => time + s),
      from: [...angles],
      // Several full turns, landing with the chosen symbol facing the visitor.
      to: result.map((index, i) => {
        // Cell i is centred at angle (i + .5) * STEP around the reel; rotating by that angle brings it to the front.
        const target = (index + .5) * STEP;
        const base = angles[i] + Math.PI * 2 * (5 + i);
        return base + ((target - base) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      }),
    };
    stopped = 0; leverAt = time;
    setDisplay("GOOD LUCK!");
    sound.lever();
    return true;
  };

  const burst = (time: number) => {
    coins.visible = true; coinsUntil = time + 3.2;
    coinState.forEach((coin) => {
      coin.p.set((Math.random() - .5) * .3, .3 + LIFT, D / 2 + .1);
      coin.v.set((Math.random() - .5) * 1.6, 1.6 + Math.random() * 1.8, .6 + Math.random() * 1.4);
      coin.spin.set(Math.random() * 12, Math.random() * 12, 0);
    });
  };

  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  const update = (time: number, delta: number) => {
    if (spin) {
      spin.stops.forEach((stopAt, i) => {
        const t = THREE.MathUtils.clamp((time - spin!.start) / (stopAt - spin!.start), 0, 1);
        // Fast spin that eases out, like a mechanical reel coasting onto its stop.
        const e = 1 - Math.pow(1 - t, 3);
        angles[i] = spin!.from[i] + (spin!.to[i] - spin!.from[i]) * e;
        if (t >= 1 && stopped <= i) { stopped = i + 1; sound.stop(); }
      });
      if (time - lastTick > .07 && stopped < 3) { lastTick = time; sound.beep(880 + stopped * 220, 0, .03, "square", .02); }
      if (stopped === 3) {
        const result = spin.result, done = spin.done;
        spin = null;
        const { jackpot, lines, payout } = evaluate(result);
        if (jackpot) { jackpots++; celebrateUntil = time + 6; burst(time); sound.jackpot(); setDisplay("JACKPOT 7×9"); }
        else if (lines) { celebrateUntil = time + 2.5; sound.jackpot(); setDisplay(`WIN +${payout}`); }
        else { sound.lose(); setDisplay(jackpots === 0 && spins > 1 ? "SO CLOSE…" : "TRY AGAIN"); }
        done({ jackpot, payout, lines, spins });
      }
    }
    reels.forEach((reel, i) => { reel.rotation.x = angles[i]; });

    // Lever: pulled down for a moment when a spin starts.
    const pull = THREE.MathUtils.clamp(1 - Math.abs(time - leverAt - .18) / .18, 0, 1);
    leverPivot.rotation.x = pull * 1.1;
    spinButton.position.y = .68 - (time - leverAt < .25 ? .012 : 0);

    // Bulbs chase slowly at rest, race while spinning and flash on a jackpot.
    const celebrating = time < celebrateUntil;
    const speed = celebrating ? 18 : spin ? 12 : 3;
    const head = Math.floor(time * speed);
    bulbs.forEach((bulb, i) => {
      bulb.material = celebrating ? (head % 2 ? bulbOn : bulbOff) : ((i - head) % 4 + 4) % 4 === 0 ? bulbOn : bulbOff;
    });
    marqueeMat.emissiveIntensity = celebrating ? 1.1 + Math.sin(time * 20) * .5 : .9;
    (candle.material as THREE.MeshStandardMaterial).emissiveIntensity = celebrating ? 2 + Math.sin(time * 16) * 1.5 : spin ? 1.4 : .6;
    buttonMat.emissiveIntensity = spin ? .4 : 1 + Math.sin(time * 4) * .4;

    if (coins.visible) {
      coinState.forEach((coin, i) => {
        coin.v.y -= 9.8 * delta;
        coin.p.addScaledVector(coin.v, delta);
        if (coin.p.y < .03) { coin.p.y = .03; coin.v.multiplyScalar(.35); coin.v.y = Math.abs(coin.v.y) * .4; }
        euler.set(coin.spin.x * time, coin.spin.y * time, 0);
        matrix.compose(coin.p, quaternion.setFromEuler(euler), one);
        coins.setMatrixAt(i, matrix);
      });
      coins.instanceMatrix.needsUpdate = true;
      if (time > coinsUntil) coins.visible = false;
    }
  };

  const raycaster = new THREE.Raycaster();
  const hit = (ray: THREE.Raycaster) => { raycaster.ray.copy(ray.ray); return raycaster.intersectObject(group, true).length > 0; };

  const dispose = () => {
    sound.dispose();
    textures.forEach((t) => t.dispose());
    panelMat.map?.dispose();
    const seen = new Set<THREE.Material>();
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      (Array.isArray(node.material) ? node.material : [node.material]).forEach((m: THREE.Material) => { if (!seen.has(m)) { seen.add(m); m.dispose(); } });
    });
    [bulbOn, bulbOff].forEach((m) => m.dispose());
  };

  return { group, hit, start, update, dispose, isSpinning: () => spin !== null, footprint: { width: W + .1, depth: D + .2 } };
}
