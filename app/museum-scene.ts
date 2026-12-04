// The Three.js museum: architecture, exhibits, lighting, space outside the glass,
// and the first-person walker. Framework-free: `createMuseum` mounts into a DOM
// element and returns a dispose function. React state is read through `getView`.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GALLERIES, galleryFor, isProjected, matchesFilters, type Era, type Exhibit } from "./collection";
import { buildExhibitModel, createPalette, makeKit } from "./exhibit-models";
import * as T from "./textures";
import { createMascot } from "./mascot";
import { createSlotMachine, type SlotResult } from "./slot-machine";
import { createCasinoTables, type CasinoGame } from "./casino-tables";
import type { SkinId } from "./mascot-skins";

/* ------------------------------------------------------------------ */
/* Architecture constants                                              */
/* ------------------------------------------------------------------ */

const ROOM_SPACING = 11;
const ROOM_W = 10;
const ROOM_BACK = -8;
const ROOM_FRONT = 5;
const WALL_H = 3.6;
const PLINTH = 1.4;
const PLINTH_H = .9;
const DOOR_Z = -.3;
const DOOR_W = 1.9;
const DOOR_H = 2.6;
const COLUMN_GAP = 3.1;
const FRONT_ROW = 1.4;
const BACK_ROW = -5.4;
const DEPTH = ROOM_FRONT - ROOM_BACK;
const WALL_TINTS = ["#665c50", "#4f5d5a", "#5a6452"];

const EYE = 1.62;
const PLAYER_R = .32;
const WALK_SPEED = 2.6;
const RUN_SPEED = 5.2;
const GUIDE_SPEED = 3.2;

/** The secret team room sits east of the last gallery, behind a vault door opened by the slot machine. */
const SECRET = GALLERIES.length;
const SECRET_H = 5.2;
const TEAM_PHOTO = "/team/team-photo.jpg";

const roomX = (index: number) => (index - (GALLERIES.length - 1) / 2) * ROOM_SPACING;
const roomZ = (ROOM_BACK + ROOM_FRONT) / 2;
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const angleDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const lerpAngle = (from: number, to: number, k: number) => from + angleDelta(from, to) * k;

/** Chronological placement: earliest objects near each gallery's entrance, three per row. */
function layoutExhibits(exhibits: Exhibit[]) {
  const spots = new Map<string, { x: number; z: number; room: number }>();
  GALLERIES.forEach((_, room) => {
    const inRoom = exhibits.filter((item) => galleryFor(item.makingYear) === room).sort((a, b) => a.makingYear - b.makingYear);
    const rows = Math.ceil(inRoom.length / 3);
    const rowGap = rows > 1 ? Math.min(3.4, (FRONT_ROW - BACK_ROW) / (rows - 1)) : 0;
    inRoom.forEach((exhibit, slot) => {
      const row = Math.floor(slot / 3);
      const inRow = Math.min(3, inRoom.length - row * 3);
      spots.set(exhibit.id, { room, x: roomX(room) + (slot % 3 - (inRow - 1) / 2) * COLUMN_GAP, z: FRONT_ROW - row * rowGap });
    });
  });
  return spots;
}

/* ------------------------------------------------------------------ */
/* Canvas-drawn signage                                                */
/* ------------------------------------------------------------------ */

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const fitText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};

const placardTexture = (exhibit: Exhibit, accent: string) => canvasTexture(640, 165, (ctx) => {
  const projected = isProjected(exhibit);
  ctx.fillStyle = "#121816"; ctx.fillRect(0, 0, 640, 165);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, 6, 165);
  ctx.fillStyle = projected ? "#a8e3c4" : "#d8c49a";
  ctx.font = "16px Arial"; ctx.fillText(projected ? "PROJECTED  ·  SPECULATIVE" : "ARCHIVED  ·  REAL", 30, 36);
  ctx.fillStyle = "#c9c5b3"; ctx.font = "34px Georgia"; ctx.textAlign = "right"; ctx.fillText(String(exhibit.makingYear), 612, 42); ctx.textAlign = "left";
  ctx.fillStyle = "#f0eee3"; ctx.font = "38px Georgia"; ctx.fillText(fitText(ctx, exhibit.title, 580), 30, 96);
  ctx.fillStyle = "#9da398"; ctx.font = "15px Arial"; ctx.fillText(`${exhibit.category.toUpperCase()}  ·  ${exhibit.id.toUpperCase()}`, 30, 137);
});

const roomTitleTexture = (index: number) => canvasTexture(1200, 190, (ctx) => {
  const gallery = GALLERIES[index];
  ctx.fillStyle = gallery.accent; ctx.font = "30px Georgia"; ctx.fillText(`0${index + 1}`, 0, 60);
  ctx.fillRect(70, 49, 60, 2);
  ctx.fillStyle = "#e8e6da"; ctx.font = "74px Georgia"; ctx.fillText(gallery.name, 0, 145);
  ctx.fillStyle = "#a9ad9f"; ctx.font = "26px Arial"; ctx.fillText(`${gallery.from} — ${gallery.to}`, 160, 61);
});

const teamTitleTexture = () => canvasTexture(2048, 284, (ctx) => {
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "italic 900 128px Georgia, serif";
  ctx.shadowColor = "#ff9d00"; ctx.shadowBlur = 36;
  const g = ctx.createLinearGradient(0, 30, 0, 170); g.addColorStop(0, "#fff0b8"); g.addColorStop(1, "#e0a43a");
  ctx.fillStyle = g; ctx.fillText("Avengers assemble!", 1024, 100);
  ctx.shadowBlur = 0; ctx.font = "600 46px Arial, sans-serif"; ctx.fillStyle = "#f3e6cf";
  ctx.fillText("THE  TEAM  BEHIND  THE  WORK", 1024, 225);
});

const vaultSignTexture = () => canvasTexture(768, 256, (ctx) => {
  ctx.fillStyle = "#14090c"; ctx.fillRect(0, 0, 768, 256);
  ctx.strokeStyle = "#d9aa4a"; ctx.lineWidth = 8; ctx.strokeRect(10, 10, 748, 236);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "900 76px Georgia, serif"; ctx.fillStyle = "#ffcf6a"; ctx.fillText("THE VAULT", 384, 100);
  ctx.font = "600 32px Arial, sans-serif"; ctx.fillStyle = "#f0d9c0"; ctx.fillText("Fill the 3×3 with 7s to open", 384, 180);
});

const glowSprite = (inner: string, outer: string) => canvasTexture(256, 256, (ctx) => {
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, inner); g.addColorStop(.35, outer); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
});

/* ------------------------------------------------------------------ */
/* Disposal                                                            */
/* ------------------------------------------------------------------ */

function disposeTree(root: THREE.Object3D, materials = true) {
  root.traverse((node) => {
    if ("geometry" in node && node.geometry instanceof THREE.BufferGeometry) node.geometry.dispose();
    if (!materials || !("material" in node) || !node.material) return;
    (Array.isArray(node.material) ? node.material : [node.material]).forEach((material: THREE.Material) => {
      Object.values(material).forEach((value) => { if (value instanceof THREE.Texture) value.dispose(); });
      material.dispose();
    });
  });
}

/**
 * Merges every static mesh under `root` that shares a material into one mesh, so a
 * detailed scene costs a few hundred draw calls instead of thousands. Objects marked
 * `userData.dynamic` (and everything below them) are left alone.
 */
function mergeStatic(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  type Bucket = { material: THREE.Material; cast: boolean; receive: boolean; parts: THREE.BufferGeometry[]; meshes: THREE.Mesh[] };
  const buckets = new Map<string, Bucket>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material) || node.userData.dynamic) return;
    for (let p = node.parent; p && p !== root; p = p.parent) if (p.userData.dynamic) return;
    const names: string[] = Object.keys(node.geometry.attributes).filter((n) => n === "position" || n === "normal" || n === "uv").sort();
    if (!names.includes("normal")) return;
    const key = `${node.material.uuid}|${names.join(",")}|${node.castShadow}|${node.receiveShadow}|${node.renderOrder}`;
    const geometry = (node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone());
    Object.keys(geometry.attributes).forEach((n) => { if (!names.includes(n)) geometry.deleteAttribute(n); });
    geometry.morphAttributes = {};
    geometry.clearGroups();
    geometry.applyMatrix4(toRoot.clone().multiply(node.matrixWorld));
    const bucket: Bucket = buckets.get(key) ?? { material: node.material, cast: node.castShadow, receive: node.receiveShadow, parts: [], meshes: [] };
    bucket.parts.push(geometry); bucket.meshes.push(node);
    buckets.set(key, bucket);
  });
  buckets.forEach((bucket) => {
    if (bucket.meshes.length < 2) { bucket.parts.forEach((g) => g.dispose()); return; }
    const merged = mergeGeometries(bucket.parts, false);
    bucket.parts.forEach((g) => g.dispose());
    if (!merged) return;
    bucket.meshes.forEach((mesh) => { mesh.removeFromParent(); mesh.geometry.dispose(); });
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.cast; mesh.receiveShadow = bucket.receive;
    root.add(mesh);
  });
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export type Travel = { room: number; n: number };
/** A request for the mascot to lead the visitor to an exhibit; bumping `n` starts a new walk. */
export type GuideRequest = { id: string; n: number };
/** `active` is false while the loading screen covers the museum: keys don't walk the visitor yet. */
/** A roulette spin from the roulette panel: the 3D wheel lands on `pocket`; bumping `n` spins again. */
export type RouletteRequest = { pocket: string; n: number };
export type SceneView = { year: number; category: string; era: Era; travel: Travel; selectedId: string | null; guide: GuideRequest; active: boolean; roulette: RouletteRequest;
  /** Chachou's current skin from the wardrobe. */
  skin: SkinId };
export type SceneCallbacks = {
  onSelect: (id: string) => void; onDeselect: () => void; onRoom: (room: number) => void; onMove: () => void;
  /** The visitor clicked the mascot. */
  onMascot: () => void;
  /** The exhibit closest to the visitor (within a few metres) changed. */
  onNearest: (id: string | null) => void;
  /** The slot machine hit the jackpot and the secret room's vault door is opening. */
  onUnlock: () => void;
  /** Every finished slot spin (payouts count once coins are active, i.e. after the first jackpot). */
  onSlot: (result: SlotResult) => void;
  /** The visitor sat down at a casino table in the lounge. */
  onCasino: (game: CasinoGame) => void;
  /** Loading progress from 0 to 1 with a short label; 1 means the first frame is on screen and models are in. */
  onLoad: (progress: number, label: string) => void;
};

type Rect = { x0: number; x1: number; z0: number; z1: number };
type Item = {
  exhibit: Exhibit; holder: THREE.Group; content: THREE.Group; ghost: THREE.Group;
  placard: THREE.MeshBasicMaterial; vitrine: THREE.Object3D | null; halo: THREE.Mesh | null; baseY: number;
};
type Pose = { position: THREE.Vector3; yaw: number; pitch: number };

export function createMuseum(root: HTMLElement, options: {
  exhibits: Exhibit[];
  getView: () => SceneView;
  callbacks: () => SceneCallbacks;
  tip: () => HTMLElement | null;
  bubble: () => HTMLElement | null;
}) {
  const { exhibits, getView, callbacks, tip, bubble } = options;
  let disposed = false;
  const lowPower = window.matchMedia("(pointer: coarse)").matches;

  /* Loading progress ----------------------------------------------- */
  const loading = { models: new Map<string, number>(), compiled: false, firstFrame: false, done: false, label: "Building the galleries" };
  const reportLoad = () => {
    if (loading.done) return;
    const models = loading.models.size ? [...loading.models.values()].reduce((a, b) => a + b, 0) / loading.models.size : 1;
    const ready = loading.compiled && loading.firstFrame && models >= 1;
    const progress = ready ? 1 : .15 + (loading.compiled ? .45 : 0) + models * .3 + (loading.firstFrame ? .05 : 0);
    if (ready) loading.done = true;
    callbacks().onLoad(Math.min(progress, ready ? 1 : .97), ready ? "The museum is open" : loading.label);
  };
  // Never keep visitors waiting on a slow model file: it simply pops in later.
  const loadTimeout = window.setTimeout(() => { loading.models.forEach((_, url) => loading.models.set(url, 1)); reportLoad(); }, 15000);


  /* Renderer --------------------------------------------------------- */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#03050a");
  scene.fog = new THREE.Fog("#0a0f14", 22, 70);
  const camera = new THREE.PerspectiveCamera(58, root.clientWidth / Math.max(root.clientHeight, 1), .05, 600);
  camera.rotation.order = "YXZ";
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const pixelRatio = Math.min(window.devicePixelRatio, lowPower ? 1.5 : 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(root.clientWidth, root.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The museum is static, so shadows are rendered on demand (load, filters, new models) rather than every frame.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .92;
  const canvas = renderer.domElement;
  canvas.style.touchAction = "none";
  root.prepend(canvas);

  // Image-based lighting: soft studio reflections on metal, glass and gloss.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environment = environment;
  scene.environmentIntensity = .3;

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(root.clientWidth, root.clientHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(root.clientWidth, root.clientHeight), .38, .35, .96);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* Floor plan ------------------------------------------------------- */
  const solids: Rect[] = [];
  const solid = (cx: number, cz: number, width: number, depth: number) => solids.push({ x0: cx - width / 2, x1: cx + width / 2, z0: cz - depth / 2, z1: cz + depth / 2 });
  const walkable: THREE.Object3D[] = [];

  /* Space outside the glass ------------------------------------------ */
  const sky = new THREE.Group(); scene.add(sky);
  {
    const count = lowPower ? 2500 : 5000, random = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const positions = new Float32Array(count * 3), colors = new Float32Array(count * 3), sizes = new Float32Array(count), phases = new Float32Array(count);
    const tints = [new THREE.Color("#ffffff"), new THREE.Color("#cfe0ff"), new THREE.Color("#ffe6c8"), new THREE.Color("#bff7e6"), new THREE.Color("#ffd0f0")];
    for (let i = 0; i < count; i++) {
      const u = random() * 2 - 1, a = random() * Math.PI * 2, r = 220 + random() * 120;
      const band = Math.exp(-Math.pow((u - .15) * 3.2, 2)); // a denser Milky Way band
      const y = random() < .35 ? (u * .35 + .15) : u;
      const s = Math.sqrt(1 - y * y);
      positions.set([Math.cos(a) * s * r, y * r, Math.sin(a) * s * r], i * 3);
      const tint = tints[Math.floor(random() * tints.length)];
      colors.set([tint.r, tint.g, tint.b], i * 3);
      sizes[i] = (random() < .02 ? 4.5 : 1 + random() * random() * 2.6) * (1 + band * .3);
      phases[i] = random() * 6.28;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
    const starMaterial = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, pixelRatio: { value: pixelRatio } },
      vertexShader: `
        attribute float size; attribute float phase; attribute vec3 color;
        uniform float time; uniform float pixelRatio;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = .55 + .45 * sin(time * (.6 + fract(phase) * 1.8) + phase * 7.0);
          gl_PointSize = size * pixelRatio;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - .5);
          float a = smoothstep(.5, .0, d);
          gl_FragColor = vec4(vColor * 1.6, a * a * vAlpha);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    sky.add(new THREE.Points(geometry, starMaterial));
    sky.userData.stars = starMaterial;

    // Nebulae: large, faint additive glows scattered around the sky.
    const nebulae: [string, string, number, [number, number, number]][] = [
      ["rgba(170,120,255,.5)", "rgba(80,40,160,.18)", 190, [-120, 90, 150]],
      ["rgba(90,220,210,.4)", "rgba(20,90,110,.14)", 220, [160, 60, -180]],
      ["rgba(255,140,190,.35)", "rgba(120,30,80,.12)", 160, [-170, 130, -120]],
      ["rgba(120,170,255,.35)", "rgba(30,50,120,.12)", 240, [60, 170, 120]],
    ];
    nebulae.forEach(([inner, outer, size, position]) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite(inner, outer), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      sprite.scale.set(size, size, 1); sprite.position.set(...position); sky.add(sprite);
    });

    // A ringed planet beyond the front glass, and a small moon overhead.
    const planet = new THREE.Mesh(new THREE.SphereGeometry(34, 96, 64), new THREE.MeshStandardMaterial({ map: T.jupiter().map, color: "#9fc8d8", roughness: 1, fog: false }));
    planet.position.set(-60, -6, 150); planet.rotation.set(.25, 0, .35); sky.add(planet);
    const atmosphere = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite("rgba(150,220,255,.0)", "rgba(110,190,255,.28)"), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    atmosphere.scale.set(102, 102, 1); atmosphere.position.copy(planet.position); sky.add(atmosphere);
    const rings = new THREE.Mesh(new THREE.RingGeometry(44, 66, 128), new THREE.MeshBasicMaterial({ map: T.jupiter().map, color: "#cfe6ee", transparent: true, opacity: .45, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    rings.position.copy(planet.position); rings.rotation.set(-1.25, .2, .4); sky.add(rings);
    const moonBody = new THREE.Mesh(new THREE.SphereGeometry(6, 48, 32), new THREE.MeshStandardMaterial({ map: T.concrete().map, color: "#d8d2c8", roughness: 1, fog: false }));
    moonBody.position.set(70, 95, -110); sky.add(moonBody);
    sky.userData.planet = planet;
  }

  /* Light ------------------------------------------------------------ */
  scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x141a1c, .55));
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.9);
  sun.position.set(-14, 22, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 12, bottom: -12, near: 1, far: 70 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .02;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x9fc4ff, .5); rim.position.set(16, 10, -18); scene.add(rim);

  /* Materials -------------------------------------------------------- */
  const palette = createPalette();
  const std = (color: string, roughness = .8, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const textured = (set: T.TextureSet, color: string, roughness: number, bumpScale: number, repeat: [number, number], metalness = 0) => {
    const r = T.repeated(set, ...repeat);
    return std(color, roughness, metalness, { map: r.map, ...(r.bump ? { bumpMap: r.bump, bumpScale } : {}) });
  };
  const basic = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
  const led = (color: string, intensity = 2.4) => std(color, .4, 0, { emissive: color, emissiveIntensity: intensity });
  const stone = textured(T.concrete(), "#7d8682", .85, .15, [2, .3]);
  const plinthMat = textured(T.travertine(), "#e8e2d4", .6, .08, [1, 1]);
  const doorframe = std("#b99d66", .3, .8);
  const mullion = std("#3a403e", .35, .8);
  const glassPane = new THREE.MeshStandardMaterial({ color: "#d8e8ff", roughness: .03, metalness: .1, transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: .4 });
  const floorMats = [
    textured(T.oakParquet(), "#d8cbb8", .55, .12, [ROOM_W / 2.2, DEPTH / 2.2]),
    textured(T.terrazzo("#3d4a47", ["#91b7a8", "#d8d2c2", "#21302c", "#6fb3a0"], "intelligent"), "#ffffff", .38, .06, [ROOM_W / 3, DEPTH / 3]),
    textured(T.terrazzo("#9d9888", ["#6a8f5a", "#e6e0cf", "#8a7a5c", "#a3c58a"], "living"), "#ffffff", .45, .06, [ROOM_W / 3, DEPTH / 3]),
  ];

  const box = (parent: THREE.Object3D, size: [number, number, number], pos: [number, number, number], mat: THREE.Material, shadows = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...pos); mesh.castShadow = shadows; mesh.receiveShadow = shadows;
    parent.add(mesh); return mesh;
  };

  const world = new THREE.Group(); scene.add(world);

  /* Galleries -------------------------------------------------------- */
  const spots = layoutExhibits(exhibits);
  const madeYears = new Set(exhibits.map((item) => item.makingYear));
  GALLERIES.forEach((gallery, index) => {
    const cx = roomX(index);
    const wall = textured(T.plaster("#cfcabe", "wall"), WALL_TINTS[index % WALL_TINTS.length], .92, .05, [3, 1.2]);
    const accentLed = led(gallery.accent, 2.2);
    walkable.push(box(world, [ROOM_W, .2, DEPTH], [cx, -.02, roomZ], floorMats[index]));
    box(world, [ROOM_W + .2, WALL_H, .2], [cx, WALL_H / 2, ROOM_BACK - .1], wall);
    solid(cx, ROOM_BACK - .1, ROOM_W + .2, .2);

    // Side walls: solid on the outside, a doorway towards each neighbouring gallery.
    [-1, 1].forEach((side) => {
      const x = cx + side * (ROOM_W / 2);
      // The last gallery also has a doorway east: the vault door into the secret room.
      const hasDoor = index + side >= 0 && index + side <= SECRET;
      if (!hasDoor) { box(world, [.2, WALL_H, DEPTH], [x, WALL_H / 2, roomZ], wall); solid(x, roomZ, .2, DEPTH); return; }
      const backLen = DOOR_Z - DOOR_W / 2 - ROOM_BACK;
      const frontLen = ROOM_FRONT - (DOOR_Z + DOOR_W / 2);
      if (side === 1) {
        // One collision block spans the gap between neighbouring galleries, leaving only the doorway open.
        const gapX = cx + ROOM_SPACING / 2, gapW = ROOM_SPACING - ROOM_W + .2;
        solid(gapX, ROOM_BACK + backLen / 2, gapW, backLen);
        solid(gapX, ROOM_FRONT - frontLen / 2, gapW, frontLen);
        // The short passage between galleries: floor, glass roof and glass side walls.
        walkable.push(box(world, [ROOM_SPACING - ROOM_W + .1, .2, DOOR_W], [gapX, -.02, DOOR_Z], stone));
        box(world, [gapW, .03, DOOR_W + .2], [gapX, DOOR_H + .02, DOOR_Z], glassPane, false);
        [-1, 1].forEach((s) => box(world, [gapW - .2, DOOR_H, .03], [gapX, DOOR_H / 2, DOOR_Z + s * DOOR_W / 2], glassPane, false));
      }
      box(world, [.2, WALL_H, backLen], [x, WALL_H / 2, ROOM_BACK + backLen / 2], wall);
      box(world, [.2, WALL_H, frontLen], [x, WALL_H / 2, ROOM_FRONT - frontLen / 2], wall);
      box(world, [.2, WALL_H - DOOR_H, DOOR_W], [x, (WALL_H + DOOR_H) / 2, DOOR_Z], wall);
      [-1, 1].forEach((s) => box(world, [.24, DOOR_H, .06], [x, DOOR_H / 2, DOOR_Z + s * (DOOR_W / 2 + .03)], doorframe));
      box(world, [.24, .06, DOOR_W + .12], [x, DOOR_H + .03, DOOR_Z], doorframe);
    });

    // Glass front wall: floor-to-ceiling panes between slim mullions — the visitor's window to space.
    box(world, [ROOM_W, WALL_H, .03], [cx, WALL_H / 2, ROOM_FRONT], glassPane, false);
    solid(cx, ROOM_FRONT, ROOM_W + .2, .2);
    for (let m = -ROOM_W / 2; m <= ROOM_W / 2 + .01; m += ROOM_W / 5) box(world, [.06, WALL_H, .08], [cx + m, WALL_H / 2, ROOM_FRONT], mullion);
    box(world, [ROOM_W + .2, .1, .14], [cx, .05, ROOM_FRONT], mullion);
    box(world, [ROOM_W + .2, .1, .14], [cx, WALL_H - .05, ROOM_FRONT], mullion);

    // Glass roof on slim beams: the stars stay visible overhead.
    box(world, [ROOM_W + .2, .03, DEPTH + .2], [cx, WALL_H + .16, roomZ], glassPane, false);
    for (let z = ROOM_BACK + .4; z <= ROOM_FRONT; z += 2.6) box(world, [ROOM_W + .2, .14, .14], [cx, WALL_H + .07, z], stone);
    for (let x = -ROOM_W / 2; x <= ROOM_W / 2 + .01; x += ROOM_W / 4) box(world, [.08, .08, DEPTH], [cx + x, WALL_H + .1, roomZ], mullion);

    // LED coves along the floor and the top of the walls.
    [[cx - ROOM_W / 2 + .11, .02, DEPTH - .4], [cx + ROOM_W / 2 - .11, .02, DEPTH - .4]].forEach(([x, w, d]) => {
      box(world, [w, .02, d], [x, .1, roomZ - .1], accentLed, false);
      box(world, [w, .02, d], [x, WALL_H - .12, roomZ - .1], led("#fff0d8", 1.6), false);
    });
    box(world, [ROOM_W - .4, .02, .02], [cx, .1, ROOM_BACK + .02], accentLed, false);
    box(world, [ROOM_W - .4, .02, .02], [cx, WALL_H - .12, ROOM_BACK + .02], led("#fff0d8", 1.6), false);

    // Gallery title and wall timeline (one tick per year, a bright mark where an object was made).
    const title = new THREE.Mesh(new THREE.PlaneGeometry(5.4, .855), new THREE.MeshBasicMaterial({ map: roomTitleTexture(index), transparent: true }));
    title.position.set(cx - ROOM_W / 2 + 3.3, 2.75, ROOM_BACK + .01); world.add(title);
    const span = gallery.to - gallery.from, line = ROOM_W - 1.6;
    box(world, [line, .012, .012], [cx, 1.75, ROOM_BACK + .02], basic(gallery.accent, .55), false);
    for (let y = gallery.from; y <= gallery.to; y++) {
      const x = cx - line / 2 + (span ? (y - gallery.from) / span : .5) * line;
      const made = madeYears.has(y);
      box(world, [made ? .06 : .012, made ? .06 : (y % 5 === 0 ? .2 : .09), .012], [x, 1.75, ROOM_BACK + .03], made ? palette.glowMint : basic("#7f877f", .6), false);
    }

    // Per-gallery atmosphere.
    if (index === 1) {
      const circuitLine = led(gallery.accent, 1.2);
      [[-4, -6.8, 3.2], [3.8, -1.2, 2.4], [-3.6, 3.6, 1.2]].forEach(([x, z, len]) => {
        box(world, [len, .006, .03], [cx + x + (x < 0 ? len / 2 : -len / 2), .085, z], circuitLine, false);
        box(world, [.03, .006, 1.2], [cx + x, .085, z + .6], circuitLine, false);
        box(world, [.08, .01, .08], [cx + x, .088, z + 1.2], palette.glowMint, false);
      });
    } else if (index === 2) {
      const planterMat = textured(T.travertine(), "#a9a394", .8, .08, [1, 3]);
      [-1, 1].forEach((side) => {
        if (index + side >= GALLERIES.length) return;
        const x = cx + side * (ROOM_W / 2 - .45);
        [[ROOM_BACK + 3.4, 6], [ROOM_FRONT - 2, 3.4]].forEach(([z, len]) => {
          box(world, [.6, .45, len], [x, .22, z], planterMat);
          box(world, [.5, .02, len - .1], [x, .45, z], palette.soil);
          solid(x, z, .6, len);
          for (let p = 0; p < len * 2.2; p++) {
            const leaf = new THREE.Mesh(new THREE.SphereGeometry(.16 + (p % 3) * .05, 14, 10), palette.leaf);
            leaf.position.set(x + Math.sin(p * 2.3) * .12, .58 + (p % 4) * .1, z - len / 2 + .25 + p * (len - .5) / (len * 2.2));
            leaf.scale.y = 1.4; leaf.castShadow = true; world.add(leaf);
          }
        });
      });
    }

    // Few real lights (shader cost grows with every light): an accent pool and two warm washes per room.
    const pool = new THREE.PointLight(gallery.accent, 6, 14, 1.6); pool.position.set(cx, 3.1, roomZ); scene.add(pool);
    [[2.6, FRONT_ROW + .2], [-4.4, BACK_ROW + 1.4]].forEach(([fromZ, toZ]) => {
      const wash = new THREE.SpotLight("#fff1da", 13, 16, .78, .75, 1.3);
      wash.position.set(cx, WALL_H + 2.2, fromZ); wash.target.position.set(cx, PLINTH_H, toZ); scene.add(wash, wash.target);
    });
  });

  /* Secret room: the team behind the work ---------------------------- */
  {
    const cx = roomX(SECRET);
    const velvet = textured(T.fabric("#5a0f1c", "carpet"), "#ffffff", .95, .2, [ROOM_W / 1.5, DEPTH / 1.5]);
    const darkWall = textured(T.plaster("#2a2230", "secret-wall"), "#3a3040", .9, .05, [3, 1.6]);
    const brass = std("#d9aa4a", .25, 1);
    walkable.push(box(world, [ROOM_W, .2, DEPTH], [cx, -.02, roomZ], velvet));
    box(world, [ROOM_W + .2, SECRET_H, .2], [cx, SECRET_H / 2, ROOM_BACK - .1], darkWall);
    solid(cx, ROOM_BACK - .1, ROOM_W + .2, .2);
    box(world, [.2, SECRET_H, DEPTH], [cx + ROOM_W / 2, SECRET_H / 2, roomZ], darkWall);
    solid(cx + ROOM_W / 2, roomZ, .2, DEPTH);
    // West wall with the doorway from the Living Age (the gap between them is already solid).
    const x = cx - ROOM_W / 2, backLen = DOOR_Z - DOOR_W / 2 - ROOM_BACK, frontLen = ROOM_FRONT - (DOOR_Z + DOOR_W / 2);
    box(world, [.2, SECRET_H, backLen], [x, SECRET_H / 2, ROOM_BACK + backLen / 2], darkWall);
    box(world, [.2, SECRET_H, frontLen], [x, SECRET_H / 2, ROOM_FRONT - frontLen / 2], darkWall);
    box(world, [.2, SECRET_H - DOOR_H, DOOR_W], [x, (SECRET_H + DOOR_H) / 2, DOOR_Z], darkWall);
    [-1, 1].forEach((side) => box(world, [.24, DOOR_H, .06], [x, DOOR_H / 2, DOOR_Z + side * (DOOR_W / 2 + .03)], brass));
    box(world, [.24, .06, DOOR_W + .12], [x, DOOR_H + .03, DOOR_Z], brass);
    // Glass front and roof, like the galleries: the team gets the stars too.
    box(world, [ROOM_W, SECRET_H, .03], [cx, SECRET_H / 2, ROOM_FRONT], glassPane, false);
    solid(cx, ROOM_FRONT, ROOM_W + .2, .2);
    for (let m = -ROOM_W / 2; m <= ROOM_W / 2 + .01; m += ROOM_W / 5) box(world, [.06, SECRET_H, .08], [cx + m, SECRET_H / 2, ROOM_FRONT], mullion);
    box(world, [ROOM_W + .2, .03, DEPTH + .2], [cx, SECRET_H + .16, roomZ], glassPane, false);
    for (let z = ROOM_BACK + .4; z <= ROOM_FRONT; z += 2.6) box(world, [ROOM_W + .2, .14, .14], [cx, SECRET_H + .07, z], stone);
    const goldLed = led("#ffcf6a", 2.4);
    [cx - ROOM_W / 2 + .11, cx + ROOM_W / 2 - .11].forEach((lx) => {
      box(world, [.02, .02, DEPTH - .4], [lx, .1, roomZ - .1], goldLed, false);
      box(world, [.02, .02, DEPTH - .4], [lx, SECRET_H - .12, roomZ - .1], goldLed, false);
    });

    // The photo in a gold frame, the title above it.
    const photoW = 4.8, photoH = 3.6, photoY = 2.45, wallZ = ROOM_BACK + .02;
    box(world, [photoW + .5, photoH + .5, .05], [cx, photoY, wallZ + .02], std("#0d0b10", .6));
    const frameMat = std("#e2b04a", .22, 1);
    box(world, [photoW + .3, .12, .1], [cx, photoY + photoH / 2 + .06, wallZ + .07], frameMat);
    box(world, [photoW + .3, .12, .1], [cx, photoY - photoH / 2 - .06, wallZ + .07], frameMat);
    [-1, 1].forEach((side) => box(world, [.12, photoH + .12, .1], [cx + side * (photoW / 2 + .09), photoY, wallZ + .07], frameMat));
    // Unlit and slightly dimmed so the photo keeps its real colours and doesn't bloom.
    const photoMat = new THREE.MeshBasicMaterial({ color: "#1a1a1a", toneMapped: false });
    new THREE.TextureLoader().load(TEAM_PHOTO, (texture) => {
      if (disposed) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      photoMat.map = texture; photoMat.color.set("#ececec"); photoMat.needsUpdate = true;
    });
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(photoW, photoH), photoMat);
    photo.position.set(cx, photoY, wallZ + .06); world.add(photo);
    const title = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.0), new THREE.MeshBasicMaterial({ map: teamTitleTexture(), transparent: true }));
    title.position.set(cx, photoY + photoH / 2 + .7, wallZ + .03); world.add(title);

    // A velvet rope in front of the photo.
    [-1.6, 0, 1.6].forEach((dx) => {
      box(world, [.05, .95, .05], [cx + dx, .5, ROOM_BACK + 1.9], brass);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(.06, 16, 12), brass); knob.position.set(cx + dx, 1.0, ROOM_BACK + 1.9); world.add(knob);
    });
    const ropeMat = std("#8a0f1f", .6);
    [-.8, .8].forEach((dx) => {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(cx + dx - .8, .94, ROOM_BACK + 1.9), new THREE.Vector3(cx + dx, .72, ROOM_BACK + 1.9), new THREE.Vector3(cx + dx + .8, .94, ROOM_BACK + 1.9));
      world.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, .025, 8), ropeMat));
    });
    solid(cx, ROOM_BACK + 1.9, 3.4, .2);

    const photoLight = new THREE.SpotLight("#fff1da", 30, 14, .5, .6, 1.2);
    photoLight.position.set(cx, SECRET_H - .2, ROOM_BACK + 4.2); photoLight.target.position.set(cx, photoY, ROOM_BACK);
    scene.add(photoLight, photoLight.target);
    const glow = new THREE.PointLight("#ff9d4a", 8, 16, 1.6); glow.position.set(cx, 3.6, roomZ + 1); scene.add(glow);
  }

  // The building floats in space: a thick slab under the galleries with a lit edge.
  const slabW = (SECRET + 1) * ROOM_SPACING, slabX = (roomX(0) + roomX(SECRET)) / 2;
  box(world, [slabW, .8, DEPTH + .6], [slabX, -.52, roomZ], textured(T.concrete(), "#5d6664", .85, .2, [8, 3]));
  box(world, [slabW + .04, .03, .03], [slabX, -.14, ROOM_FRONT + .31], led("#9fd8ff", 2), false);
  box(world, [slabW * .96, .4, DEPTH * .8], [slabX, -1.1, roomZ], std("#1a1f22", .6, .5));

  /* Vault door and slot machine ---------------------------------------- */
  const vaultX = roomX(SECRET - 1) + ROOM_W / 2;
  const vault = new THREE.Group(); vault.position.set(vaultX, 0, DOOR_Z); scene.add(vault);
  const vaultWheel = new THREE.Group();
  {
    const steel = std("#8d969c", .32, 1), darkSteel = std("#3c4247", .4, 1), brassMat = std("#d9aa4a", .25, 1);
    const door = new THREE.Mesh(new THREE.BoxGeometry(.1, DOOR_H - .02, DOOR_W - .02), steel);
    door.position.y = DOOR_H / 2; door.castShadow = true; door.receiveShadow = true; vault.add(door);
    for (let i = -2; i <= 2; i++) { const rib = new THREE.Mesh(new THREE.BoxGeometry(.012, DOOR_H - .2, .03), darkSteel); rib.position.set(-.056, DOOR_H / 2, i * .34); vault.add(rib); }
    vaultWheel.position.set(-.09, 1.3, 0); vault.add(vaultWheel);
    vaultWheel.add(new THREE.Mesh(new THREE.TorusGeometry(.32, .03, 12, 48).rotateY(Math.PI / 2), brassMat));
    for (let i = 0; i < 3; i++) { const spoke = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .64, 12), brassMat); spoke.rotation.x = i * Math.PI / 3; vaultWheel.add(spoke); }
    vaultWheel.add(new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .06, 24).rotateZ(Math.PI / 2), brassMat));
  }
  // The sign stays on the wall above the doorway when the door slides away.
  const vaultSign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .5), new THREE.MeshBasicMaterial({ map: vaultSignTexture(), transparent: true }));
  vaultSign.position.set(vaultX - .115, DOOR_H + .5, DOOR_Z); vaultSign.rotation.y = -Math.PI / 2; world.add(vaultSign);
  const vaultLock: Rect = { x0: vaultX - .15, x1: vaultX + .15, z0: DOOR_Z - DOOR_W / 2, z1: DOOR_Z + DOOR_W / 2 };
  solids.push(vaultLock);
  let vaultOpenedAt = -1;

  const slots = createSlotMachine();
  const slotSpot = { x: roomX(SECRET - 1) + ROOM_W / 2 - .1 - slots.footprint.depth / 2, z: -5.6 };
  slots.group.position.set(slotSpot.x, 0, slotSpot.z);
  slots.group.rotation.y = -Math.PI / 2; // facing into the Living Age
  scene.add(slots.group);
  solid(slotSpot.x, slotSpot.z, slots.footprint.depth, slots.footprint.width);

  // The Avengers lounge: casino tables in front of the photo, played with slot-machine coins.
  const casino = createCasinoTables();
  const tables: Record<CasinoGame, { x: number; z: number }> = {
    roulette: { x: roomX(SECRET) - 2.3, z: 1.0 },
    blackjack: { x: roomX(SECRET) + 2.4, z: .8 },
  };
  casino.roulette.position.set(tables.roulette.x, 0, tables.roulette.z);
  casino.blackjack.position.set(tables.blackjack.x, 0, tables.blackjack.z);
  scene.add(casino.group);
  solid(tables.roulette.x, tables.roulette.z, casino.footprint.roulette.width, casino.footprint.roulette.depth);
  solid(tables.blackjack.x, tables.blackjack.z + casino.footprint.blackjack.depth / 2 - .05, casino.footprint.blackjack.width, casino.footprint.blackjack.depth);
  [-.55, .55].forEach((dx) => casino.stool(casino.roulette, dx, .95));
  [-.8, -.27, .27, .8].forEach((dx) => casino.stool(casino.blackjack, dx, Math.sqrt(1.25 * 1.25 - dx * dx)));
  const tableLight = new THREE.SpotLight("#ffe6c4", 26, 12, .95, .7, 1.2);
  tableLight.position.set(roomX(SECRET), SECRET_H - .2, 3.4); tableLight.target.position.set(roomX(SECRET), .8, 1.0);
  scene.add(tableLight, tableLight.target);


  /* Exhibits --------------------------------------------------------- */
  const items: Item[] = [];
  const clickable: THREE.Object3D[] = [];
  const animators: ((time: number) => void)[] = [];
  const ghostMats = GALLERIES.map((gallery) => new THREE.MeshBasicMaterial({ color: gallery.accent, wireframe: true, transparent: true, opacity: .16, depthWrite: false }));
  const vitrineGlass = new THREE.MeshPhysicalMaterial({ color: "#eef7f3", roughness: .02, transparent: true, opacity: .07, depthWrite: false, envMapIntensity: .6, clearcoat: .5 });
  const vitrineEdge = new THREE.LineBasicMaterial({ color: "#cdb78a", transparent: true, opacity: .6 });
  const haloMats = GALLERIES.map((gallery) => new THREE.MeshBasicMaterial({ color: gallery.accent, transparent: true, opacity: .55, side: THREE.DoubleSide }));
  const trackMat = std("#202524", .4, .7);
  const fixtureMat = std("#2b3130", .35, .8);
  const lensMat = led("#fff4e0", 3);
  const tracks = new Set<string>();
  const poolMat = new THREE.MeshBasicMaterial({ map: glowSprite("rgba(255,240,210,.16)", "rgba(255,230,190,.06)"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });

  const makeGhost = (item: Pick<Item, "content" | "holder">, gallery: number) => {
    const ghost = item.content.clone(true);
    ghost.traverse((node) => {
      if (node instanceof THREE.Mesh) { node.material = ghostMats[gallery]; node.castShadow = false; node.receiveShadow = false; }
      if (node instanceof THREE.Points) node.visible = false;
    });
    item.holder.add(ghost);
    return ghost;
  };
  const registerClickable = (content: THREE.Object3D) => content.traverse((node) => { if (node instanceof THREE.Mesh) clickable.push(node); });

  exhibits.forEach((exhibit) => {
    const spot = spots.get(exhibit.id);
    if (!spot) return;
    const gallery = GALLERIES[spot.room];
    const projected = isProjected(exhibit);

    box(world, [PLINTH, PLINTH_H, PLINTH], [spot.x, PLINTH_H / 2, spot.z], plinthMat);
    box(world, [PLINTH + .04, .04, PLINTH + .04], [spot.x, PLINTH_H, spot.z], palette.brass);
    box(world, [PLINTH + .06, .06, PLINTH + .06], [spot.x, .11, spot.z], std("#2a2f2e", .5, .4));
    solid(spot.x, spot.z, PLINTH, PLINTH);

    const placard = new THREE.MeshBasicMaterial({ map: placardTexture(exhibit, gallery.accent), transparent: true });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.24, .32), placard);
    sign.position.set(spot.x, PLINTH_H * .55, spot.z + PLINTH / 2 + .002); sign.userData.dynamic = true; world.add(sign);

    const baseY = PLINTH_H + .02;
    const holder = new THREE.Group(); holder.position.set(spot.x, baseY, spot.z); holder.userData.exhibitId = exhibit.id; holder.userData.dynamic = true; world.add(holder);
    const content = new THREE.Group(); holder.add(content);
    buildExhibitModel(exhibit, makeKit(content, palette, std(gallery.accent, .35, .45), animators));
    mergeStatic(content);
    registerClickable(content);

    // Track lighting: a ceiling rail per row and a spotlight aimed at each object.
    const trackKey = `${spot.room}:${spot.z}`;
    if (!tracks.has(trackKey)) {
      tracks.add(trackKey);
      box(world, [ROOM_W - 1, .05, .05], [roomX(spot.room), WALL_H - .05, spot.z + 1.1], trackMat, false);
    }
    const fixture = new THREE.Group(); fixture.position.set(spot.x, WALL_H - .1, spot.z + 1.1); world.add(fixture);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, .22, 20), fixtureMat);
    head.rotation.x = -.55; head.position.y = -.1; fixture.add(head);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.06, 20), lensMat);
    lens.position.set(0, -.2, -.06); lens.rotation.x = Math.PI / 2 - .55; fixture.add(lens);
    // A soft pool of light on the plinth top reads as a spotlight without the shader cost of one.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(.62, 48), poolMat);
    pool.rotation.x = -Math.PI / 2; pool.position.set(spot.x, PLINTH_H + .023, spot.z); world.add(pool);

    let vitrine: THREE.Object3D | null = null;
    let halo: THREE.Mesh | null = null;
    if (projected) {
      // Projected objects float above a light ring: not yet made, only imagined.
      halo = new THREE.Mesh(new THREE.RingGeometry(.52, .56, 64), haloMats[spot.room]);
      halo.rotation.x = -Math.PI / 2; halo.position.set(spot.x, PLINTH_H + .025, spot.z); halo.userData.dynamic = true; world.add(halo);
    } else {
      // Archived objects sit still in a glass case.
      const geometry = new THREE.BoxGeometry(PLINTH, 1.75, PLINTH);
      vitrine = new THREE.Mesh(geometry, vitrineGlass);
      vitrine.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), vitrineEdge));
      vitrine.position.set(spot.x, PLINTH_H + .02 + .875, spot.z); vitrine.renderOrder = 2; vitrine.userData.dynamic = true; world.add(vitrine);
    }

    const item: Item = { exhibit, holder, content, ghost: new THREE.Group(), placard, vitrine, halo, baseY };
    item.ghost = makeGhost(item, spot.room);
    items.push(item);
  });
  const itemById = new Map(items.map((item) => [item.exhibit.id, item]));
  walkable.forEach((floor) => { floor.userData.dynamic = true; }); // kept whole for click-to-walk raycasts
  mergeStatic(world);
  let applied = ""; // filter state last applied to the scene

  // Real model files, when the data provides them, replace the procedural stand-ins.
  const draco = new DRACOLoader().setDecoderPath("/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  items.forEach((item) => {
    const url = item.exhibit.model3D;
    if (!url) return;
    loading.models.set(url, 0);
    const settle = () => { loading.models.set(url, 1); reportLoad(); };
    loader.load(url, (gltf) => {
      if (disposed) { disposeTree(gltf.scene); return; }
      settle();
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const scale = Math.min(1.15 / Math.max(size.x, size.z, 1e-3), 1.5 / Math.max(size.y, 1e-3));
      model.scale.setScalar(scale);
      const centre = bounds.getCenter(new THREE.Vector3());
      model.position.set(-centre.x * scale, -bounds.min.y * scale + .02, -centre.z * scale);
      model.traverse((node) => { if (node instanceof THREE.Mesh) { node.castShadow = true; node.receiveShadow = true; } });
      const stale = new Set<THREE.Object3D>();
      item.content.traverse((node) => stale.add(node));
      for (let i = clickable.length - 1; i >= 0; i--) if (stale.has(clickable[i])) clickable.splice(i, 1);
      // Procedural parts share the palette's materials, so only their geometry is freed.
      item.content.children.slice().forEach((child) => { item.content.remove(child); disposeTree(child, false); });
      item.holder.remove(item.ghost);
      item.content.add(model);
      registerClickable(item.content);
      item.ghost = makeGhost(item, galleryFor(item.exhibit.makingYear));
      applied = "";
      renderer.shadowMap.needsUpdate = true;
    }, (event) => {
      if (event.total) { loading.models.set(url, Math.min(.95, event.loaded / event.total)); loading.label = "Unpacking the archive's models"; reportLoad(); }
    }, settle /* keep the procedural model when a file cannot be loaded */);
  });

  // A soft follow-spot marks the object being inspected.
  const followSpot = new THREE.SpotLight("#fff6e6", 0, 9, .34, .55, 1.1);
  followSpot.position.set(0, 6, 0); scene.add(followSpot, followSpot.target);

  /* Filtering -------------------------------------------------------- */
  const applyView = (state: SceneView) => {
    const key = `${state.year}|${state.category}|${state.era}`;
    if (key === applied) return;
    applied = key;
    items.forEach((item) => {
      const shown = matchesFilters(item.exhibit, state.category, state.era);
      const present = shown && item.exhibit.makingYear <= state.year;
      item.content.visible = present;
      item.ghost.visible = shown && !present;
      item.placard.opacity = shown ? (present ? 1 : .55) : .16;
      if (item.vitrine) item.vitrine.visible = present;
      if (item.halo) item.halo.visible = present;
    });
    renderer.shadowMap.needsUpdate = true;
  };
  const isSelectable = (exhibit: Exhibit) => {
    const state = getView();
    return matchesFilters(exhibit, state.category, state.era) && exhibit.makingYear <= state.year;
  };

  /* First-person walker ---------------------------------------------- */
  const BOUNDS: Rect = { x0: roomX(0) - ROOM_W / 2, x1: roomX(SECRET) + ROOM_W / 2, z0: ROOM_BACK, z1: ROOM_FRONT };
  const blocked = (x: number, z: number) =>
    x < BOUNDS.x0 + PLAYER_R || x > BOUNDS.x1 - PLAYER_R || z < BOUNDS.z0 + PLAYER_R || z > BOUNDS.z1 - PLAYER_R ||
    solids.some((r) => x > r.x0 - PLAYER_R && x < r.x1 + PLAYER_R && z > r.z0 - PLAYER_R && z < r.z1 + PLAYER_R);
  const roomAt = (x: number, z: number) => {
    if (z < ROOM_BACK || z > ROOM_FRONT) return -1;
    for (let i = 0; i <= SECRET; i++) if (Math.abs(x - roomX(i)) <= ROOM_W / 2) return i;
    return -1;
  };
  const nearestRoom = (x: number) => {
    let best = 0;
    for (let i = 1; i <= SECRET; i++) if (Math.abs(x - roomX(i)) < Math.abs(x - roomX(best))) best = i;
    return best;
  };
  const lookAt = (from: THREE.Vector3, to: THREE.Vector3) => {
    const dir = to.clone().sub(from);
    return { yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) };
  };

  const roomPose = (room: number): Pose => {
    const position = new THREE.Vector3(roomX(room), EYE, ROOM_FRONT - .7);
    return { position, ...lookAt(position, new THREE.Vector3(roomX(room), 1.2, -2.4)) };
  };
  const exhibitPose = (item: Item): Pose => {
    const { x, z } = item.holder.position;
    let standZ = z + 2.2;
    for (let d = 2.2; d >= 1.15; d -= .05) if (!blocked(x, z + d)) { standZ = z + d; break; }
    const position = new THREE.Vector3(x, EYE, standZ);
    const look = lookAt(position, new THREE.Vector3(x, PLINTH_H + .55, z));
    // On wide screens, turn slightly right so the inspector panel doesn't cover the object.
    return { position, yaw: look.yaw - (camera.aspect > 1.1 ? .2 : 0), pitch: look.pitch };
  };

  const player = { ...roomPose(0), velocity: new THREE.Vector2(), bob: 0 };
  player.position = player.position.clone();

  /** Moves with collision, sliding along walls; sub-steps so a slow frame can't tunnel through glass. */
  const walk = (dx: number, dz: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .08));
    let moved = 0;
    for (let i = 0; i < steps; i++) {
      const sx = dx / steps, sz = dz / steps;
      if (!blocked(player.position.x + sx, player.position.z)) { player.position.x += sx; moved += Math.abs(sx); }
      if (!blocked(player.position.x, player.position.z + sz)) { player.position.z += sz; moved += Math.abs(sz); }
    }
    return moved;
  };
  const segmentClear = (a: THREE.Vector3, b: THREE.Vector3) => {
    const n = Math.ceil(a.distanceTo(b) / .1);
    for (let i = 1; i < n; i++) { const p = a.clone().lerp(b, i / n); if (blocked(p.x, p.z)) return false; }
    return true;
  };
  /** Walkable route between two points: down the aisle between plinth columns, along the doorway spine. */
  const route = (from: THREE.Vector3, to: THREE.Vector3) => {
    if (roomAt(from.x, from.z) === roomAt(to.x, to.z) && segmentClear(from, to)) return [from, to];
    const lane = (room: number, x: number) => {
      const c = roomX(room);
      return [c - COLUMN_GAP / 2, c + COLUMN_GAP / 2].reduce((best, value) => Math.abs(value - x) < Math.abs(best - x) ? value : best);
    };
    const a = nearestRoom(from.x), b = nearestRoom(to.x);
    // Within one room, take the aisle on the destination's side rather than the one nearest the start.
    const la = lane(a, a === b ? (from.x + to.x) / 2 : from.x), lb = a === b ? la : lane(b, to.x);
    const raw = [from, new THREE.Vector3(la, EYE, from.z), new THREE.Vector3(la, EYE, DOOR_Z), new THREE.Vector3(lb, EYE, DOOR_Z), new THREE.Vector3(lb, EYE, to.z), to];
    return raw.filter((p, i) => i === 0 || p.distanceTo(raw[i - 1]) > .05);
  };

  // Guided moves (room tabs, inspecting an object) walk the route; you can't leave the galleries.
  const guide = { active: false, points: [] as THREE.Vector3[], lengths: [] as number[], total: 0, t: 0, duration: 1, from: roomPose(0), to: roomPose(0) };
  const pointAt = (s: number) => {
    let i = 1;
    while (i < guide.lengths.length - 1 && guide.lengths[i] < s) i++;
    const a = guide.points[i - 1], b = guide.points[i];
    const segment = guide.lengths[i] - guide.lengths[i - 1] || 1;
    return a.clone().lerp(b, THREE.MathUtils.clamp((s - guide.lengths[i - 1]) / segment, 0, 1));
  };
  const guideTo = (to: Pose) => {
    guide.points = route(player.position.clone(), to.position.clone());
    guide.lengths = [0];
    for (let i = 1; i < guide.points.length; i++) guide.lengths.push(guide.lengths[i - 1] + guide.points[i].distanceTo(guide.points[i - 1]));
    guide.total = guide.lengths[guide.lengths.length - 1];
    guide.from = { position: player.position.clone(), yaw: player.yaw, pitch: player.pitch };
    guide.to = to;
    guide.duration = THREE.MathUtils.clamp(guide.total / GUIDE_SPEED, .7, 7);
    guide.t = 0; guide.active = true;
    autoWalk = null; player.velocity.set(0, 0);
  };

  // Standing in front of the slot machine (it faces west, into the Living Age).
  const slotPose = (): Pose => {
    const position = new THREE.Vector3(slotSpot.x - 1.5, EYE, slotSpot.z);
    return { position, ...lookAt(position, new THREE.Vector3(slotSpot.x, 1.45, slotSpot.z)) };
  };
  let spinOnArrival = false;
  const spin = (time: number) => {
    slots.start(time, (result) => {
      callbacks().onSlot(result);
      if (result.jackpot && vaultOpenedAt < 0) {
        vaultOpenedAt = time + 1.2; // let the celebration start before the door moves
        mascot.say("JACKPOT! The vault is open, and coins are on! Try the tables in the secret room.", 8);
        callbacks().onUnlock();
        return;
      }
      if (vaultOpenedAt < 0) {
        // Still learning: Chachou explains the goal, then cheers on the near-misses.
        mascot.say(result.spins === 1 ? "Fill all nine boxes with 7s to open the vault. Spin again!" : "So close! Almost all 7s… spin again!", 4.5);
        return;
      }
      if (result.jackpot) mascot.say(`JACKPOT AGAIN! +${result.payout} coins!`, 5);
      else if (result.payout) mascot.say(`+${result.payout} coins!`, 3);
    });
  };
  // Standing at a casino table (players sit on the round / front side, facing the photo).
  const tablePose = (game: CasinoGame): Pose => {
    const { x, z } = tables[game];
    const position = new THREE.Vector3(x, EYE, z + (game === "roulette" ? 1.75 : 2.05));
    return { position, ...lookAt(position, new THREE.Vector3(x, .85, z + .2)) };
  };
  let gameOnArrival: CasinoGame | null = null;
  const operateTable = (game: CasinoGame) => {
    if (player.position.distanceTo(tablePose(game).position) > .6) { guideTo(tablePose(game)); gameOnArrival = game; callbacks().onDeselect(); }
    else callbacks().onCasino(game);
  };
  /** Clicking the machine: walk up to it first, then spin. */
  const operateSlots = () => {
    if (slots.isSpinning()) return;
    if (player.position.distanceTo(slotPose().position) > .5) { guideTo(slotPose()); spinOnArrival = true; callbacks().onDeselect(); }
    else spin(timer.getElapsed());
  };

  let autoWalk: THREE.Vector3 | null = null;
  const keys = new Set<string>();
  const MOVE_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"];
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === "text") return; // typing in the chat
    if (!getView().active) return; // the loading screen is still up
    if ((target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && event.code.startsWith("Arrow")) return;
    if (target instanceof HTMLTextAreaElement || !MOVE_KEYS.includes(event.code)) return;
    keys.add(event.code);
    if (event.code.startsWith("Arrow")) event.preventDefault();
  };
  const onKeyUp = (event: KeyboardEvent) => keys.delete(event.code);
  const onBlur = () => keys.clear();
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  const mascot = createMascot({
    scene, camera, environment, bubble,
    route: (from, to) => route(new THREE.Vector3(from.x, EYE, from.z), new THREE.Vector3(to.x, EYE, to.z)),
    blocked, playerPosition: () => player.position,
  });

  // A ring that briefly marks where a click-to-walk is heading.
  const marker = new THREE.Mesh(new THREE.RingGeometry(.18, .24, 40), new THREE.MeshBasicMaterial({ color: "#bfe9d2", transparent: true, opacity: 0, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2; scene.add(marker);

  /* Pointer: drag to look, click to inspect or walk ------------------ */
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const aim = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  };
  const pick = () => {
    for (const hit of raycaster.intersectObjects(clickable, false)) {
      let node: THREE.Object3D | null = hit.object;
      while (node && !node.userData.exhibitId) node = node.parent;
      const item = node ? itemById.get(node.userData.exhibitId) : undefined;
      if (item && item.content.visible && isSelectable(item.exhibit)) return item;
    }
    return undefined;
  };
  let drag: { x: number; y: number; travelled: number; id: number } | null = null;
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    drag = { x: event.clientX, y: event.clientY, travelled: 0, id: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    const wasClick = drag.travelled < 6;
    drag = null;
    canvas.style.cursor = "grab";
    if (!wasClick || guide.active) return;
    aim(event);
    if (mascot.hit(raycaster)) { callbacks().onMascot(); return; }
    if (slots.hit(raycaster)) { callbacks().onMove(); operateSlots(); return; }
    const table = casino.hit(raycaster);
    if (table) { callbacks().onMove(); operateTable(table); return; }
    const item = pick();
    if (item) { callbacks().onSelect(item.exhibit.id); return; }
    const floor = raycaster.intersectObjects(walkable, false)[0];
    if (floor && floor.distance < 40) {
      autoWalk = new THREE.Vector3(floor.point.x, 0, floor.point.z);
      marker.position.set(floor.point.x, .1, floor.point.z);
      (marker.material as THREE.MeshBasicMaterial).opacity = .9;
      callbacks().onMove();
    }
  };
  const onPointerMove = (event: PointerEvent) => {
    const label = tip();
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.travelled += Math.abs(dx) + Math.abs(dy);
      drag.x = event.clientX; drag.y = event.clientY;
      if (drag.travelled >= 6 && !guide.active) {
        const sensitivity = event.pointerType === "touch" ? .005 : .0032;
        player.yaw -= dx * sensitivity;
        player.pitch = THREE.MathUtils.clamp(player.pitch - dy * sensitivity, -1.25, 1.25);
      }
      if (label) label.style.opacity = "0";
      return;
    }
    aim(event);
    const overMascot = mascot.hit(raycaster);
    mascot.hover(overMascot);
    if (overMascot) { canvas.style.cursor = "pointer"; if (label) label.style.opacity = "0"; return; }
    if (slots.hit(raycaster)) {
      canvas.style.cursor = "pointer";
      if (!label) return;
      label.textContent = vaultOpenedAt >= 0 ? "Tomorrow Jackpot · spin to win coins" : "Tomorrow Jackpot · spin to open the vault";
      label.dataset.era = "projected"; label.style.opacity = "1";
      const rect = root.getBoundingClientRect();
      label.style.transform = `translate(${event.clientX - rect.left + 16}px, ${event.clientY - rect.top + 14}px)`;
      return;
    }
    const table = casino.hit(raycaster);
    if (table) {
      canvas.style.cursor = "pointer";
      if (!label) return;
      label.textContent = table === "roulette" ? "American roulette · bet your coins" : "Blackjack · bet your coins";
      label.dataset.era = "projected"; label.style.opacity = "1";
      const rect = root.getBoundingClientRect();
      label.style.transform = `translate(${event.clientX - rect.left + 16}px, ${event.clientY - rect.top + 14}px)`;
      return;
    }
    const item = pick();
    canvas.style.cursor = item ? "pointer" : "grab";
    if (!label) return;
    if (!item) { label.style.opacity = "0"; return; }
    label.textContent = `${item.exhibit.makingYear} · ${item.exhibit.title}`;
    label.dataset.era = isProjected(item.exhibit) ? "projected" : "archived";
    label.style.opacity = "1";
    const rect = root.getBoundingClientRect();
    label.style.transform = `translate(${event.clientX - rect.left + 16}px, ${event.clientY - rect.top + 14}px)`;
  };
  const onPointerLeave = () => { mascot.hover(false); const label = tip(); if (label) label.style.opacity = "0"; };
  const onWheel = (event: WheelEvent) => {
    // The wheel narrows or widens the field of view, like leaning in to look closer.
    event.preventDefault();
    camera.fov = THREE.MathUtils.clamp(camera.fov + event.deltaY * .03, 28, 72);
    camera.updateProjectionMatrix();
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  /* Loop ------------------------------------------------------------- */
  const timer = new THREE.Timer();
  timer.connect(document);
  let raf = 0;
  let lastTravel = getView().travel.n;
  let lastGuide = getView().guide.n;
  let lastRoulette = getView().roulette.n;
  let lastSkin: SkinId | null = null;
  let lastNearest: string | null = null;
  let wasActive = false;
  let lastSelected: string | null = null;
  let lastRoom = -2;
  let reportedMove = false;
  const toward = new THREE.Vector2();
  const animate = (timestamp?: number) => {
    raf = requestAnimationFrame(animate);
    timer.update(timestamp);
    const delta = Math.min(timer.getDelta(), .25);
    const time = timer.getElapsed();
    const state = getView();
    applyView(state);

    // Requests from the HUD.
    if (state.travel.n !== lastTravel) { lastTravel = state.travel.n; spinOnArrival = false; gameOnArrival = null; guideTo(roomPose(state.travel.room)); }
    if (state.skin !== lastSkin) { mascot.setSkin(state.skin, lastSkin !== null); lastSkin = state.skin; }
    if (state.roulette.n !== lastRoulette) { lastRoulette = state.roulette.n; casino.spinRoulette(state.roulette.pocket, time); }
    if (state.guide.n !== lastGuide) {
      lastGuide = state.guide.n;
      const item = itemById.get(state.guide.id);
      if (item) {
        callbacks().onDeselect();
        mascot.guide({ id: item.exhibit.id, title: item.exhibit.title, stand: exhibitPose(item).position, plinth: item.holder.position.clone() }, (id) => callbacks().onSelect(id));
      }
    }
    if (state.selectedId !== lastSelected) {
      lastSelected = state.selectedId;
      const item = state.selectedId ? itemById.get(state.selectedId) : undefined;
      if (item) guideTo(exhibitPose(item));
    }

    let speed = 0;
    if (guide.active) {
      guide.t = Math.min(1, guide.t + delta / guide.duration);
      const s = guide.total * ease(guide.t);
      const position = pointAt(s);
      speed = guide.t < 1 ? GUIDE_SPEED * .7 : 0;
      const ahead = pointAt(Math.min(guide.total, s + .8));
      const heading = ahead.distanceTo(position) > .01 ? Math.atan2(-(ahead.x - position.x), -(ahead.z - position.z)) : guide.to.yaw;
      const start = THREE.MathUtils.smoothstep(s, 0, .9), end = THREE.MathUtils.smoothstep(s, guide.total - 1.6, guide.total);
      player.yaw = lerpAngle(lerpAngle(guide.from.yaw, heading, start), guide.to.yaw, end);
      player.pitch = THREE.MathUtils.lerp(THREE.MathUtils.lerp(guide.from.pitch, -.04, start), guide.to.pitch, end);
      player.position.set(position.x, EYE, position.z);
      player.bob += speed * delta * 2.4;
      if (guide.t >= 1) {
        guide.active = false; player.yaw = guide.to.yaw; player.pitch = guide.to.pitch;
        if (spinOnArrival) { spinOnArrival = false; spin(time); }
        if (gameOnArrival) { callbacks().onCasino(gameOnArrival); gameOnArrival = null; }
      }
    } else {
      // Keyboard: W/S or ↑/↓ walk, A/D or ←/→ step sideways, Shift runs.
      const ahead = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      const side = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      const top = keys.has("ShiftLeft") || keys.has("ShiftRight") ? RUN_SPEED : WALK_SPEED;
      const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
      const wanted = new THREE.Vector2();
      if (ahead || side) {
        autoWalk = null;
        wanted.set(-sin * ahead + cos * side, -cos * ahead - sin * side).normalize().multiplyScalar(top);
        if (!reportedMove) { reportedMove = true; callbacks().onMove(); }
      } else if (autoWalk) {
        toward.set(autoWalk.x - player.position.x, autoWalk.z - player.position.z);
        const remaining = toward.length();
        if (remaining < .12) autoWalk = null;
        else wanted.copy(toward).normalize().multiplyScalar(Math.min(WALK_SPEED * 1.2, remaining * 3));
      }
      player.velocity.lerp(wanted, 1 - Math.exp(-delta * 10));
      const moved = walk(player.velocity.x * delta, player.velocity.y * delta);
      speed = moved / Math.max(delta, 1e-3);
      if (autoWalk && player.velocity.length() > .5 && speed < .05) autoWalk = null; // stuck against something
      player.bob += speed * delta * 2.4;
    }

    camera.position.copy(player.position);
    camera.position.y += Math.sin(player.bob * 2) * .022 * Math.min(1, speed / WALK_SPEED);
    camera.rotation.set(player.pitch, player.yaw, 0);
    const markerMat = marker.material as THREE.MeshBasicMaterial;
    markerMat.opacity = autoWalk ? .55 + Math.sin(time * 6) * .25 : Math.max(0, markerMat.opacity - delta * 2);

    let nearest: string | null = null, nearestDistance = 3.2;
    items.forEach((item) => {
      if (!item.content.visible) return;
      const d = Math.hypot(player.position.x - item.holder.position.x, player.position.z - item.holder.position.z);
      if (d < nearestDistance) { nearestDistance = d; nearest = item.exhibit.id; }
    });
    if (nearest !== lastNearest) { lastNearest = nearest; callbacks().onNearest(nearest); }

    const roomNow = roomAt(player.position.x, player.position.z);
    if (roomNow !== lastRoom) { lastRoom = roomNow; callbacks().onRoom(roomNow); }

    items.forEach((item, index) => {
      if (!item.content.visible || !item.halo) return;
      item.holder.position.y = item.baseY + .12 + Math.sin(time * 1.3 + index) * .05;
      item.holder.rotation.y = Math.sin(time * .25 + index) * .35;
    });
    animators.forEach((fn) => fn(time));
    haloMats.forEach((mat, i) => { mat.opacity = .35 + Math.sin(time * 1.6 + i) * .2; });
    (sky.userData.stars as THREE.ShaderMaterial).uniforms.time.value = time;
    (sky.userData.planet as THREE.Mesh).rotation.y = time * .01;
    sky.position.copy(camera.position); // the sky is infinitely far away

    const selected = state.selectedId ? itemById.get(state.selectedId) : undefined;
    if (selected) {
      followSpot.position.set(selected.holder.position.x, 6, selected.holder.position.z + 1.2);
      followSpot.target.position.set(selected.holder.position.x, PLINTH_H, selected.holder.position.z);
      // Walking away from an object closes its card.
      const away = Math.hypot(player.position.x - selected.holder.position.x, player.position.z - selected.holder.position.z);
      if (!guide.active && away > 5.5) callbacks().onDeselect();
    }
    followSpot.intensity += ((selected ? 40 : 0) - followSpot.intensity) * .08;

    if (state.active && !wasActive) { wasActive = true; mascot.say("Marhba! Click me to chat.", 6); }
    slots.update(time, delta);
    casino.update(time);
    if (vaultOpenedAt >= 0 && time > vaultOpenedAt && vault.userData.open !== 1) {
      // The wheel turns, then the door slides into the wall; the doorway opens once it has cleared.
      const t = time - vaultOpenedAt;
      vaultWheel.rotation.x = Math.min(t, 1.2) * Math.PI * 1.5;
      const slide = THREE.MathUtils.clamp((t - 1.2) / 2.2, 0, 1);
      vault.position.z = DOOR_Z - ease(slide) * (DOOR_W + .05);
      renderer.shadowMap.needsUpdate = true;
      if (slide > .6) { const at = solids.indexOf(vaultLock); if (at >= 0) solids.splice(at, 1); }
      if (slide >= 1) vault.userData.open = 1;
    }
    mascot.update(delta, time);
    composer.render(delta);
    mascot.renderOverlay(renderer);
    if (!loading.firstFrame) { loading.firstFrame = true; loading.label = "Opening the doors"; reportLoad(); }
  };
  // Compile every shader up front (in parallel where the browser supports it) before the first frame,
  // so the page never freezes mid-walk on a new material.
  loading.label = "Compiling the light"; reportLoad();
  renderer.compileAsync(scene, camera).catch(() => undefined).then(() => mascot.compile(renderer)).finally(() => {
    if (disposed) return;
    loading.compiled = true; loading.label = "Opening the doors"; reportLoad();
    animate();
  });

  const resize = () => {
    const width = root.clientWidth, height = Math.max(root.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    composer.setSize(width, height);
  };
  const observer = new ResizeObserver(resize); observer.observe(root);

  return () => {
    disposed = true;
    window.clearTimeout(loadTimeout);
    timer.dispose();
    cancelAnimationFrame(raf); observer.disconnect();
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    canvas.removeEventListener("wheel", onWheel);
    mascot.dispose();
    slots.dispose();
    casino.dispose();
    disposeTree(scene);
    environment.dispose(); pmrem.dispose(); draco.dispose();
    composer.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
