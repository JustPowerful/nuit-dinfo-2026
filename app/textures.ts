// Procedural canvas textures: generated once in the browser, cached, and shared.
// Each entry returns a colour map and (when useful) a matching grayscale bump map,
// so surfaces get material character without shipping image files.

import * as THREE from "three";

type Draw = (ctx: CanvasRenderingContext2D, size: number, rand: () => number) => void;
export type TextureSet = { map: THREE.Texture; bump?: THREE.Texture };

const cache = new Map<string, TextureSet>();

/** Small deterministic PRNG so textures look the same on every visit. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Tileable value noise layered into fractal noise, painted as grayscale alpha speckle. */
function noiseField(size: number, cells: number, rand: () => number, octaves = 4) {
  const field = new Float32Array(size * size);
  let amplitude = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const grid = Array.from({ length: n * n }, () => rand());
    const at = (x: number, y: number) => grid[((y % n + n) % n) * n + ((x % n + n) % n)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = x / size * n, gy = y / size * n;
      const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      field[y * size + x] += (top + (bottom - top) * sy) * amplitude;
    }
    total += amplitude; amplitude *= .5;
  }
  for (let i = 0; i < field.length; i++) field[i] /= total;
  return field;
}

function paintNoise(ctx: CanvasRenderingContext2D, size: number, rand: () => number, cells: number, strength: number, tint = [255, 255, 255], octaves = 4) {
  const field = noiseField(size, cells, rand, octaves);
  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < field.length; i++) {
    const v = (field[i] - .5) * strength;
    image.data[i * 4] = Math.max(0, Math.min(255, image.data[i * 4] + v * tint[0] / 255));
    image.data[i * 4 + 1] = Math.max(0, Math.min(255, image.data[i * 4 + 1] + v * tint[1] / 255));
    image.data[i * 4 + 2] = Math.max(0, Math.min(255, image.data[i * 4 + 2] + v * tint[2] / 255));
  }
  ctx.putImageData(image, 0, 0);
}

function grayscaleCopy(source: HTMLCanvasElement, contrast = 1.4) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width; canvas.height = source.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const l = (image.data[i] * .3 + image.data[i + 1] * .59 + image.data[i + 2] * .11 - 128) * contrast + 128;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.max(0, Math.min(255, l));
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function make(key: string, size: number, draw: Draw, options: { repeat?: [number, number]; bump?: boolean; seed?: number } = {}): TextureSet {
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  draw(ctx, size, seeded(options.seed ?? key.length * 977));
  const setup = (texture: THREE.Texture) => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    if (options.repeat) texture.repeat.set(...options.repeat);
    return texture;
  };
  const map = setup(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const set: TextureSet = { map };
  if (options.bump) set.bump = setup(new THREE.CanvasTexture(grayscaleCopy(canvas)));
  cache.set(key, set);
  return set;
}

/** A repeat-adjusted clone sharing the same image. */
export function repeated(set: TextureSet, x: number, y: number): TextureSet {
  const clone = (texture?: THREE.Texture) => {
    if (!texture) return undefined;
    const copy = texture.clone(); copy.repeat.set(x, y); copy.needsUpdate = true; return copy;
  };
  return { map: clone(set.map)!, bump: clone(set.bump) };
}

/* ------------------------------------------------------------------ */
/* Architecture                                                        */
/* ------------------------------------------------------------------ */

export const oakParquet = () => make("oak", 512, (ctx, size, rand) => {
  const plankW = size / 8;
  for (let col = 0; col < 8; col++) {
    let y = -rand() * size;
    while (y < size) {
      const len = size * (.35 + rand() * .4);
      const tone = 120 + rand() * 40;
      ctx.fillStyle = `rgb(${tone + 25},${tone - 10},${tone - 55})`;
      ctx.fillRect(col * plankW, y, plankW, len);
      for (let g = 0; g < 14; g++) {
        ctx.strokeStyle = `rgba(60,35,15,${.08 + rand() * .12})`; ctx.lineWidth = .6 + rand() * 1.2;
        const gx = col * plankW + rand() * plankW;
        ctx.beginPath(); ctx.moveTo(gx, y); ctx.bezierCurveTo(gx + rand() * 6 - 3, y + len * .3, gx + rand() * 6 - 3, y + len * .7, gx + rand() * 4 - 2, y + len); ctx.stroke();
      }
      ctx.fillStyle = "rgba(25,15,8,.55)"; ctx.fillRect(col * plankW, y, plankW, 2); ctx.fillRect(col * plankW, y, 1.5, len);
      y += len;
    }
  }
  paintNoise(ctx, size, rand, 8, 26, [255, 220, 180], 3);
}, { bump: true });

export const terrazzo = (base: string, chips: string[], key: string) => make(`terrazzo-${key}`, 512, (ctx, size, rand) => {
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 6, 30, [255, 255, 255], 3);
  for (let i = 0; i < 900; i++) {
    const x = rand() * size, y = rand() * size, r = 1 + rand() * rand() * 9;
    ctx.fillStyle = chips[Math.floor(rand() * chips.length)];
    ctx.beginPath();
    const sides = 5 + Math.floor(rand() * 3), turn = rand() * Math.PI;
    for (let s = 0; s < sides; s++) {
      const a = turn + s / sides * Math.PI * 2, rr = r * (.6 + rand() * .5);
      ctx[s ? "lineTo" : "moveTo"](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.fill();
  }
}, { bump: true });

export const plaster = (tone: string, key: string) => make(`plaster-${key}`, 256, (ctx, size, rand) => {
  ctx.fillStyle = tone; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 8, 10, [255, 255, 255], 4);
}, { bump: true });

export const travertine = () => make("travertine", 512, (ctx, size, rand) => {
  ctx.fillStyle = "#cfc6b2"; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(${150 + rand() * 40},${135 + rand() * 30},${110 + rand() * 20},${.15 + rand() * .2})`;
    ctx.fillRect(0, rand() * size, size, 1 + rand() * 5);
  }
  paintNoise(ctx, size, rand, 5, 40, [255, 240, 210], 4);
  for (let i = 0; i < 160; i++) { ctx.fillStyle = "rgba(90,80,60,.35)"; ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 6, 1 + rand() * 2); }
}, { bump: true });

export const concrete = () => make("concrete", 512, (ctx, size, rand) => {
  ctx.fillStyle = "#2a3230"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 5, 34, [255, 255, 255], 5);
  for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(0,0,0,${rand() * .35})`; ctx.beginPath(); ctx.arc(rand() * size, rand() * size, rand() * 1.8, 0, Math.PI * 2); ctx.fill(); }
}, { bump: true });

/* ------------------------------------------------------------------ */
/* Materials for objects                                               */
/* ------------------------------------------------------------------ */

export const brushedMetal = () => make("brushed", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#9a9f9b"; ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) { ctx.fillStyle = `rgba(${rand() > .5 ? 255 : 0},${rand() > .5 ? 255 : 0},255,${rand() * .07})`; ctx.fillRect(0, y, size, 1); }
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(255,255,255,${rand() * .08})`; ctx.fillRect(rand() * size, rand() * size, 20 + rand() * 90, 1); }
}, { bump: true });

export const anodized = () => make("anodized", 128, (ctx, size, rand) => {
  ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 16, 26, [255, 255, 255], 2);
}, { bump: true });

export const goldFoil = () => make("foil", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#d6a640"; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x = rand() * size, y = rand() * size, w = 12 + rand() * 40, h = 12 + rand() * 40;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, `rgba(255,236,170,${rand() * .5})`); g.addColorStop(1, `rgba(120,70,10,${rand() * .5})`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + rand() * h * .4); ctx.lineTo(x + w * (.6 + rand() * .4), y + h); ctx.lineTo(x - rand() * 8, y + h * .7); ctx.fill();
  }
}, { bump: true });

export const whitePaint = () => make("paint", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#e4e2d8"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 8, 16, [255, 250, 240], 4);
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(120,90,60,${rand() * .12})`; ctx.beginPath(); ctx.arc(rand() * size, rand() * size, 1 + rand() * 10, 0, Math.PI * 2); ctx.fill(); }
}, { bump: true });

export const wood = () => make("wood", 512, (ctx, size, rand) => {
  ctx.fillStyle = "#9a6a3c"; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(${70 + rand() * 30},${38 + rand() * 20},15,${.15 + rand() * .25})`; ctx.lineWidth = .8 + rand() * 2.5;
    const y = rand() * size; ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= size; x += 32) ctx.lineTo(x, y + Math.sin(x * .02 + i) * 4 + (rand() - .5) * 2);
    ctx.stroke();
  }
  paintNoise(ctx, size, rand, 6, 24, [255, 210, 160], 3);
}, { bump: true });

export const carbon = () => make("carbon", 128, (ctx, size) => {
  ctx.fillStyle = "#141716"; ctx.fillRect(0, 0, size, size);
  const cell = size / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const g = ctx.createLinearGradient(x * cell, y * cell, (x + ((x + y) % 2 ? 1 : 0)) * cell, (y + ((x + y) % 2 ? 0 : 1)) * cell);
    g.addColorStop(0, "#2a302e"); g.addColorStop(1, "#0c0e0d");
    ctx.fillStyle = g; ctx.fillRect(x * cell + .5, y * cell + .5, cell - 1, cell - 1);
  }
}, { bump: true });

export const fabric = (tone: string, key: string) => make(`fabric-${key}`, 256, (ctx, size, rand) => {
  ctx.fillStyle = tone; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 4) {
    ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(i, 0, 1.5, size);
    ctx.fillStyle = "rgba(255,255,255,.08)"; ctx.fillRect(0, i + 2, size, 1.5);
  }
  paintNoise(ctx, size, rand, 16, 18, [255, 255, 255], 2);
}, { bump: true });

export const circuit = () => make("circuit", 512, (ctx, size, rand) => {
  ctx.fillStyle = "#123528"; ctx.fillRect(0, 0, size, size);
  ctx.lineCap = "round";
  for (let i = 0; i < 140; i++) {
    let x = Math.round(rand() * 32) * 16, y = Math.round(rand() * 32) * 16;
    ctx.strokeStyle = rand() > .25 ? "#c9a24c" : "#4fae86"; ctx.lineWidth = 1.5 + rand() * 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) { if (rand() > .5) x += (rand() > .5 ? 1 : -1) * 16 * (1 + Math.floor(rand() * 4)); else y += (rand() > .5 ? 1 : -1) * 16 * (1 + Math.floor(rand() * 4)); ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.fillStyle = "#e0c070"; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 18; i++) { ctx.fillStyle = "#151918"; const w = 20 + rand() * 50; ctx.fillRect(rand() * size, rand() * size, w, w * (.5 + rand() * .6)); }
}, { bump: true });

export const solarCells = () => make("solar", 256, (ctx, size) => {
  ctx.fillStyle = "#0e1a2c"; ctx.fillRect(0, 0, size, size);
  const cell = size / 8;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const g = ctx.createLinearGradient(x * cell, y * cell, (x + 1) * cell, (y + 1) * cell);
    g.addColorStop(0, "#26446e"); g.addColorStop(1, "#142640");
    ctx.fillStyle = g; ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
    ctx.fillStyle = "rgba(200,210,230,.45)";
    for (let b = 1; b < 4; b++) ctx.fillRect(x * cell + 2, y * cell + b * cell / 4, cell - 4, .8);
  }
});

export const phoneScreen = () => make("phone", 512, (ctx, size) => {
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, "#173a52"); g.addColorStop(.6, "#0f5a5a"); g.addColorStop(1, "#1b2f48");
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.font = "bold 22px Arial"; ctx.fillText("9:41", 26, 34);
  const colors = ["#5bc26a", "#f0b13c", "#e35d4f", "#4d9ee8", "#a174e0", "#e8e4d0", "#40c4c9", "#f08a3c"];
  for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
    ctx.fillStyle = colors[(row * 4 + col * 3) % colors.length];
    const x = 34 + col * 118, y = 70 + row * 82;
    ctx.beginPath(); ctx.roundRect(x, y, 64, 64, 14); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.beginPath(); ctx.roundRect(x + 10, y + 10, 44, 18, 6); ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fillRect(0, size - 86, size, 86);
  for (let col = 0; col < 4; col++) { ctx.fillStyle = colors[col * 2]; ctx.beginPath(); ctx.roundRect(34 + col * 118, size - 74, 64, 64, 14); ctx.fill(); }
});

export const inkPage = () => make("ink", 512, (ctx, size, rand) => {
  ctx.fillStyle = "#dcd8c8"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 32, 14, [255, 255, 255], 2);
  ctx.fillStyle = "#2b2d2a"; ctx.font = "bold 30px Georgia"; ctx.fillText("Chapter One", 44, 70);
  ctx.font = "15px Georgia";
  const words = "It was the age of wisdom and of small glass screens that glowed like lanterns in a pocket and the libraries of the world had begun to travel".split(" ");
  for (let line = 0; line < 20; line++) {
    let x = 44, text = "";
    while (x < size - 120) { const w = words[Math.floor(rand() * words.length)]; text += w + " "; x += w.length * 8.5; }
    ctx.fillText(text, 44, 112 + line * 19);
  }
  ctx.fillStyle = "#777"; ctx.font = "12px Georgia"; ctx.fillText("Location 214 of 4,890 · 4%", 44, size - 24);
});

export const labelVial = () => make("vial", 256, (ctx, size) => {
  ctx.fillStyle = "#f2efe6"; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#c94d4d"; ctx.fillRect(0, 0, size, 46);
  ctx.fillStyle = "#fff"; ctx.font = "bold 26px Arial"; ctx.fillText("mRNA", 14, 33);
  ctx.fillStyle = "#333"; ctx.font = "16px Arial";
  ["Multi-dose vial", "0.5 mL per dose", "Store frozen", "−25°C to −15°C", "Lot 0X20-A"].forEach((t, i) => ctx.fillText(t, 14, 78 + i * 30));
  ctx.fillStyle = "#c94d4d"; ctx.fillRect(0, size - 12, size, 12);
});

export const goBoard = () => make("go", 512, (ctx, size, rand) => {
  ctx.fillStyle = "#c99a5a"; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 50; i++) { ctx.strokeStyle = `rgba(120,70,30,${.1 + rand() * .15})`; ctx.lineWidth = 1 + rand() * 2; const y = rand() * size; ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(size * .3, y + 8, size * .6, y - 8, size, y + rand() * 6); ctx.stroke(); }
  const margin = size * .06, step = (size - margin * 2) / 18;
  ctx.strokeStyle = "#1e1a14"; ctx.lineWidth = 1.6;
  for (let i = 0; i < 19; i++) {
    ctx.beginPath(); ctx.moveTo(margin, margin + i * step); ctx.lineTo(size - margin, margin + i * step); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(margin + i * step, margin); ctx.lineTo(margin + i * step, size - margin); ctx.stroke();
  }
  ctx.fillStyle = "#1e1a14";
  [3, 9, 15].forEach((x) => [3, 9, 15].forEach((y) => { ctx.beginPath(); ctx.arc(margin + x * step, margin + y * step, 4, 0, Math.PI * 2); ctx.fill(); }));
}, { bump: true });

export const sootGradient = () => make("soot", 256, (ctx, size, rand) => {
  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0, "#1d1c1a"); g.addColorStop(.35, "#6c6862"); g.addColorStop(.65, "#d9d7d0"); g.addColorStop(1, "#eeece6");
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 120; i++) { ctx.fillStyle = `rgba(20,18,15,${rand() * .25})`; ctx.fillRect(rand() * size, size * (.3 + rand() * .5), 1 + rand() * 3, 10 + rand() * 50); }
  paintNoise(ctx, size, rand, 8, 20, [255, 255, 255], 3);
}, { bump: true });

export const marsSoil = () => make("mars", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#a4573a"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 6, 60, [255, 190, 150], 5);
  for (let i = 0; i < 200; i++) { ctx.fillStyle = `rgba(60,25,15,${rand() * .4})`; ctx.beginPath(); ctx.arc(rand() * size, rand() * size, rand() * 2.5, 0, Math.PI * 2); ctx.fill(); }
}, { bump: true });

export const soil = () => make("soil", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#3f3326"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 10, 50, [255, 230, 200], 4);
  for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(${rand() > .5 ? "150,130,100" : "20,15,10"},${rand() * .5})`; ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2); }
}, { bump: true });

export const leafVeins = () => make("leaf", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#5f9452"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 6, 40, [200, 255, 180], 3);
  ctx.strokeStyle = "rgba(210,240,180,.35)"; ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) { const x = rand() * size; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rand() - .5) * 60, size); ctx.stroke(); }
}, { bump: true });

export const ice = () => make("ice", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#bfe0ea"; ctx.fillRect(0, 0, size, size);
  paintNoise(ctx, size, rand, 4, 40, [200, 230, 255], 4);
  ctx.strokeStyle = "rgba(255,255,255,.7)";
  for (let i = 0; i < 22; i++) {
    ctx.lineWidth = .5 + rand() * 1.5;
    let x = rand() * size, y = rand() * size; ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (rand() - .5) * 60; y += (rand() - .5) * 60; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}, { bump: true });

export const jupiter = () => make("jupiter", 512, (ctx, size, rand) => {
  const bands = ["#d9c3a0", "#b0805a", "#efe2c8", "#9c6a48", "#e2cfae", "#c08a5e", "#f1e6d0", "#a7774f"];
  let y = 0;
  while (y < size) { const h = 12 + rand() * 44; ctx.fillStyle = bands[Math.floor(rand() * bands.length)]; ctx.fillRect(0, y, size, h); y += h; }
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(255,255,255,${rand() * .08})`; ctx.fillRect(rand() * size, rand() * size, 30 + rand() * 120, 1 + rand() * 3); }
  ctx.fillStyle = "#b5523a"; ctx.beginPath(); ctx.ellipse(size * .62, size * .62, 34, 18, 0, 0, Math.PI * 2); ctx.fill();
});

export const iris = () => make("iris", 256, (ctx, size, rand) => {
  ctx.fillStyle = "#f1ede4"; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 40; i++) { ctx.strokeStyle = `rgba(200,60,60,${rand() * .25})`; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(rand() * size, rand() > .5 ? 0 : size); ctx.quadraticCurveTo(rand() * size, rand() * size, size / 2 + (rand() - .5) * 80, size / 2 + (rand() - .5) * 80); ctx.stroke(); }
  const cx = size / 2, cy = size / 2;
  const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 56);
  g.addColorStop(0, "#1f5d6a"); g.addColorStop(.6, "#3e8f86"); g.addColorStop(1, "#1d3d3a");
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 56, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 90; i++) { const a = rand() * Math.PI * 2; ctx.strokeStyle = `rgba(190,230,210,${rand() * .35})`; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 22, cy + Math.sin(a) * 22); ctx.lineTo(cx + Math.cos(a) * 55, cy + Math.sin(a) * 55); ctx.stroke(); }
  ctx.fillStyle = "#050707"; ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); ctx.arc(cx - 9, cy - 10, 6, 0, Math.PI * 2); ctx.fill();
});

export const hologramPanel = (lines: string[], key: string, hue = "#7fe3ff") => make(`holo-${key}`, 512, (ctx, size, rand) => {
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = hue; ctx.fillStyle = hue; ctx.globalAlpha = .9;
  ctx.lineWidth = 2; ctx.strokeRect(6, 6, size - 12, size - 12);
  ctx.globalAlpha = .55; ctx.font = "bold 30px Arial"; ctx.fillText(lines[0] ?? "", 28, 56);
  ctx.font = "20px Arial";
  lines.slice(1).forEach((line, i) => ctx.fillText(line, 28, 100 + i * 34));
  ctx.globalAlpha = .4;
  for (let i = 0; i < 26; i++) ctx.fillRect(28 + i * 17, size - 40 - rand() * 120, 10, 999);
  ctx.globalAlpha = 1;
});

export const reactorFace = () => make("reactor", 512, (ctx, size) => {
  ctx.clearRect(0, 0, size, size);
  const c = size / 2;
  ctx.strokeStyle = "#8fe6ff"; ctx.fillStyle = "#8fe6ff";
  [230, 200, 150, 110].forEach((r, i) => { ctx.globalAlpha = .25 + i * .15; ctx.lineWidth = i % 2 ? 2 : 6; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke(); });
  ctx.globalAlpha = .9;
  for (let i = 0; i < 10; i++) {
    const a0 = i / 10 * Math.PI * 2 + .05, a1 = a0 + Math.PI * 2 / 10 - .1;
    ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(c, c, 175, a0, a1); ctx.stroke();
  }
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; ctx.globalAlpha = i % 6 ? .35 : .9; ctx.fillRect(c + Math.cos(a) * 214 - 2, c + Math.sin(a) * 214 - 2, 4, 4); }
  ctx.globalAlpha = 1;
});
