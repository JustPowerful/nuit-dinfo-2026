"use client";

import NextImage from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import TouchScreen from "./coffee/touch-screen";
import { MachineSound, soundModeFor } from "./coffee/machine-sound";
import {
  CAPACITY,
  CUP_ML,
  beansFor,
  drinkTone,
  drinkById,
  isBusy,
  machineNotice,
  statusText,
  stepsFor,
  totalMl,
  type Levels,
  type Order,
  type Phase,
  type ResourceKey,
  type Step,
} from "./coffee/machine-model";
import { levelsStore, settingsStore, useStore, type Settings } from "./coffee/machine-store";

/** Latte colour taken from the reference iced-coffee cup. */
export const COFFEE_LOADER_BG = "#C8A27C";
const LITHA_GREEN = "#0c5a34";

type CoffeeLoaderProps = {
  /** Path of the Litha logo used on the glass and the bag. */
  logoSrc?: string;
  /** Cover the whole viewport (default) or just fill the parent element. */
  fullScreen?: boolean;
  className?: string;
};

type Pour = "coffee" | "water" | "milk";
const POURS: Phase[] = ["coffee", "water", "milk"];

/* ------------------------------------------------------------------ */
/* Glass dimensions (world units) — same silhouette as the old cup     */
/* ------------------------------------------------------------------ */
const BOTTOM = -1.3;
const TOP = 1.3;
const H = TOP - BOTTOM;
const R_BOTTOM = 0.8;
const R_TOP = 1.06;
const TAPER = (R_TOP - R_BOTTOM) / H;
const GLASS_WALL = 0.045;
const BASE_T = 0.2; // heavy solid glass base
const LIQ_BOTTOM = BOTTOM + BASE_T + 0.005;
const MIN_LEVEL = LIQ_BOTTOM + 0.03;
const MAX_LEVEL = TOP - 0.22;
const FACETS = 10;
const FACET_TOP = BOTTOM + 0.55;
const FACET_FADE = 0.12;

/* Machine (local coordinates; the spout is straight above the glass axis) */
const NOZZLE_Y = 2.98;
const GRAVITY = 11;
const COUNTER_Y = -1.86;
const BODY_BOTTOM = -1.56;
const BODY_TOP = 4.62;
const FACE_Z = -1.25;
const HOPPER_Z = FACE_Z - 0.95;
const HOPPER_Y = BODY_TOP + 0.2; // bottom of the bean container
const HOPPER_H = 0.95;
const MACHINE_YAW = -0.3; // a three-quarter view: both side reservoirs and the logo side show
/* Nozzles (machine-local x, z): double espresso spout, milk/water outlet, sugar chute */
const NOZZLE = { coffeeL: [-0.09, 0], coffeeR: [0.09, 0], center: [0, -0.1], sugar: [0, 0.12] } as const;

/* Timings (seconds) and flow rates (ml/s) */
const EMPTY_TIME = 2.2;
const HEAT_TIME = 1.1;
const RATE: Record<Pour, number> = { coffee: 14, water: 45, milk: 40 };
const SUGAR_PER_PORTION = 40; // crystals drawn per sugar portion
const SUGAR_RATE = 70; // crystals per second

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const outerRadius = (y: number) => R_BOTTOM + TAPER * (Math.min(TOP, Math.max(BOTTOM, y)) - BOTTOM);
/** Radius of the liquid against the inside of the glass wall. */
const innerRadius = (y: number) => outerRadius(y) - GLASS_WALL - 0.006;
const COS_Y = Math.cos(MACHINE_YAW);
const SIN_Y = Math.sin(MACHINE_YAW);
/** Machine-local (x, z) → world (x, z): the machine is only turned about the glass axis. */
const toWorld = (x: number, z: number): [number, number] => [x * COS_Y + z * SIN_Y, -x * SIN_Y + z * COS_Y];

/* ------------------------------------------------------------------ */
/* Height-field ripple simulation (2D wave equation on a grid)         */
/* ------------------------------------------------------------------ */
class Ripples {
  readonly n = 72;
  readonly half = R_TOP;
  readonly cell = (2 * R_TOP) / (this.n - 1);
  cur = new Float32Array(this.n * this.n);
  prev = new Float32Array(this.n * this.n);
  mask = new Uint8Array(this.n * this.n);

  constructor() {
    for (let j = 0; j < this.n; j++)
      for (let i = 0; i < this.n; i++) {
        const x = -this.half + i * this.cell;
        const z = -this.half + j * this.cell;
        this.mask[j * this.n + i] = x * x + z * z <= this.half * this.half ? 1 : 0;
      }
  }

  step(damping = 0.984) {
    const { n, cur, prev, mask } = this;
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        if (!mask[k]) continue;
        const c = cur[k];
        // Reflective (zero-gradient) boundary at the glass wall.
        const l = mask[k - 1] ? cur[k - 1] : c;
        const r = mask[k + 1] ? cur[k + 1] : c;
        const u = mask[k - n] ? cur[k - n] : c;
        const d = mask[k + n] ? cur[k + n] : c;
        prev[k] = ((l + r + u + d) * 0.5 - prev[k]) * damping;
      }
    this.prev = cur;
    this.cur = prev;
  }

  drop(x: number, z: number, radius: number, strength: number) {
    const { n, cell, half, cur, mask } = this;
    const ci = (x + half) / cell;
    const cj = (z + half) / cell;
    const rc = radius / cell;
    for (let j = Math.max(1, Math.floor(cj - rc)); j <= Math.min(n - 2, Math.ceil(cj + rc)); j++)
      for (let i = Math.max(1, Math.floor(ci - rc)); i <= Math.min(n - 2, Math.ceil(ci + rc)); i++) {
        const k = j * n + i;
        if (!mask[k]) continue;
        const d2 = ((i - ci) ** 2 + (j - cj) ** 2) / (rc * rc);
        if (d2 < 1) cur[k] += strength * Math.cos(d2 * Math.PI * 0.5);
      }
  }

  sample(x: number, z: number) {
    const { n, cell, half, cur } = this;
    const fx = Math.min(n - 1.001, Math.max(0, (x + half) / cell));
    const fz = Math.min(n - 1.001, Math.max(0, (z + half) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const a = cur[j * n + i];
    const b = cur[j * n + i + 1];
    const c = cur[(j + 1) * n + i];
    const d = cur[(j + 1) * n + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  clear() {
    this.cur.fill(0);
    this.prev.fill(0);
  }
}

/* ------------------------------------------------------------------ */
/* Procedural textures                                                 */
/* ------------------------------------------------------------------ */
function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}

function toTexture(c: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const { c, g } = makeCanvas(size, size);
  draw(g, size);
  return toTexture(c);
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Golden-orange espresso crema covered in bubbles, after the close-up reference photo. */
function makeCremaTexture() {
  const tex = canvasTexture(1024, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, "#e9a246");
    grad.addColorStop(0.55, "#d6862f");
    grad.addColorStop(1, "#a85a1a");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    const rand = mulberry32(11);
    // mottled "tiger" streaks
    g.filter = "blur(10px)";
    for (let i = 0; i < 160; i++) {
      const r = 12 + rand() * 60;
      g.fillStyle = rand() < 0.55 ? "rgba(160,72,14,0.28)" : "rgba(255,206,130,0.26)";
      g.beginPath();
      g.ellipse(rand() * s, rand() * s, r * 2.2, r, rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.filter = "none";
    // bubbles: dark brown interiors with bright golden rims and a tiny highlight
    for (let i = 0; i < 1100; i++) {
      const big = rand() < 0.12;
      const r = big ? 7 + rand() * 15 : 1.5 + rand() * 5.5;
      const x = rand() * s;
      const y = rand() * s;
      const bg = g.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
      bg.addColorStop(0, "rgba(120,62,22,0.55)");
      bg.addColorStop(0.72, "rgba(92,46,15,0.62)");
      bg.addColorStop(1, "rgba(255,212,145,0.9)");
      g.fillStyle = bg;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(255,240,215,0.8)";
      g.beginPath();
      g.arc(x - r * 0.38, y - r * 0.38, Math.max(0.6, r * 0.17), 0, Math.PI * 2);
      g.fill();
    }
  });
  tex.center.set(0.5, 0.5);
  return tex;
}

/** Silky milk micro-foam for milk drinks. */
function makeFoamTexture() {
  return canvasTexture(512, (g, s) => {
    g.fillStyle = "#f6efe2";
    g.fillRect(0, 0, s, s);
    const rand = mulberry32(31);
    g.filter = "blur(5px)";
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(196,160,118,0.18)" : "rgba(255,255,255,0.4)";
      g.beginPath();
      g.arc(rand() * s, rand() * s, 6 + rand() * 30, 0, Math.PI * 2);
      g.fill();
    }
    g.filter = "none";
    for (let i = 0; i < 500; i++) {
      const r = 0.8 + rand() * 2.6;
      const x = rand() * s;
      const y = rand() * s;
      g.strokeStyle = "rgba(205,182,150,0.55)";
      g.lineWidth = 0.8;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
    }
  });
}

function makeShadowTexture(alpha = 0.55) {
  return canvasTexture(256, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s / 2);
    grad.addColorStop(0, `rgba(40,22,8,${alpha})`);
    grad.addColorStop(0.45, `rgba(40,22,8,${alpha * 0.4})`);
    grad.addColorStop(1, "rgba(40,22,8,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
}

function makeSteamTexture() {
  return canvasTexture(128, (g, s) => {
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.35)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  });
}

function makeGrateTexture() {
  const tex = canvasTexture(256, (g, s) => {
    g.fillStyle = "#1c1c1e";
    g.fillRect(0, 0, s, s);
    g.fillStyle = "#e6e6e3";
    for (let i = 0; i < 8; i++) g.fillRect(0, i * 32 + 8, s, 16);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  return tex;
}

/** Warm oak counter, like the side table in the Litha machine photo. */
function makeWoodTexture() {
  const { c, g } = makeCanvas(1024, 512);
  g.fillStyle = "#8b5a35";
  g.fillRect(0, 0, 1024, 512);
  const rand = mulberry32(3);
  for (let i = 0; i < 140; i++) {
    const y = rand() * 512;
    g.strokeStyle = rand() < 0.5 ? "rgba(70,38,18,0.35)" : "rgba(190,130,80,0.25)";
    g.lineWidth = 1 + rand() * 4;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 6 + (rand() - 0.5) * 3);
    g.stroke();
  }
  const tex = toTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** White "Litha ESPRESSO" wordmark for the machine's black side panel. */
function makeWordmarkTexture() {
  const { c, g } = makeCanvas(1024, 640);
  g.fillStyle = "#ffffff";
  g.strokeStyle = "#ffffff";
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = "italic 700 300px 'Segoe Script', 'Brush Script MT', 'Snell Roundhand', cursive";
  g.fillText("Litha", 512, 330);
  g.lineWidth = 12;
  g.strokeRect(222, 400, 580, 150);
  g.font = "700 104px 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif";
  g.textBaseline = "middle";
  g.fillText("ESPRESSO", 512, 480);
  return toTexture(c);
}

/** Front of the Litha coffee bag (beans sketch, green body, label). */
function drawBag(g: CanvasRenderingContext2D, logo: HTMLImageElement | null) {
  const W = 512, Hh = 768;
  g.fillStyle = LITHA_GREEN;
  g.fillRect(0, 0, W, Hh);
  g.fillStyle = "#f5f5f2";
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(W, 0);
  g.lineTo(W, 300);
  for (let x = W; x >= 0; x -= 32) g.lineTo(x, 300 + Math.sin(x * 0.05) * 14 + (x % 64 ? 8 : -6));
  g.closePath();
  g.fill();
  const rand = mulberry32(21);
  for (let i = 0; i < 26; i++) {
    const x = 30 + rand() * (W - 60);
    const y = 20 + rand() * 250;
    const a = rand() * Math.PI;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = "#a9a9a6";
    g.beginPath();
    g.ellipse(0, 0, 26, 18, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#f5f5f2";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-20, 0);
    g.bezierCurveTo(-6, -8, 6, 8, 20, 0);
    g.stroke();
    g.restore();
  }
  const cx = 150, cy = 330, r = 118;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(cx, cy, r + 8, 0, Math.PI * 2);
  g.fill();
  if (logo) {
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();
    g.drawImage(logo, cx - r, cy - r, r * 2, r * 2);
    g.restore();
  } else {
    g.fillStyle = "#0f5c3a";
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#f4ecd9";
  g.beginPath();
  g.roundRect(250, 400, 236, 300, 14);
  g.fill();
  g.fillStyle = "#0f5c3a";
  g.textAlign = "center";
  g.font = "700 34px Georgia, serif";
  g.fillText("Finca Puebla", 368, 452);
  g.font = "600 22px Arial, sans-serif";
  g.fillStyle = "#5a3a22";
  g.fillText("CAFÉ EN GRAINS", 368, 488);
  g.fillStyle = "#3b1f14";
  g.beginPath();
  g.arc(368, 560, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#0f5c3a";
  g.font = "700 30px Arial, sans-serif";
  g.fillText("7/10", 368, 636);
  g.font = "700 26px Arial, sans-serif";
  g.fillText("1kg", 440, 684);
}

/** Draws the logo clipped to a circle so the square image's corners vanish. */
function makeLogoTexture(img: HTMLImageElement, maxAnisotropy: number) {
  const tex = canvasTexture(1024, (g, s) => {
    g.beginPath();
    g.arc(s / 2, s / 2, (s / 2) * 0.975, 0, Math.PI * 2);
    g.clip();
    g.drawImage(img, 0, 0, s, s);
  });
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */
/** Thick drinking glass: same silhouette as before, heavy base, rounded lip, faceted foot. */
function makeGlassGeometry() {
  const V = (x: number, y: number) => new THREE.Vector2(x, y);
  const pts: THREE.Vector2[] = [V(0.001, BOTTOM), V(R_BOTTOM - 0.06, BOTTOM), V(R_BOTTOM - 0.015, BOTTOM + 0.012), V(R_BOTTOM, BOTTOM + 0.05)];
  const steps = 60;
  const wallTop = TOP - 0.02;
  for (let s = 1; s <= steps; s++) {
    const y = BOTTOM + 0.05 + (s / steps) * (wallTop - BOTTOM - 0.05);
    pts.push(V(outerRadius(y), y));
  }
  const outerCount = pts.length;
  pts.push(V(R_TOP - 0.01, TOP - 0.004), V(R_TOP - GLASS_WALL / 2, TOP + 0.012), V(R_TOP - GLASS_WALL + 0.008, TOP - 0.004));
  for (let s = 0; s <= steps; s++) {
    const y = wallTop - (s / steps) * (wallTop - (LIQ_BOTTOM - 0.004));
    pts.push(V(outerRadius(y) - GLASS_WALL, y));
  }
  pts.push(V(0.001, LIQ_BOTTOM - 0.004));

  const segs = 120;
  const geo = new THREE.LatheGeometry(pts, segs);
  // Flat facets on the outside of the foot (circumscribed polygon, so the liquid never pokes through).
  const pos = geo.attributes.position;
  const np = pts.length;
  const seg = (Math.PI * 2) / FACETS;
  for (let i = 0; i <= segs; i++)
    for (let j = 1; j < outerCount; j++) {
      const k = i * np + j;
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      const f = 1 - smoothstep(FACET_TOP - FACET_FADE, FACET_TOP, y);
      if (f <= 0) continue;
      const th = Math.atan2(x, z);
      const phi = (((th % seg) + seg) % seg) - seg / 2;
      const sc = lerp(1, 1 / Math.cos(phi), f);
      pos.setXYZ(k, x * sc, y, z * sc);
    }
  geo.computeVertexNormals();
  return geo;
}

/** A roasted coffee bean: squashed ellipsoid with a centre crease. */
function makeBeanGeometry() {
  const geo = new THREE.SphereGeometry(1, 14, 10);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const crease = y < 0 ? 0.35 * Math.exp(-(z * z) / 0.02) : 0;
    p.setXYZ(i, x * 0.075, (y < 0 ? y * 0.6 : y) * 0.048 + crease * 0.03, z * 0.055);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */
type UiState = { phase: Phase; stepPct: number; pourPct: number; from: Phase };

export default function CoffeeLoader({
  logoSrc = "/litha-logo.png",
  fullScreen = true,
  className = "",
}: CoffeeLoaderProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const brewRef = useRef<(o: Order) => void>(() => {});
  const stopRef = useRef<() => void>(() => {});
  const soundRef = useRef<MachineSound | null>(null);
  const [ui, setUi] = useState<UiState>({ phase: "idle", stepPct: 0, pourPct: 0, from: "idle" });
  const [order, setOrder] = useState<Order | null>(null);
  // The touchscreen opens when you tap the machine's screen, and closes with its ✕ key.
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const relayoutRef = useRef<() => void>(() => {});
  const openScreenRef = useRef<() => void>(() => {});
  const levels = useStore(levelsStore);
  const settings = useStore(settingsStore);

  const sound = useCallback(() => (soundRef.current ??= new MachineSound()), []);

  /* --- sound and vibration follow the machine phase ----------------- */
  useEffect(() => {
    sound().setEnabled(settings.sound);
  }, [settings.sound, sound]);

  useEffect(() => {
    const s = sound();
    s.setMode(soundModeFor(ui.phase));
    if (ui.phase === "ready") s.chime();
    const canVibrate = typeof navigator !== "undefined" && "vibrate" in navigator;
    if (canVibrate && settings.vibration && ui.phase === "grinding") navigator.vibrate(Array.from({ length: 24 }, (_, i) => (i % 2 ? 30 : 70)));
    return () => {
      if (canVibrate && ui.phase === "grinding") navigator.vibrate(0);
    };
  }, [ui.phase, settings.vibration, sound]);

  useEffect(() => () => soundRef.current?.dispose(), []);

  /* --- touchscreen callbacks ---------------------------------------- */
  const onTap = useCallback(() => {
    if (!settingsStore.get().sound) return;
    sound().unlock();
    sound().tap();
  }, [sound]);
  const onBrew = useCallback(
    (o: Order) => {
      sound().unlock();
      setOrder(o);
      brewRef.current(o);
    },
    [sound],
  );
  const onStop = useCallback(() => stopRef.current(), []);
  const onRefill = useCallback(
    (k: ResourceKey) => {
      onTap();
      levelsStore.set((l) => ({ ...l, [k]: CAPACITY[k] }));
    },
    [onTap],
  );
  const onSettings = useCallback(
    (s: Partial<Settings>) => {
      settingsStore.set((p) => ({ ...p, ...s }));
      if (s.sound) {
        sound().setEnabled(true);
        sound().unlock();
        sound().tap();
      }
    },
    [sound],
  );
  const onAlert = useCallback(() => {
    if (settingsStore.get().sound) sound().alert();
  }, [sound]);
  const onClose = useCallback(() => setOpen(false), []);
  const openScreen = useCallback(() => {
    onTap();
    setOpen(true);
  }, [onTap]);

  useEffect(() => {
    openScreenRef.current = openScreen;
  }, [openScreen]);
  useEffect(() => {
    openRef.current = open;
    relayoutRef.current();
  }, [open]);

  /* --- three.js scene ---------------------------------------------- */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    const disposables: { dispose: () => void }[] = [];
    const keep = <T extends { dispose: () => void }>(d: T) => (disposables.push(d), d);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    /* --- renderer / scene / camera --------------------------------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.appendChild(renderer.domElement);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(COFFEE_LOADER_BG);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envMap = pmrem.fromScene(room, 0.04).texture;
    scene.environment = envMap;
    room.dispose();

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    const lookAt = new THREE.Vector3(0, 1.05, 0);

    const key = new THREE.DirectionalLight(0xfff1e0, 1.6);
    key.position.set(3, 6, 5);
    const rim = new THREE.DirectionalLight(0xffffff, 1.2);
    rim.position.set(-4, 4, -2);
    // warm cup light under the brew head, so the drink's colour reads clearly
    const cupLight = new THREE.SpotLight(0xfff0dc, 9, 7, 0.55, 0.7, 1.6);
    cupLight.position.set(0, 3.05, 0.45);
    cupLight.target.position.set(0, -0.4, 0);
    scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.3), cupLight, cupLight.target);

    /* --- hierarchy -------------------------------------------------- */
    const content = new THREE.Group(); // the glass's frame (liquid lives here)
    const spin = new THREE.Group(); // rotates the glass and its logo
    content.add(spin);
    scene.add(content);

    /* --- materials -------------------------------------------------- */
    const glass = keep(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0,
        roughness: 0.015,
        transmission: 1,
        thickness: 0.35,
        ior: 1.52,
        dispersion: 0.25,
        attenuationColor: new THREE.Color("#d3eae1"),
        attenuationDistance: 7,
        specularIntensity: 1,
        envMapIntensity: 1.5,
        side: THREE.DoubleSide,
      }),
    );
    // Clear acrylic/glass for reservoirs: alpha-blended so the water, milk and sugar inside show.
    const clearShell = keep(
      new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        roughness: 0.04,
        metalness: 0,
        transparent: true,
        opacity: 0.2,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.6,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const liquidBody = keep(
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.16,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        specularIntensity: 1,
        envMapIntensity: 1.3,
      }),
    );
    const cremaTex = keep(makeCremaTexture());
    cremaTex.anisotropy = maxAniso;
    const cremaMat = keep(
      new THREE.MeshPhysicalMaterial({
        map: cremaTex,
        roughness: 0.32,
        clearcoat: 0.6,
        clearcoatRoughness: 0.18,
        sheen: 0.5,
        sheenColor: new THREE.Color("#ffd29a"),
        side: THREE.DoubleSide,
      }),
    );
    const foamTex = keep(makeFoamTexture());
    const foamMat = keep(
      new THREE.MeshPhysicalMaterial({
        map: foamTex,
        roughness: 0.6,
        sheen: 1,
        sheenColor: new THREE.Color("#ffffff"),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        side: THREE.DoubleSide,
      }),
    );
    // Streams: golden espresso (like the double-spout reference photo), hot water and milk.
    const streamMats: Record<Pour, THREE.MeshPhysicalMaterial> = {
      coffee: keep(
        new THREE.MeshPhysicalMaterial({
          color: "#c26a22",
          emissive: new THREE.Color("#4a1b04"),
          emissiveIntensity: 0.35,
          roughness: 0.1,
          clearcoat: 1,
          clearcoatRoughness: 0.04,
          sheen: 0.5,
          sheenColor: new THREE.Color("#ffc47a"),
          envMapIntensity: 1.5,
        }),
      ),
      water: keep(
        new THREE.MeshPhysicalMaterial({
          color: "#ffffff",
          roughness: 0.03,
          transmission: 1,
          thickness: 0.06,
          ior: 1.33,
          attenuationColor: new THREE.Color("#cfe9f4"),
          attenuationDistance: 0.6,
        }),
      ),
      milk: keep(
        new THREE.MeshPhysicalMaterial({ color: "#f6f0e4", roughness: 0.3, sheen: 1, sheenColor: new THREE.Color("#ffffff"), clearcoat: 0.4 }),
      ),
    };
    // Machine finishes, after the Litha bean-to-cup machine photo.
    const silver = keep(
      new THREE.MeshPhysicalMaterial({
        color: "#c3c6cb",
        metalness: 1,
        roughness: 0.28,
        anisotropy: 0.7,
        anisotropyRotation: Math.PI / 2,
      }),
    );
    const blackPanel = keep(
      new THREE.MeshPhysicalMaterial({ color: "#17181b", roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 }),
    );
    const blackGlass = keep(new THREE.MeshPhysicalMaterial({ color: "#060708", roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }));
    const chrome = keep(new THREE.MeshPhysicalMaterial({ color: "#f2f4f6", metalness: 1, roughness: 0.07 }));
    const blackMatte = keep(new THREE.MeshStandardMaterial({ color: "#141416", roughness: 0.6 }));
    const grateTex = keep(makeGrateTexture());
    const grate = keep(new THREE.MeshStandardMaterial({ map: grateTex, metalness: 0.5, roughness: 0.35 }));
    const glowMat = keep(
      new THREE.MeshStandardMaterial({ color: "#0b3a24", emissive: new THREE.Color("#2bd46f"), emissiveIntensity: 0.2 }),
    );
    const beanMat = keep(
      new THREE.MeshPhysicalMaterial({ color: "#4a2814", roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 }),
    );
    const groundMat = keep(new THREE.MeshStandardMaterial({ color: "#3a2214", roughness: 1 }));
    const sugarMat = keep(new THREE.MeshPhysicalMaterial({ color: "#fbfaf6", roughness: 0.35, sheen: 0.6, clearcoat: 0.5 }));
    const milkMat = keep(new THREE.MeshPhysicalMaterial({ color: "#f7f3ea", roughness: 0.32, sheen: 1, sheenColor: new THREE.Color("#ffffff") }));
    const waterMat = keep(
      new THREE.MeshPhysicalMaterial({
        color: "#5fb3dc",
        roughness: 0.05,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        clearcoat: 1,
      }),
    );
    const woodTex = keep(makeWoodTexture());
    woodTex.anisotropy = maxAniso;
    woodTex.repeat.set(1.5, 1);
    const wood = keep(new THREE.MeshPhysicalMaterial({ map: woodTex, roughness: 0.45, clearcoat: 0.4 }));
    const shadowTex = keep(makeShadowTexture(0.5));
    const shadowMat = keep(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));

    /* --- counter ---------------------------------------------------- */
    const counter = new THREE.Mesh(keep(new RoundedBoxGeometry(13, 0.4, 7, 3, 0.08)), wood);
    counter.position.set(0, COUNTER_Y - 0.2, -1.2);
    scene.add(counter);
    const shadowPlane = (w: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D = scene) => {
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, d)), shadowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      parent.add(m);
    };

    /* --- the glass -------------------------------------------------- */
    spin.add(new THREE.Mesh(keep(makeGlassGeometry()), glass));
    shadowPlane(3.4, 3.4, 0, BOTTOM - 0.004, 0);

    const LOGO_D = 1.2;
    const LOGO_Y = 0.05;
    const logoGeo = keep(
      new THREE.CylinderGeometry(
        outerRadius(LOGO_Y + LOGO_D / 2) + 0.006,
        outerRadius(LOGO_Y - LOGO_D / 2) + 0.006,
        LOGO_D,
        64,
        1,
        true,
        -LOGO_D / outerRadius(LOGO_Y) / 2,
        LOGO_D / outerRadius(LOGO_Y),
      ),
    );
    logoGeo.translate(0, LOGO_Y, 0);
    const logoMat = keep(
      new THREE.MeshPhysicalMaterial({
        transparent: true,
        roughness: 0.3,
        clearcoat: 0.6,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        opacity: 0,
      }),
    );
    spin.add(new THREE.Mesh(logoGeo, logoMat));

    /* --- bean-to-cup machine --------------------------------------- */
    // Built facing +z with the spout at the origin, then turned about the glass
    // axis so the spout stays centred over the glass. Water and milk are piped
    // inside the body, so no tubes show.
    const machine = new THREE.Group();
    machine.rotation.y = MACHINE_YAW;
    scene.add(machine);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = machine) => {
      const m = new THREE.Mesh(keep(geo), mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    /** Round Litha logo disc (uses the logo texture once it has loaded). */
    const badge = (r: number, x: number, y: number, z: number, parent: THREE.Object3D = machine) => add(new THREE.CircleGeometry(r, 48), logoMat, x, y, z, parent);
    const BODY_H = BODY_TOP - BODY_BOTTOM;
    const BODY_D = 2.6;
    const bodyZ = FACE_Z - BODY_D / 2;
    const FRONT = FACE_Z + 0.05; // front surface of the silver face
    // plinth wide enough for the side reservoirs, with a chrome kick strip
    add(new RoundedBoxGeometry(5.5, 0.3, 5.3, 3, 0.08), blackMatte, 0, BODY_BOTTOM - 0.15, -1.25);
    add(new RoundedBoxGeometry(5.3, 0.05, 0.04, 2, 0.02), chrome, 0, BODY_BOTTOM - 0.11, 1.41);
    // drip tray with white grille, chrome lip and a Litha badge
    add(new RoundedBoxGeometry(2.7, 0.25, 2.7, 3, 0.06), blackMatte, 0, BOTTOM - 0.135, 0);
    const grill = add(new THREE.PlaneGeometry(2.5, 2.5), grate, 0, BOTTOM - 0.009, 0);
    grill.rotation.x = -Math.PI / 2;
    add(new RoundedBoxGeometry(2.76, 0.06, 0.06, 2, 0.025), chrome, 0, BOTTOM - 0.02, 1.36);
    badge(0.095, 0, BOTTOM - 0.15, 1.352);
    // black body with silver front, back and top
    add(new RoundedBoxGeometry(3.5, BODY_H, BODY_D, 4, 0.14), blackPanel, 0, (BODY_TOP + BODY_BOTTOM) / 2, bodyZ);
    add(new RoundedBoxGeometry(3.66, BODY_H + 0.04, 0.3, 4, 0.12), silver, 0, (BODY_TOP + BODY_BOTTOM) / 2, FACE_Z - 0.1);
    add(new RoundedBoxGeometry(3.66, BODY_H + 0.04, 0.3, 4, 0.12), silver, 0, (BODY_TOP + BODY_BOTTOM) / 2, FACE_Z - BODY_D + 0.1);
    add(new RoundedBoxGeometry(3.66, 0.18, BODY_D + 0.04, 3, 0.08), silver, 0, BODY_TOP, bodyZ);
    // thin chrome seams framing the silver face
    for (const x of [-1.84, 1.84]) add(new THREE.BoxGeometry(0.025, BODY_H, 0.03), chrome, x, (BODY_TOP + BODY_BOTTOM) / 2, FRONT - 0.02);
    // white Litha wordmark on the black side panel (above the water tank)
    const wordmarkTex = keep(makeWordmarkTexture());
    wordmarkTex.anisotropy = maxAniso;
    const wordmarkMat = keep(new THREE.MeshBasicMaterial({ map: wordmarkTex, transparent: true, depthWrite: false }));
    const wordmark = add(new THREE.PlaneGeometry(1.9, 1.19), wordmarkMat, 1.756, 2.45, bodyZ + 0.05);
    wordmark.rotation.y = Math.PI / 2;
    // brew head reaching over the glass, with a chrome trim
    add(new RoundedBoxGeometry(1.6, 1.3, 1.6, 4, 0.16), silver, 0, 3.85, -0.5);
    add(new RoundedBoxGeometry(1.64, 0.05, 1.64, 2, 0.02), chrome, 0, 3.22, -0.5);
    // tilted black-glass touchscreen with the ▶❚❚ key — tap it to open the screen
    const screenFrame = add(new RoundedBoxGeometry(1.46, 0.94, 0.07, 3, 0.03), blackGlass, 0, 3.92, 0.33);
    screenFrame.rotation.x = -0.16;
    const PW = 768, PH = 480;
    const { c: panelCanvas, g: pg } = makeCanvas(PW, PH);
    const panelTex = keep(toTexture(panelCanvas));
    panelTex.anisotropy = maxAniso;
    const screenMat = keep(
      new THREE.MeshPhysicalMaterial({
        map: panelTex,
        emissiveMap: panelTex,
        emissive: new THREE.Color("#ffffff"),
        emissiveIntensity: 0.85,
        roughness: 0.12,
        clearcoat: 1,
      }),
    );
    add(new THREE.PlaneGeometry(1.4, 0.875), screenMat, 0, 0, 0.037, screenFrame);
    add(new THREE.BoxGeometry(1.0, 0.022, 0.02), glowMat, 0, 3.36, 0.31); // status LED strip
    // Litha logos on the silver face, either side of the brew head
    badge(0.36, -1.27, 3.9, FRONT + 0.004);
    add(new RoundedBoxGeometry(0.98, 0.64, 0.04, 2, 0.02), blackGlass, 1.27, 3.9, FRONT + 0.02);
    add(new THREE.PlaneGeometry(0.9, 0.56), wordmarkMat, 1.27, 3.9, FRONT + 0.043);
    // spout block: double espresso spout, milk / water outlet, sugar chute
    add(new RoundedBoxGeometry(0.52, 0.16, 0.4, 2, 0.04), chrome, 0, 3.13, 0);
    for (const [x, z] of [NOZZLE.coffeeL, NOZZLE.coffeeR]) add(new THREE.CylinderGeometry(0.042, 0.03, 0.13, 20), chrome, x, NOZZLE_Y + 0.07, z);
    add(new THREE.CylinderGeometry(0.05, 0.04, 0.11, 20), chrome, NOZZLE.center[0], NOZZLE_Y + 0.08, NOZZLE.center[1]);
    const chuteMat = keep(new THREE.MeshPhysicalMaterial({ color: "#e9e9e6", roughness: 0.25, clearcoat: 1 }));
    add(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 16), chuteMat, NOZZLE.sugar[0], NOZZLE_Y + 0.09, NOZZLE.sugar[1]);

    // bean hopper: silver collar, smoked transparent container, black lid
    const hopper = new THREE.Group();
    hopper.position.set(0, HOPPER_Y, HOPPER_Z);
    machine.add(hopper);
    add(new THREE.CylinderGeometry(0.8, 0.82, 0.14, 64), silver, 0, -0.06, 0, hopper);
    add(
      new THREE.CylinderGeometry(0.74, 0.68, HOPPER_H, 64, 1, true),
      keep(
        new THREE.MeshPhysicalMaterial({
          color: "#efe8e2",
          roughness: 0.05,
          transmission: 1,
          thickness: 0.08,
          ior: 1.5,
          attenuationColor: new THREE.Color("#4a3426"),
          attenuationDistance: 2.2,
          clearcoat: 1,
          side: THREE.DoubleSide,
        }),
      ),
      0,
      HOPPER_H / 2,
      0,
      hopper,
    );
    add(new THREE.CylinderGeometry(0.78, 0.78, 0.14, 64), blackPanel, 0, HOPPER_H + 0.05, 0, hopper);
    add(new THREE.CylinderGeometry(0.55, 0.78, 0.12, 64), blackPanel, 0, HOPPER_H + 0.18, 0, hopper);
    shadowPlane(8.5, 7.5, 0, COUNTER_Y + 0.003, -1.3, machine);

    // beans inside the hopper (sorted bottom-up, so lowering the count empties it from the top)
    const beanGeo = keep(makeBeanGeometry());
    const HOPPER_BEANS = 650;
    const hopperBeans = new THREE.InstancedMesh(beanGeo, beanMat, HOPPER_BEANS);
    hopper.add(hopperBeans);
    const randB = mulberry32(5);
    const beans = Array.from({ length: HOPPER_BEANS }, (_, i) => {
      const y = 0.06 + (i / HOPPER_BEANS) * 0.72 + randB() * 0.04;
      const rMax = lerp(0.64, 0.7, y / HOPPER_H);
      return {
        r: Math.sqrt(randB()) * rMax * (i % 3 === 0 ? 1 : 0.97),
        a: randB() * Math.PI * 2,
        y,
        rot: new THREE.Euler(randB() * 6.28, randB() * 6.28, randB() * 6.28),
      };
    });
    const beanDummy = new THREE.Object3D();
    const placeBeans = (t: number, churn: number) => {
      for (let i = 0; i < HOPPER_BEANS; i++) {
        const b = beans[i];
        const jitter = churn * 0.012;
        beanDummy.position.set(
          Math.cos(b.a) * b.r + Math.sin(t * 40 + i) * jitter,
          b.y + Math.cos(t * 37 + i * 1.3) * jitter,
          Math.sin(b.a) * b.r,
        );
        beanDummy.rotation.copy(b.rot);
        beanDummy.updateMatrix();
        hopperBeans.setMatrixAt(i, beanDummy.matrix);
      }
      hopperBeans.instanceMatrix.needsUpdate = true;
    };
    placeBeans(0, 0);

    /* --- side reservoirs: water on the right, milk on the left --------- */
    const RES = { w: 0.64, d: 1.5, h: 2.95, x: 1.83 + 0.05 + 0.32, z: FACE_Z - 0.06 - 0.75 };
    const RES_LIQ = RES.h - 0.22; // tallest the liquid gets
    const makeReservoir = (side: 1 | -1, liquid: THREE.Material, top: THREE.Material, led: string) => {
      const group = new THREE.Group();
      group.position.set(side * RES.x, BODY_BOTTOM + 0.02, RES.z);
      machine.add(group);
      add(new RoundedBoxGeometry(RES.w, RES.h, RES.d, 4, 0.09), clearShell, 0, RES.h / 2, 0, group).renderOrder = 3;
      const fill = add(new THREE.BoxGeometry(RES.w - 0.09, 1, RES.d - 0.09), liquid, 0, 0, 0, group);
      fill.renderOrder = 1;
      const surf = add(new THREE.PlaneGeometry(RES.w - 0.09, RES.d - 0.09), top, 0, 0, 0, group);
      surf.rotation.x = -Math.PI / 2;
      surf.renderOrder = 2;
      add(new RoundedBoxGeometry(RES.w + 0.05, 0.12, RES.d + 0.05, 3, 0.05), chrome, 0, RES.h + 0.04, 0, group);
      add(new RoundedBoxGeometry(0.22, 0.06, 0.32, 2, 0.025), blackPanel, 0, RES.h + 0.12, 0, group);
      add(new RoundedBoxGeometry(RES.w + 0.05, 0.07, RES.d + 0.05, 2, 0.03), chrome, 0, 0.02, 0, group);
      add(
        new THREE.BoxGeometry(RES.w - 0.14, 0.03, 0.02),
        keep(new THREE.MeshStandardMaterial({ color: led, emissive: new THREE.Color(led), emissiveIntensity: 1.6 })),
        0,
        0.12,
        RES.d / 2 + 0.012,
        group,
      );
      return { group, fill, surf };
    };
    const waterTopMat = keep(new THREE.MeshPhysicalMaterial({ color: "#bfe8ff", roughness: 0.05, transparent: true, opacity: 0.7, depthWrite: false, clearcoat: 1 }));
    const milkTopMat = keep(new THREE.MeshPhysicalMaterial({ color: "#fffdf8", roughness: 0.4, sheen: 1 }));
    const waterRes = makeReservoir(1, waterMat, waterTopMat, "#5cc8ff");
    const milkRes = makeReservoir(-1, milkMat, milkTopMat, "#d7ecff");
    // front labels: Litha logo, name and a level scale (redrawn when the logo loads)
    const LW = 220, LH = 1024;
    const drawResLabel = (g: CanvasRenderingContext2D, name: string, sub: string, marks: string[], logo: HTMLImageElement | null) => {
      g.clearRect(0, 0, LW, LH);
      const cx = LW / 2;
      g.fillStyle = "rgba(255,255,255,0.95)";
      g.beginPath();
      g.arc(cx, 112, 86, 0, Math.PI * 2);
      g.fill();
      if (logo) {
        g.save();
        g.beginPath();
        g.arc(cx, 112, 80, 0, Math.PI * 2);
        g.clip();
        g.drawImage(logo, cx - 80, 32, 160, 160);
        g.restore();
      }
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = "rgba(0,0,0,0.55)";
      g.shadowBlur = 6;
      g.fillStyle = "#ffffff";
      g.font = "700 40px Arial, sans-serif";
      g.fillText(name, cx, 238);
      g.font = "500 22px Arial, sans-serif";
      g.fillText(sub, cx, 274);
      // level scale: plane spans y 0.1 … RES.h - 0.1, liquid spans 0.04 … 0.04 + RES_LIQ
      const yOf = (f: number) => (1 - (0.04 + f * RES_LIQ - 0.1) / (RES.h - 0.2)) * LH;
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 3;
      g.textAlign = "left";
      g.font = "600 20px Arial, sans-serif";
      marks.forEach((label, i) => {
        const f = 1 - i / (marks.length - 1);
        const y = yOf(f * 0.98 + 0.02);
        g.beginPath();
        g.moveTo(14, y);
        g.lineTo(label ? 52 : 36, y);
        g.stroke();
        if (label) g.fillText(label, 60, y);
      });
      g.shadowBlur = 0;
    };
    const makeLabel = (side: 1 | -1, name: string, sub: string, marks: string[]) => {
      const { c, g } = makeCanvas(LW, LH);
      const tex = keep(toTexture(c));
      tex.anisotropy = maxAniso;
      const draw = (logo: HTMLImageElement | null) => {
        drawResLabel(g, name, sub, marks, logo);
        tex.needsUpdate = true;
      };
      draw(null);
      const mesh = add(
        new THREE.PlaneGeometry(RES.w - 0.06, RES.h - 0.2),
        keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })),
        0,
        RES.h / 2,
        RES.d / 2 + 0.004,
        side === 1 ? waterRes.group : milkRes.group,
      );
      mesh.renderOrder = 4;
      return draw;
    };
    const redrawLabels = [
      makeLabel(1, "WATER", "filtered", ["MAX", "", "0.9 L", "", "0.6 L", "", "0.3 L", "", "MIN"]),
      makeLabel(-1, "MILK", "fresh · 4 °C", ["MAX", "", "375", "", "250", "", "125", "", "MIN"]),
    ];
    // bubbles rising through the water while the pump runs
    const BUBBLES = 28;
    const bubbleMesh = new THREE.InstancedMesh(
      keep(new THREE.SphereGeometry(0.018, 8, 6)),
      keep(new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false })),
      BUBBLES,
    );
    bubbleMesh.renderOrder = 2;
    bubbleMesh.frustumCulled = false;
    waterRes.group.add(bubbleMesh);
    const bubbles = Array.from({ length: BUBBLES }, () => ({
      x: (Math.random() - 0.5) * (RES.w - 0.16),
      z: (Math.random() - 0.5) * (RES.d - 0.16),
      y: Math.random(),
      s: 0.5 + Math.random() * 0.9,
      v: 0.25 + Math.random() * 0.35,
    }));

    // sugar canister on top of the machine
    const sugarJar = new THREE.Group();
    sugarJar.position.set(-1.0, BODY_TOP + 0.09, FACE_Z - 0.62);
    machine.add(sugarJar);
    const SUGAR_H = 0.62;
    add(new THREE.CylinderGeometry(0.33, 0.33, 0.06, 48), chrome, 0, 0.03, 0, sugarJar);
    const sugarFillMesh = add(new THREE.CylinderGeometry(0.28, 0.28, 1, 40), sugarMat, 0, 0, 0, sugarJar);
    add(new THREE.CylinderGeometry(0.31, 0.31, SUGAR_H + 0.06, 48, 1, true), clearShell, 0, 0.06 + (SUGAR_H + 0.06) / 2, 0, sugarJar).renderOrder = 3;
    add(new THREE.CylinderGeometry(0.33, 0.33, 0.08, 48), chrome, 0, SUGAR_H + 0.16, 0, sugarJar);
    add(new THREE.SphereGeometry(0.07, 20, 14), chrome, 0, SUGAR_H + 0.24, 0, sugarJar);
    {
      const L = 1.25;
      const band = new THREE.CylinderGeometry(0.315, 0.315, 0.38, 32, 1, true, -L / 2, L);
      add(band, logoMat, 0, 0.06 + SUGAR_H * 0.52, 0, sugarJar).renderOrder = 4;
    }

    /* --- Litha bag of beans, ground coffee and loose beans ---------- */
    const bagGroup = new THREE.Group();
    bagGroup.position.set(-4.35, COUNTER_Y, 0.75);
    bagGroup.rotation.y = 0.38;
    scene.add(bagGroup);
    const { c: bagCanvas, g: bagG } = makeCanvas(512, 768);
    drawBag(bagG, null);
    const bagTex = keep(toTexture(bagCanvas));
    bagTex.anisotropy = maxAniso;
    const bagGreen = keep(new THREE.MeshPhysicalMaterial({ color: LITHA_GREEN, roughness: 0.5, clearcoat: 0.3 }));
    const bagWhite = keep(new THREE.MeshPhysicalMaterial({ color: "#f3f3f0", roughness: 0.5, clearcoat: 0.3 }));
    const bagFront = keep(new THREE.MeshPhysicalMaterial({ map: bagTex, roughness: 0.45, clearcoat: 0.4 }));
    const bag = new THREE.Mesh(keep(new THREE.BoxGeometry(1.5, 2.25, 0.9)), [bagGreen, bagGreen, bagWhite, bagGreen, bagFront, bagGreen]);
    bag.position.y = 2.25 / 2;
    bagGroup.add(bag);
    add(new THREE.BoxGeometry(1.56, 0.12, 0.2), bagWhite, 0, 2.29, 0, bagGroup); // sealed top
    shadowPlane(2.6, 2.0, 0, 0.003, 0, bagGroup);

    const pileGeo = keep(new THREE.ConeGeometry(0.62, 0.26, 48, 6));
    {
      const rand = mulberry32(9);
      const p = pileGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y > -0.13) p.setY(i, y + (rand() - 0.5) * 0.04);
        p.setX(i, p.getX(i) * (1 + (rand() - 0.5) * 0.12));
        p.setZ(i, p.getZ(i) * (1 + (rand() - 0.5) * 0.12));
      }
      pileGeo.computeVertexNormals();
    }
    const pile = new THREE.Mesh(pileGeo, groundMat);
    pile.position.set(-3.3, COUNTER_Y + 0.13, 1.9);
    scene.add(pile);
    const looseBeans = new THREE.InstancedMesh(beanGeo, beanMat, 9);
    {
      const rand = mulberry32(17);
      for (let i = 0; i < 9; i++) {
        beanDummy.position.set(-4.4 + rand() * 1.8, COUNTER_Y + 0.035, 1.6 + rand() * 0.9);
        beanDummy.rotation.set(Math.PI, rand() * 6.28, 0);
        beanDummy.updateMatrix();
        looseBeans.setMatrixAt(i, beanDummy.matrix);
      }
    }
    scene.add(looseBeans);

    let panelKey = "";
    const img = new Image();
    let logoReady = false;
    img.onload = () => {
      if (disposed) return;
      const tex = keep(makeLogoTexture(img, maxAniso));
      logoMat.map = tex;
      logoMat.opacity = 1;
      logoMat.needsUpdate = true;
      drawBag(bagG, img);
      bagTex.needsUpdate = true;
      for (const draw of redrawLabels) draw(img);
      logoReady = true;
      panelKey = "";
    };
    img.src = logoSrc;

    /* --- liquid ----------------------------------------------------- */
    const SEG = 72;
    const RINGS = 22;
    const ROWS = 12;
    const NR = ROWS + 3; // two extra rows make the crema / foam band

    const surfGeo = keep(new THREE.BufferGeometry());
    const surfPos = new Float32Array((1 + RINGS * SEG) * 3);
    const surfUv = new Float32Array((1 + RINGS * SEG) * 2);
    surfUv.set([0.5, 0.5], 0);
    {
      const idx: number[] = [];
      const v = (ring: number, s: number) => 1 + (ring - 1) * SEG + (s % SEG);
      for (let r = 1; r <= RINGS; r++)
        for (let s = 0; s < SEG; s++) {
          const a = (s / SEG) * Math.PI * 2;
          const f = r / RINGS;
          surfUv.set([0.5 + 0.5 * f * Math.cos(a), 0.5 + 0.5 * f * Math.sin(a)], v(r, s) * 2);
        }
      for (let s = 0; s < SEG; s++) idx.push(0, v(1, s + 1), v(1, s));
      for (let r = 1; r < RINGS; r++)
        for (let s = 0; s < SEG; s++) {
          const a = v(r, s), b = v(r, s + 1), c = v(r + 1, s), d = v(r + 1, s + 1);
          idx.push(a, b, c, b, d, c);
        }
      surfGeo.setIndex(idx);
    }
    surfGeo.setAttribute("position", new THREE.BufferAttribute(surfPos, 3));
    surfGeo.setAttribute("uv", new THREE.BufferAttribute(surfUv, 2));
    const surface = new THREE.Mesh(surfGeo, cremaMat);
    const foamSurface = new THREE.Mesh(surfGeo, foamMat);
    foamSurface.renderOrder = 1;

    const bodyGeo = keep(new THREE.BufferGeometry());
    const bodyPos = new Float32Array((SEG + 1) * NR * 3);
    const bodyNrm = new Float32Array((SEG + 1) * NR * 3);
    const bodyCol = new Float32Array((SEG + 1) * NR * 3);
    {
      const idx: number[] = [];
      for (let s = 0; s <= SEG; s++) {
        const ang = (s / SEG) * Math.PI * 2;
        const n = new THREE.Vector3(Math.cos(ang), -TAPER, Math.sin(ang)).normalize();
        for (let r = 0; r < NR; r++) bodyNrm.set([n.x, n.y, n.z], (s * NR + r) * 3);
      }
      for (let s = 0; s < SEG; s++)
        for (let r = 0; r < NR - 1; r++) {
          const a = s * NR + r;
          const b = (s + 1) * NR + r;
          idx.push(a, a + 1, b, b, a + 1, b + 1);
        }
      bodyGeo.setIndex(idx);
    }
    bodyGeo.setAttribute("position", new THREE.BufferAttribute(bodyPos, 3));
    bodyGeo.setAttribute("normal", new THREE.BufferAttribute(bodyNrm, 3));
    bodyGeo.setAttribute("color", new THREE.BufferAttribute(bodyCol, 3));
    const body = new THREE.Mesh(bodyGeo, liquidBody);

    const baseGeo = keep(new THREE.CircleGeometry(innerRadius(LIQ_BOTTOM), SEG));
    baseGeo.rotateX(Math.PI / 2);
    const baseCol = new Float32Array(baseGeo.attributes.position.count * 3);
    baseGeo.setAttribute("color", new THREE.BufferAttribute(baseCol, 3));
    const base = new THREE.Mesh(baseGeo, liquidBody);
    base.position.y = LIQ_BOTTOM;

    const liquid = new THREE.Group();
    liquid.add(surface, foamSurface, body, base);
    surface.frustumCulled = foamSurface.frustumCulled = body.frustumCulled = false;
    content.add(liquid);

    // sugar that lands in the empty glass, dissolving once coffee arrives
    const sugarPileMesh = new THREE.Mesh(keep(new THREE.ConeGeometry(0.32, 0.1, 32)), sugarMat);
    sugarPileMesh.position.y = LIQ_BOTTOM + 0.05;
    content.add(sugarPileMesh);

    // colour palette for the liquid
    const C = {
      cremaLow: new THREE.Color("#8a4618"),
      cremaTop: new THREE.Color("#e39c45"),
      foamLow: new THREE.Color("#dcc7a8"),
      foamTop: new THREE.Color("#fbf6ee"),
    };
    const colBody = new THREE.Color();
    const colDeep = new THREE.Color();
    const colLow = new THREE.Color();
    const colTop = new THREE.Color();
    const tmpC = new THREE.Color();

    /* --- streams: double espresso spout + centre outlet -------------- */
    const S_RAD = 12;
    const S_LEN = 44;
    const makeStream = () => {
      const geo = keep(new THREE.BufferGeometry());
      const pos = new Float32Array((S_LEN + 1) * (S_RAD + 1) * 3);
      const nrm = new Float32Array((S_LEN + 1) * (S_RAD + 1) * 3);
      const idx: number[] = [];
      const v = (j: number, i: number) => j * (S_RAD + 1) + i;
      for (let j = 0; j <= S_LEN; j++)
        for (let i = 0; i <= S_RAD; i++) {
          const a = (i / S_RAD) * Math.PI * 2;
          nrm.set([Math.cos(a), 0, Math.sin(a)], v(j, i) * 3);
        }
      for (let j = 0; j < S_LEN; j++)
        for (let i = 0; i < S_RAD; i++) {
          const lo = v(j + 1, i), up = v(j, i), lo2 = v(j + 1, i + 1), up2 = v(j, i + 1);
          idx.push(lo, up, lo2, lo2, up, up2);
        }
      geo.setIndex(idx);
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
      const mesh = new THREE.Mesh(geo, streamMats.coffee);
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, geo, pos };
    };
    const streams = [makeStream(), makeStream()];
    const CONVERGE = 0.3;
    /** World (x, z) where a stream from local nozzle (nx, nz) is after falling `fallen`. */
    const streamXZ = (nx: number, nz: number, fallen: number, converge: number): [number, number] => {
      const [wx, wz] = toWorld(nx, nz);
      const k = 1 - converge * clamp01(fallen / 2.6);
      return [wx * k, wz * k];
    };
    const writeStream = (s: (typeof streams)[number], nx: number, nz: number, r0: number, converge: number, t: number, seed: number) => {
      for (let j = 0; j <= S_LEN; j++) {
        const y = lerp(sim.tailY, sim.headY, j / S_LEN);
        const fallen = NOZZLE_Y - y;
        const [cx, cz] = streamXZ(nx, nz, fallen, converge);
        let r = r0 / Math.pow(1 + fallen * 0.7, 0.3);
        r *= 1 + 0.1 * Math.sin(t * 38 - y * 26 + seed) + 0.05 * Math.sin(t * 61 - y * 47 + seed);
        const wob = 0.0035 * Math.min(1, fallen);
        const ox = cx + Math.sin(t * 21 + y * 9 + seed) * wob;
        const oz = cz + Math.cos(t * 17 + y * 7 + seed) * wob;
        for (let i = 0; i <= S_RAD; i++) {
          const a = (i / S_RAD) * Math.PI * 2;
          const k = (j * (S_RAD + 1) + i) * 3;
          s.pos[k] = ox + Math.cos(a) * r;
          s.pos[k + 1] = y;
          s.pos[k + 2] = oz + Math.sin(a) * r;
        }
      }
      s.geo.attributes.position.needsUpdate = true;
    };

    /* --- splash droplets ------------------------------------------- */
    const DROPS = 80;
    const dropMesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.018, 8, 6)), streamMats.coffee, DROPS);
    dropMesh.frustumCulled = false;
    scene.add(dropMesh);
    const drops = Array.from({ length: DROPS }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 }));
    const dummy = new THREE.Object3D();
    const spawnDrop = (p: THREE.Vector3, v: THREE.Vector3, s = 1) => {
      const d = drops.find((x) => !x.alive);
      if (!d) return;
      d.alive = true;
      d.p.copy(p);
      d.v.copy(v);
      d.s = s;
    };

    /* --- sugar crystals -------------------------------------------- */
    const CRYSTALS = 220;
    const crystalMesh = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.024, 0.024, 0.024)), sugarMat, CRYSTALS);
    crystalMesh.frustumCulled = false;
    scene.add(crystalMesh);
    const crystals = Array.from({ length: CRYSTALS }, () => ({
      alive: false,
      p: new THREE.Vector3(),
      v: new THREE.Vector3(),
      rot: new THREE.Euler(),
    }));

    /* --- steam ------------------------------------------------------ */
    const steamTex = keep(makeSteamTexture());
    const steam = Array.from({ length: 26 }, (_, i) => {
      const mat = keep(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0, color: "#fffaf2" }));
      const sprite = new THREE.Sprite(mat);
      scene.add(sprite);
      return { sprite, mat, age: (i / 26) * 3, seed: Math.random() * 10 };
    });
    const STEAM_LIFE = 3;

    /* --- simulation state ------------------------------------------ */
    const ripples = new Ripples();
    const lv: Levels = { ...levelsStore.get() };
    const noComp = () => ({ coffee: 0, water: 0, milk: 0 });
    const sim = {
      phase: "idle" as Phase,
      phaseT: 0,
      order: null as Order | null,
      steps: [] as Step[],
      stepIdx: -1,
      // the glass starts with an americano in it
      comp: { coffee: 50, water: 180, milk: 0 },
      emptyComp: noComp(),
      strength: 3,
      bubbles: 0,
      fill: 230 / CUP_ML,
      emptyFrom: 0,
      foam: 0,
      nextFoam: 0,
      kind: "coffee" as Pour,
      streamOn: false,
      stopped: false,
      freshShot: false,
      headY: NOZZLE_Y,
      headV: 0,
      tailY: NOZZLE_Y,
      tailV: 0,
      stepTarget: 0,
      stepPoured: 0,
      pourTarget: 1,
      poured: 0,
      grindFrom: 0,
      grindNeed: 0,
      grindTime: 2.4,
      sugarTotal: 0,
      sugarSpawned: 0,
      sugarFrom: 0,
      sugarPile: 0,
      bar: 0,
      glow: 0,
      churn: 0,
      steam: 0,
      crema: 0.06,
      drips: [] as number[],
      stepPct: 0,
      pourPct: 0,
      levelsT: 0,
    };
    const fillOf = () => (sim.comp.coffee + sim.comp.water + sim.comp.milk) / CUP_ML;

    let lastUi: UiState = { phase: "idle", stepPct: 0, pourPct: 0, from: "idle" };
    let fromPhase: Phase = "idle";
    const pushUi = () => {
      const next: UiState = { phase: sim.phase, stepPct: Math.round(sim.stepPct), pourPct: Math.round(sim.pourPct), from: fromPhase };
      if (next.phase !== lastUi.phase || next.stepPct !== lastUi.stepPct || next.pourPct !== lastUi.pourPct) {
        lastUi = next;
        setUi(next);
      }
    };
    const pushLevels = () => {
      const cur = levelsStore.get();
      if ((Object.keys(lv) as ResourceKey[]).some((k) => Math.abs(cur[k] - lv[k]) > 1e-3)) levelsStore.set({ ...lv });
    };
    const go = (p: Phase) => {
      // remember the last working step, so a stopped brew can show where it stopped
      if (p !== "finishing" && p !== "stopped" && p !== "ready") fromPhase = p;
      sim.phase = p;
      sim.phaseT = 0;
      sim.stepPct = 0;
      pushLevels();
      pushUi();
    };
    const resetStream = () => {
      sim.headY = sim.tailY = NOZZLE_Y;
      sim.headV = sim.tailV = 0;
    };
    const startStep = (s: Step) => {
      const r = sim.order!.recipe;
      if (s === "sugar") {
        sim.sugarTotal = r.sugar * SUGAR_PER_PORTION;
        sim.sugarSpawned = 0;
        sim.sugarFrom = lv.sugar;
      } else if (s === "grinding") {
        sim.grindNeed = beansFor(r);
        sim.grindFrom = lv.beans;
        sim.grindTime = 1.6 + r.strength * 0.3;
      } else if (s === "coffee" || s === "water" || s === "milk") {
        sim.kind = s;
        sim.streamOn = true;
        resetStream();
        sim.stepTarget = r[s];
        sim.stepPoured = 0;
        if (s === "coffee") sim.freshShot = true;
        for (const st of streams) st.mesh.material = streamMats[s];
        dropMesh.material = streamMats[s];
      }
      go(s);
    };
    const nextStep = () => {
      sim.stepIdx++;
      if (sim.stopped) return go("stopped");
      if (sim.stepIdx >= sim.steps.length) {
        sim.drips = [0.45, 1.0];
        return go("finishing");
      }
      startStep(sim.steps[sim.stepIdx]);
    };
    const cutStream = () => {
      sim.streamOn = false;
      sim.tailV = 0;
    };

    brewRef.current = (o: Order) => {
      // Ignore presses while a brew is running: no overlapping sequences.
      if (isBusy(sim.phase)) return;
      Object.assign(lv, levelsStore.get());
      sim.order = o;
      sim.steps = stepsFor(o.recipe);
      sim.stepIdx = -1;
      sim.emptyFrom = sim.fill;
      sim.emptyComp = { ...sim.comp };
      sim.freshShot = false;
      sim.stopped = false;
      sim.poured = 0;
      sim.pourPct = 0;
      sim.pourTarget = Math.max(1, totalMl(o.recipe));
      sim.nextFoam = o.recipe.milk > 0 ? Math.max(drinkById(o.drinkId).foam, 0.3) : 0;
      go("emptying");
    };
    stopRef.current = () => {
      if (!isBusy(sim.phase) || sim.phase === "finishing") return;
      sim.stopped = true;
      if (POURS.includes(sim.phase)) {
        if (sim.streamOn) cutStream(); // the tail of the stream still falls into the glass
      } else go("stopped");
    };

    const levelOf = (fill: number) => lerp(MIN_LEVEL, MAX_LEVEL, fill);
    const surfaceY = (level: number, x: number, z: number) => level + ripples.sample(x, z);
    const impactY = () => (sim.fill > 0.01 ? surfaceY(levelOf(sim.fill), 0, 0) : LIQ_BOTTOM + sim.sugarPile * 0.02);

    /* --- machine touchscreen mirror ---------------------------------- */
    const drawPanel = () => {
      const phase = sim.phase;
      const pct = POURS.includes(phase) || phase === "finishing" || phase === "ready" || phase === "stopped" ? Math.round(sim.pourPct) : Math.round(sim.stepPct);
      const notice = machineNotice(lv);
      const status = phase === "idle" ? notice.message : statusText(phase, sim.order, Math.round(sim.pourPct));
      const keyNow = `${phase}|${pct}|${status}|${sim.order?.name}|${notice.tone}|${logoReady}|${openRef.current}`;
      if (keyNow === panelKey) return;
      panelKey = keyNow;
      const g = pg;
      g.fillStyle = "#060708";
      g.fillRect(0, 0, PW, PH);
      const sx = 26, sy = 26, sw = 560, sh = PH - 52;
      g.save();
      g.beginPath();
      g.roundRect(sx, sy, sw, sh, 16);
      g.clip();
      g.fillStyle = "#4a4038";
      g.fillRect(sx, sy, sw, sh);
      g.fillStyle = "#56493f";
      g.beginPath();
      g.moveTo(sx, sy + sh * 0.68);
      g.bezierCurveTo(sx + sw * 0.25, sy + sh * 0.42, sx + sw * 0.5, sy + sh * 0.95, sx + sw, sy + sh * 0.48);
      g.lineTo(sx + sw, sy + sh);
      g.lineTo(sx, sy + sh);
      g.fill();
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.font = "400 25px Arial, sans-serif";
      g.fillStyle = notice.tone === "empty" && phase === "idle" ? "#ffb4a6" : notice.tone === "low" && phase === "idle" ? "#ffd58a" : "rgba(255,255,255,0.9)";
      g.fillText(status.length > 38 ? `${status.slice(0, 37)}…` : status, sx + 22, sy + 34);
      g.textAlign = "center";
      const cx = sx + sw / 2;
      if (phase === "idle") {
        const lr = 92, ly = sy + sh * 0.44;
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(cx, ly, lr + 6, 0, Math.PI * 2);
        g.fill();
        if (logoReady) {
          g.save();
          g.beginPath();
          g.arc(cx, ly, lr, 0, Math.PI * 2);
          g.clip();
          g.drawImage(img, cx - lr, ly - lr, lr * 2, lr * 2);
          g.restore();
        }
        g.fillStyle = "#ffffff";
        g.font = "500 30px Arial, sans-serif";
        g.fillText(openRef.current ? "Choose your coffee" : "Touch to order", cx, sy + sh * 0.85);
      } else {
        g.fillStyle = "rgba(255,255,255,0.85)";
        g.font = "300 36px Arial, sans-serif";
        g.fillText(sim.order?.name ?? "", cx, sy + 96);
        g.fillStyle = phase === "stopped" ? "#ffb4a6" : phase === "ready" ? "#9ff0bf" : "#ffffff";
        g.font = "200 120px Arial, sans-serif";
        g.fillText(phase === "ready" ? "✓" : `${pct}%`, cx, sy + 210);
        const bw = sw - 120, bx = sx + 60, by = sy + sh - 74;
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.beginPath();
        g.roundRect(bx, by, bw, 12, 6);
        g.fill();
        const grad = g.createLinearGradient(bx, 0, bx + bw, 0);
        grad.addColorStop(0, "#8a4a1c");
        grad.addColorStop(0.6, "#c9802e");
        grad.addColorStop(1, "#f2c98d");
        g.fillStyle = phase === "stopped" ? "#ff9f8f" : grad;
        g.beginPath();
        g.roundRect(bx, by, Math.max(12, (bw * pct) / 100), 12, 6);
        g.fill();
      }
      g.restore();
      // ▶❚❚ key on the black glass
      const kx = 678, ky = PH / 2;
      g.strokeStyle = isBusy(phase) ? "#ff9f8f" : "rgba(255,255,255,0.9)";
      g.fillStyle = g.strokeStyle;
      g.lineWidth = 5;
      g.beginPath();
      g.arc(kx, ky, 46, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(kx - 22, ky - 18);
      g.lineTo(kx - 2, ky);
      g.lineTo(kx - 22, ky + 18);
      g.fill();
      g.fillRect(kx + 6, ky - 18, 6, 36);
      g.fillRect(kx + 18, ky - 18, 6, 36);
      panelTex.needsUpdate = true;
    };

    /* --- resize ----------------------------------------------------- */
    // The camera frames the area the touchscreen leaves free (left of it, or above it on
    // narrow screens) and glides there when the screen opens or closes.
    const view = { w: 1, h: 1, fw: 0, fh: 0, tw: 1, th: 1 };
    const applyCamera = () => {
      camera.aspect = view.fw / view.fh;
      camera.setViewOffset(view.fw, view.fh, 0, 0, view.w, view.h);
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const dist = Math.max(6.2 / tanHalf, 5.6 / (tanHalf * camera.aspect));
      camera.position.set(0, 3.4, dist);
      camera.lookAt(lookAt);
      camera.updateProjectionMatrix();
    };
    const resize = () => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      view.w = w;
      view.h = h;
      view.tw = w;
      view.th = h;
      const column = panelRef.current?.parentElement;
      if (openRef.current && column) {
        const pr = column.getBoundingClientRect();
        const mr = mount.getBoundingClientRect();
        if (pr.width < mr.width * 0.75) view.tw = Math.max(w * 0.4, pr.left - mr.left);
        else view.th = Math.max(h * 0.35, pr.top - mr.top);
      }
      if (!view.fw) {
        view.fw = view.tw;
        view.fh = view.th;
      }
      applyCamera();
    };
    relayoutRef.current = resize;

    // Tap the machine's screen to open the touchscreen.
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onScreen = (e: PointerEvent | MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObject(screenFrame, true).length > 0;
    };
    const onPointerMove = (e: PointerEvent) => {
      renderer.domElement.style.cursor = onScreen(e) ? "pointer" : "";
    };
    const onCanvasClick = (e: MouseEvent) => {
      if (onScreen(e)) openScreenRef.current();
    };
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("click", onCanvasClick);
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    // The panel moves (side ↔ bottom) without always changing size, so watch its column too.
    if (panelRef.current?.parentElement) ro.observe(panelRef.current.parentElement);
    resize();
    const settle = requestAnimationFrame(resize);

    /* --- loop ------------------------------------------------------- */
    const start = performance.now();
    let last = start;
    let simAcc = 0;
    let spinAngle = 0;
    const speed = reduceMotion ? 0.35 : 1;
    const tmpP = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const [sugarX, sugarZ] = toWorld(NOZZLE.sugar[0], NOZZLE.sugar[1]);

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - start) / 1000;
      sim.phaseT += dt;
      const busy = isBusy(sim.phase);
      if (!busy) Object.assign(lv, levelsStore.get());

      if (Math.abs(view.fw - view.tw) > 0.5 || Math.abs(view.fh - view.th) > 0.5) {
        const k = Math.min(1, dt * 5);
        view.fw += (view.tw - view.fw) * k;
        view.fh += (view.th - view.fh) * k;
        applyCamera();
      }

      spinAngle += dt * 0.9 * speed;
      spin.rotation.y = spinAngle;

      /* ---- brew state machine ---- */
      switch (sim.phase) {
        case "emptying": {
          const dur = Math.max(0.4, EMPTY_TIME * sim.emptyFrom);
          const u = clamp01(sim.phaseT / dur);
          const keepShare = 1 - ease(u);
          sim.comp.coffee = sim.emptyComp.coffee * keepShare;
          sim.comp.water = sim.emptyComp.water * keepShare;
          sim.comp.milk = sim.emptyComp.milk * keepShare;
          sim.stepPct = u * 100;
          if (fillOf() > 0.01 && Math.random() < 0.3) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * 0.5;
            ripples.drop(Math.cos(a) * r, Math.sin(a) * r, 0.12, -0.004);
          }
          if (u >= 1) {
            sim.comp = noComp();
            sim.foam = sim.nextFoam;
            sim.strength = sim.order?.recipe.strength ?? 3;
            sim.crema = 0;
            sim.sugarPile = 0;
            nextStep();
          }
          break;
        }
        case "sugar": {
          const want = Math.min(sim.sugarTotal, Math.floor(sim.phaseT * SUGAR_RATE));
          while (sim.sugarSpawned < want) {
            sim.sugarSpawned++;
            const c = crystals.find((x) => !x.alive);
            if (!c) break;
            c.alive = true;
            c.p.set(sugarX + (Math.random() - 0.5) * 0.03, NOZZLE_Y + 0.02, sugarZ + (Math.random() - 0.5) * 0.03);
            c.v.set((Math.random() - 0.5) * 0.25, -0.4 - Math.random() * 0.4, (Math.random() - 0.5) * 0.25);
            c.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
          }
          lv.sugar = Math.max(0, sim.sugarFrom - sim.sugarSpawned / SUGAR_PER_PORTION);
          sim.stepPct = (sim.sugarSpawned / Math.max(1, sim.sugarTotal)) * 100;
          if (sim.sugarSpawned >= sim.sugarTotal && !crystals.some((c) => c.alive)) {
            lv.sugar = Math.max(0, sim.sugarFrom - sim.sugarTotal / SUGAR_PER_PORTION);
            nextStep();
          }
          break;
        }
        case "grinding": {
          const u = clamp01(sim.phaseT / sim.grindTime);
          lv.beans = Math.max(0, sim.grindFrom - sim.grindNeed * u);
          sim.stepPct = u * 100;
          if (u >= 1) nextStep();
          break;
        }
        case "heating":
          sim.stepPct = clamp01(sim.phaseT / HEAT_TIME) * 100;
          if (sim.phaseT >= HEAT_TIME) nextStep();
          break;
        case "coffee":
        case "water":
        case "milk": {
          const kind = sim.phase;
          if (sim.streamOn) {
            if (sim.headY <= impactY() + 0.001) {
              const ramp = Math.min(1, sim.phaseT / 0.5);
              const ml = Math.min(sim.stepTarget - sim.stepPoured, RATE[kind] * dt * ramp);
              sim.stepPoured += ml;
              sim.poured += ml;
              sim.comp[kind] += ml;
              if (kind === "milk") lv.milk = Math.max(0, lv.milk - ml);
              else lv.water = Math.max(0, lv.water - ml);
              if (sim.stepPoured >= sim.stepTarget - 1e-3) cutStream();
            }
          } else if (sim.tailY <= sim.headY + 0.001) {
            if (sim.stopped) {
              sim.drips = [0.5];
              go("finishing");
            } else nextStep();
          }
          sim.stepPct = (sim.stepPoured / Math.max(1, sim.stepTarget)) * 100;
          break;
        }
        case "finishing":
          if (sim.phaseT > 1.2) go(sim.stopped ? "stopped" : "ready");
          break;
      }
      sim.fill = Math.min(1, fillOf());
      sim.pourPct = sim.phase === "ready" ? 100 : (sim.poured / sim.pourTarget) * 100;
      sim.levelsT += dt;
      if (busy && sim.levelsT > 0.25) {
        sim.levelsT = 0;
        pushLevels();
      }
      pushUi();

      /* ---- machine feedback: grinder buzz, LED, reservoirs ---- */
      const active = busy && sim.phase !== "emptying";
      const grinding = sim.phase === "grinding";
      const vibration = settingsStore.get().vibration;
      sim.churn += ((grinding ? 1 : 0) - sim.churn) * Math.min(1, dt * 6);
      const targetBar = sim.phase === "heating" ? 9 * ease(clamp01(sim.phaseT / HEAT_TIME)) : sim.streamOn ? 9 : 0;
      sim.bar += (targetBar - sim.bar) * Math.min(1, dt * 5);
      sim.glow += ((active ? 1 : 0) - sim.glow) * Math.min(1, dt * 4);
      glowMat.emissiveIntensity = 0.2 + sim.glow * (2 + Math.sin(t * 7) * (grinding ? 0.8 : 0.2));
      const shake = vibration ? sim.churn : 0;
      machine.position.set(Math.sin(t * 90) * 0.006 * shake, Math.cos(t * 77) * 0.004 * shake, Math.sin(t * 63) * 0.003 * shake);
      content.position.set(Math.sin(t * 83) * 0.002 * shake, 0, 0);
      if (sim.churn > 0.01) {
        for (const b of beans) {
          b.a += dt * sim.churn * (1.6 - b.y * 1.3);
          b.rot.x += dt * sim.churn * 3;
        }
        placeBeans(t, sim.churn);
      }
      hopperBeans.count = Math.round(HOPPER_BEANS * clamp01(lv.beans / CAPACITY.beans));
      const wl = clamp01(lv.water / CAPACITY.water);
      const setLevel = (res: typeof waterRes, frac: number) => {
        const lh = RES_LIQ * frac;
        res.fill.visible = res.surf.visible = frac > 0.002;
        res.fill.scale.y = Math.max(0.001, lh);
        res.fill.position.y = 0.05 + lh / 2;
        res.surf.position.y = 0.051 + lh;
      };
      setLevel(waterRes, wl);
      // bubbles rise through the water while the pump draws from it
      const pumping = sim.phase === "heating" || (sim.streamOn && sim.kind !== "milk");
      sim.bubbles += ((pumping ? 1 : 0) - sim.bubbles) * Math.min(1, dt * 3);
      for (let i = 0; i < BUBBLES; i++) {
        const b = bubbles[i];
        b.y += dt * b.v * (0.3 + sim.bubbles);
        if (b.y > 1) b.y -= 1;
        dummy.position.set(b.x + Math.sin(t * 3 + i) * 0.01, 0.06 + b.y * RES_LIQ * wl, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(sim.bubbles > 0.02 && wl > 0.02 ? b.s * sim.bubbles : 0);
        dummy.updateMatrix();
        bubbleMesh.setMatrixAt(i, dummy.matrix);
      }
      bubbleMesh.instanceMatrix.needsUpdate = true;
      const ml = clamp01(lv.milk / CAPACITY.milk);
      setLevel(milkRes, ml);
      const sl = clamp01(lv.sugar / CAPACITY.sugar);
      sugarFillMesh.visible = sl > 0.002;
      sugarFillMesh.scale.y = Math.max(0.001, SUGAR_H * sl);
      sugarFillMesh.position.y = 0.06 + (SUGAR_H * sl) / 2;
      drawPanel();

      /* ---- streams (head falls, tail falls after cut-off) ---- */
      const floorY = impactY();
      if (sim.streamOn) {
        sim.tailY = NOZZLE_Y;
        sim.headV += GRAVITY * dt;
        sim.headY = Math.max(floorY, sim.headY - sim.headV * dt);
      } else {
        sim.tailV += GRAVITY * dt;
        sim.tailY = Math.max(floorY, sim.tailY - sim.tailV * dt);
        sim.headY = floorY;
      }
      const pouring = POURS.includes(sim.phase);
      const streamVisible = pouring && sim.tailY - sim.headY > 0.002;
      const isCoffee = sim.kind === "coffee";
      streams[0].mesh.visible = streamVisible;
      streams[1].mesh.visible = streamVisible && isCoffee;
      const fallTotal = NOZZLE_Y - floorY;
      const impacts: [number, number][] = [];
      if (streamVisible) {
        if (isCoffee) {
          writeStream(streams[0], NOZZLE.coffeeL[0], NOZZLE.coffeeL[1], 0.027, CONVERGE, t, 0);
          writeStream(streams[1], NOZZLE.coffeeR[0], NOZZLE.coffeeR[1], 0.027, CONVERGE, t, 2.1);
          impacts.push(streamXZ(NOZZLE.coffeeL[0], NOZZLE.coffeeL[1], fallTotal, CONVERGE));
          impacts.push(streamXZ(NOZZLE.coffeeR[0], NOZZLE.coffeeR[1], fallTotal, CONVERGE));
        } else {
          writeStream(streams[0], NOZZLE.center[0], NOZZLE.center[1], sim.kind === "milk" ? 0.05 : 0.042, 0, t, 1);
          impacts.push(streamXZ(NOZZLE.center[0], NOZZLE.center[1], fallTotal, 0));
        }
      }
      const hitting = streamVisible && sim.headY <= floorY + 0.001;

      /* ---- splash where the streams enter the glass ---- */
      if (hitting) {
        for (const [ix, iz] of impacts) {
          ripples.drop(ix, iz, 0.09, isCoffee ? -0.008 : -0.012);
          if (Math.random() < 0.4) {
            const a = Math.random() * Math.PI * 2;
            ripples.drop(ix + Math.cos(a) * 0.1, iz + Math.sin(a) * 0.1, 0.06, 0.003);
          }
          if (Math.random() < 0.7) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.25 + Math.random() * 0.5;
            tmpP.set(ix + Math.cos(a) * 0.03, floorY + 0.01, iz + Math.sin(a) * 0.03);
            tmpV.set(Math.cos(a) * sp, 0.6 + Math.random() * 0.8, Math.sin(a) * sp);
            spawnDrop(tmpP, tmpV, 0.5 + Math.random() * 0.6);
          }
        }
      }
      if (sim.phase === "finishing" || sim.phase === "ready" || sim.phase === "stopped") {
        while (sim.drips.length && sim.phaseT >= sim.drips[0]) {
          sim.drips.shift();
          const [dx, dz] = toWorld(sim.kind === "coffee" ? NOZZLE.coffeeR[0] : NOZZLE.center[0], sim.kind === "coffee" ? NOZZLE.coffeeR[1] : NOZZLE.center[1]);
          spawnDrop(tmpP.set(dx, NOZZLE_Y - 0.02, dz), tmpV.set(0, 0, 0), 1.5);
        }
      }

      /* ---- droplets and sugar crystals (kept strictly inside the glass) ---- */
      const keepInside = (p: THREE.Vector3, v: THREE.Vector3, margin: number) => {
        const rMax = innerRadius(p.y) - margin;
        const rr = Math.hypot(p.x, p.z);
        if (p.y < TOP && rr > rMax) {
          p.x *= rMax / rr;
          p.z *= rMax / rr;
          v.x *= -0.3;
          v.z *= -0.3;
        }
      };
      const landY = (x: number, z: number) => (sim.fill > 0.01 ? surfaceY(levelOf(sim.fill), x, z) : LIQ_BOTTOM + 0.01);
      for (let i = 0; i < DROPS; i++) {
        const d = drops[i];
        if (d.alive) {
          d.v.y -= GRAVITY * dt;
          d.p.addScaledVector(d.v, dt);
          keepInside(d.p, d.v, 0.03);
          if (d.v.y < 0 && d.p.y <= landY(d.p.x, d.p.z)) {
            d.alive = false;
            if (sim.fill > 0.01) ripples.drop(d.p.x, d.p.z, d.s > 1.2 ? 0.16 : 0.05, d.s > 1.2 ? -0.02 : -0.003);
          }
        }
        dummy.position.copy(d.p);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(d.alive ? d.s : 0);
        dummy.updateMatrix();
        dropMesh.setMatrixAt(i, dummy.matrix);
      }
      dropMesh.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < CRYSTALS; i++) {
        const c = crystals[i];
        if (c.alive) {
          c.v.y -= GRAVITY * dt;
          c.p.addScaledVector(c.v, dt);
          c.rot.x += dt * 9;
          c.rot.y += dt * 7;
          keepInside(c.p, c.v, 0.02);
          if (c.p.y <= landY(c.p.x, c.p.z)) {
            c.alive = false;
            if (sim.fill > 0.01) ripples.drop(c.p.x, c.p.z, 0.04, -0.002);
            else sim.sugarPile += 1 / SUGAR_PER_PORTION;
          }
        }
        dummy.position.copy(c.p);
        dummy.rotation.copy(c.rot);
        dummy.scale.setScalar(c.alive ? 1 : 0);
        dummy.updateMatrix();
        crystalMesh.setMatrixAt(i, dummy.matrix);
      }
      crystalMesh.instanceMatrix.needsUpdate = true;
      if (sim.fill > 0.02) sim.sugarPile = Math.max(0, sim.sugarPile - dt * 1.5); // dissolves in the coffee
      const pileS = Math.cbrt(Math.min(sim.sugarPile, 4) / 4);
      sugarPileMesh.visible = sim.sugarPile > 0.01;
      sugarPileMesh.scale.set(0.4 + 0.6 * pileS, Math.max(0.05, pileS), 0.4 + 0.6 * pileS);
      sugarPileMesh.position.y = LIQ_BOTTOM + 0.05 * Math.max(0.05, pileS);

      /* ---- ripple sim (fixed 60 Hz) ---- */
      simAcc += dt;
      while (simAcc >= 1 / 60) {
        simAcc -= 1 / 60;
        ripples.step();
      }
      if (sim.fill <= 0.01) ripples.clear();

      /* ---- liquid: colour from what is in the glass, crema / foam band ---- */
      const level = levelOf(sim.fill);
      liquid.visible = sim.fill > 0.01;
      if (liquid.visible) {
        const { coffee, water, milk } = sim.comp;
        const total = Math.max(1e-3, coffee + water + milk);
        const ms = milk / total;
        const ws = water / total;
        // each drink gets its own clearly different colour (see drinkTone)
        colBody.set(drinkTone(sim.strength, coffee, water, milk));
        colDeep.copy(colBody).multiplyScalar(lerp(0.62, 0.94, Math.max(ms, ws * 0.6)));
        liquidBody.emissive.copy(colBody).multiplyScalar(0.22);
        // golden crema swells while the espresso streams in, then settles
        const cremaTarget = coffee > 1 ? (sim.phase === "coffee" && sim.streamOn ? 0.17 : 0.075) * Math.min(1, coffee / 35) * (1 - ws * 0.5) : 0;
        sim.crema += (cremaTarget - sim.crema) * Math.min(1, dt * (cremaTarget > sim.crema ? 3 : 0.6));
        const foamMix = sim.foam > 0 ? clamp01(ms * 2.2) * Math.min(1, 0.45 + sim.foam) : 0;
        const foamT = (0.04 + 0.26 * sim.foam) * clamp01(milk / 90);
        const bandT = lerp(sim.crema, foamT, foamMix) * clamp01(sim.fill * 5);
        colLow.copy(C.cremaLow).lerp(C.foamLow, foamMix);
        colTop.copy(C.cremaTop).lerp(C.foamTop, foamMix);
        foamMat.opacity = foamMix;
        foamSurface.visible = foamMix > 0.01;
        cremaTex.rotation += dt * (sim.streamOn ? 0.3 : 0.02);

        const topR = innerRadius(level);
        surfPos[0] = 0;
        surfPos[1] = surfaceY(level, 0, 0);
        surfPos[2] = 0;
        for (let r = 1; r <= RINGS; r++) {
          const f = r / RINGS;
          for (let s = 0; s < SEG; s++) {
            const a = (s / SEG) * Math.PI * 2;
            let x = Math.cos(a) * topR * f;
            let z = Math.sin(a) * topR * f;
            let y = surfaceY(level, x, z);
            if (r === RINGS) {
              const rr = innerRadius(y);
              x = Math.cos(a) * rr;
              z = Math.sin(a) * rr;
              y = surfaceY(level, x, z);
            }
            const k = (1 + (r - 1) * SEG + s) * 3;
            surfPos[k] = x;
            surfPos[k + 1] = y;
            surfPos[k + 2] = z;
          }
        }
        surfGeo.attributes.position.needsUpdate = true;
        surfGeo.computeVertexNormals();

        for (let s = 0; s <= SEG; s++) {
          const rimK = (1 + (RINGS - 1) * SEG + (s % SEG)) * 3;
          const topY = surfPos[rimK + 1];
          const a = (s / SEG) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const bandLow = Math.max(LIQ_BOTTOM, topY - bandT);
          for (let r = 0; r < NR; r++) {
            const y =
              r <= ROWS ? lerp(LIQ_BOTTOM, Math.max(LIQ_BOTTOM, bandLow - 0.015), r / ROWS) : r === ROWS + 1 ? bandLow : topY;
            const rr = innerRadius(y);
            const k = (s * NR + r) * 3;
            bodyPos[k] = ca * rr;
            bodyPos[k + 1] = y;
            bodyPos[k + 2] = sa * rr;
            const c = r <= ROWS ? tmpC.copy(colDeep).lerp(colBody, r / ROWS) : r === ROWS + 1 ? colLow : colTop;
            bodyCol[k] = c.r;
            bodyCol[k + 1] = c.g;
            bodyCol[k + 2] = c.b;
          }
        }
        bodyGeo.attributes.position.needsUpdate = true;
        bodyGeo.attributes.color.needsUpdate = true;
        for (let i = 0; i < baseCol.length; i += 3) {
          baseCol[i] = colDeep.r;
          baseCol[i + 1] = colDeep.g;
          baseCol[i + 2] = colDeep.b;
        }
        baseGeo.attributes.color.needsUpdate = true;
      }

      /* ---- steam once there is a fresh drink in the glass ---- */
      const steaming = sim.phase === "ready" || (sim.phase === "stopped" && sim.freshShot && sim.fill > 0.1);
      sim.steam += ((steaming ? 1 : 0) - sim.steam) * Math.min(1, dt * (steaming ? 0.8 : 3));
      for (const p of steam) {
        p.age += dt * speed;
        if (p.age > STEAM_LIFE) {
          p.age -= STEAM_LIFE;
          p.seed = Math.random() * 10;
        }
        const u = p.age / STEAM_LIFE;
        p.sprite.position.set(
          Math.sin(t * 0.9 + p.seed) * 0.12 * u + Math.sin(p.seed) * 0.05,
          level + 0.12 + u * 1.7,
          Math.cos(t * 0.7 + p.seed) * 0.1 * u,
        );
        p.sprite.scale.setScalar(0.22 + u * 0.75);
        p.mat.rotation = p.seed + u * 1.5;
        p.mat.opacity = sim.steam * 0.42 * Math.sin(Math.PI * u);
        p.sprite.visible = sim.steam > 0.01;
      }

      renderer.render(scene, camera);
    });

    /* --- cleanup ---------------------------------------------------- */
    return () => {
      disposed = true;
      brewRef.current = () => {};
      stopRef.current = () => {};
      renderer.setAnimationLoop(null);
      cancelAnimationFrame(settle);
      relayoutRef.current = () => {};
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("click", onCanvasClick);
      ro.disconnect();
      img.onload = null;
      dropMesh.dispose();
      crystalMesh.dispose();
      hopperBeans.dispose();
      looseBeans.dispose();
      for (const d of disposables) d.dispose();
      envMap.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [logoSrc]);

  return (
    <div
      className={`${fullScreen ? "fixed inset-0 z-50" : "relative h-full w-full"} overflow-hidden ${className}`}
      style={{ backgroundColor: COFFEE_LOADER_BG }}
    >
      <div ref={mountRef} className="absolute inset-0" />
      {/* invitation to tap the machine's screen while the touchscreen is closed */}
      <button
        type="button"
        onClick={openScreen}
        aria-label="Open the machine's touchscreen"
        className={`absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#1a1412]/85 py-2 pl-2 pr-5 text-sm text-white shadow-xl ring-1 ring-white/15 backdrop-blur transition-all duration-500 hover:bg-[#1a1412] ${
          open ? "pointer-events-none translate-y-4 opacity-0" : "opacity-100"
        }`}
      >
        <NextImage src={logoSrc} alt="" width={32} height={32} className="h-8 w-8 rounded-full" />
        <span>
          {isBusy(ui.phase) ? "Brewing… tap the machine's screen to follow" : "Touch the machine's screen to order"}
        </span>
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2bd46f] opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#2bd46f]" />
        </span>
      </button>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-3 lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[min(48vw,720px)] lg:items-center lg:p-8">
        <div
          ref={panelRef}
          inert={!open}
          aria-hidden={!open}
          className={`w-full max-w-[660px] origin-left transition-all duration-500 ease-out ${
            open ? "pointer-events-auto translate-x-0 scale-100 opacity-100" : "pointer-events-none translate-x-10 scale-90 opacity-0"
          }`}
        >
        <TouchScreen
          phase={ui.phase}
          stepPct={ui.stepPct}
          pourPct={ui.pourPct}
          stoppedFrom={ui.from}
          order={order}
          levels={levels}
          settings={settings}
          shaking={ui.phase === "grinding" && settings.vibration}
          onBrew={onBrew}
          onStop={onStop}
          onRefill={onRefill}
          onSettings={onSettings}
          onTap={onTap}
          onAlert={onAlert}
          onClose={onClose}
          logoSrc={logoSrc}
        />
        </div>
      </div>
    </div>
  );
}
