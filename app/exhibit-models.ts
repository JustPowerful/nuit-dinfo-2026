// Procedural Three.js stand-ins for every exhibit. Each builder draws an object
// that sits on y = 0 and fits roughly inside a 1.2 × 1.65 × 1.2 volume, so it
// can rest on any plinth (archived objects also sit inside a 1.4 × 1.75 vitrine).
// When an exhibit has a real `model3D` file, the museum loads that instead and
// these models remain the fallback.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Exhibit } from "./collection";
import * as T from "./textures";

type V3 = [number, number, number];
type Animator = (time: number) => void;

export type Palette = ReturnType<typeof createPalette>;

export function createPalette() {
  const std = (color: string, roughness = .6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const textured = (set: T.TextureSet, color = "#ffffff", roughness = .6, metalness = 0, bumpScale = 1, extra: THREE.MeshStandardMaterialParameters = {}) =>
    std(color, roughness, metalness, { map: set.map, ...(set.bump ? { bumpMap: set.bump, bumpScale } : {}), ...extra });
  const bumped = (set: T.TextureSet, color: string, roughness: number, metalness: number, bumpScale = .6) =>
    std(color, roughness, metalness, { bumpMap: set.bump, bumpScale });
  const clear = (color: string, opacity: number, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: .04, metalness: 0, transparent: true, opacity, depthWrite: false, clearcoat: 1, envMapIntensity: 1.6, ...extra });
  const glow = (color: string, intensity = 1.6) => std(color, .3, 0, { emissive: color, emissiveIntensity: intensity });
  const holo = (color: string, opacity = .75) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

  const anodized = T.anodized();
  return {
    std, textured, glow, holo,
    graphite: bumped(anodized, "#1f2725", .38, .65, .35),
    gloss: std("#0c0f0f", .12, .3, { envMapIntensity: 1.4 }),
    aluminium: textured(T.brushedMetal(), "#e0e3df", .32, .85, .15),
    chrome: std("#d8dcda", .08, 1),
    white: textured(T.whitePaint(), "#d6d3c9", .55, .05, .15),
    brass: bumped(anodized, "#d0b780", .28, .8, .3),
    gold: textured(T.goldFoil(), "#ffffff", .3, .9, .4),
    mirrorGold: std("#f0c060", .08, 1, { envMapIntensity: 1.8 }),
    copper: bumped(anodized, "#c27a50", .3, .85, .3),
    wood: textured(T.wood(), "#ffffff", .65, 0, .25),
    rubber: bumped(anodized, "#151918", .92, 0, 1),
    carbon: textured(T.carbon(), "#ffffff", .3, .4, .25),
    paper: textured(T.inkPage(), "#bdb9ab", .95),
    ink: std("#2a2e2c", .9),
    teal: std("#5ca78e", .35, .4),
    leaf: textured(T.leafVeins(), "#ffffff", .7, 0, .25),
    soil: textured(T.soil(), "#ffffff", 1, 0, .5),
    mars: textured(T.marsSoil(), "#ffffff", .95, 0, .5),
    flesh: new THREE.MeshPhysicalMaterial({ color: "#b85c52", roughness: .42, clearcoat: .6, clearcoatRoughness: .3, sheen: .5, sheenColor: new THREE.Color("#ffb0a0") }),
    solar: textured(T.solarCells(), "#ffffff", .18, .6),
    ceramic: bumped(anodized, "#ece6d6", .4, .1, .2),
    mannequin: bumped(anodized, "#d9d6cd", .55, .05, .2),
    vaccine: std("#e0a8a0", .25, 0, { emissive: "#7a3e3a", emissiveIntensity: .25 }),
    glowMint: glow("#a8f0cc", 2.2),
    glowCyan: glow("#6fe0ff", 2.6),
    glowWarm: glow("#ffd7a0", 1.8),
    plasma: glow("#f2a0dd", 3),
    holoCyan: holo("#62d8ff"),
    holoMint: holo("#9ff0c8", .5),
    glass: clear("#e0f0ea", .22),
    ice: new THREE.MeshPhysicalMaterial({ map: T.ice().map, color: "#d8f0f6", roughness: .12, transparent: true, opacity: .55, depthWrite: false, clearcoat: 1 }),
  };
}

export type ModelKit = {
  group: THREE.Group;
  m: Palette;
  accent: THREE.MeshStandardMaterial;
  add: (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], position?: V3, rotation?: V3, scale?: V3) => THREE.Mesh;
  child: (position?: V3, rotation?: V3) => ModelKit;
  animate: (fn: Animator) => void;
  /** Marks a part that moves on its own, so it is kept out of static mesh merging. */
  dynamic: <O extends THREE.Object3D>(object: O) => O;
};

export function makeKit(group: THREE.Group, m: Palette, accent: THREE.MeshStandardMaterial, animators: Animator[]): ModelKit {
  return {
    group, m, accent,
    add(geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position); mesh.rotation.set(...rotation); mesh.scale.set(...scale);
      const additive = !Array.isArray(material) && material instanceof THREE.MeshBasicMaterial && material.blending === THREE.AdditiveBlending;
      mesh.castShadow = !additive; mesh.receiveShadow = !additive;
      group.add(mesh);
      return mesh;
    },
    child(position = [0, 0, 0], rotation = [0, 0, 0]) {
      const sub = new THREE.Group(); sub.position.set(...position); sub.rotation.set(...rotation); group.add(sub);
      return makeKit(sub, m, accent, animators);
    },
    animate(fn) { animators.push(fn); },
    dynamic(object) { object.userData.dynamic = true; return object; },
  };
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const rbox = (w: number, h: number, d: number, r = .02, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
const cyl = (top: number, bottom: number, height: number, segments = 32, open = false) => new THREE.CylinderGeometry(top, bottom, height, segments, 1, open);
const sph = (radius: number, w = 32, h = 20) => new THREE.SphereGeometry(radius, w, h);
const torus = (radius: number, tube: number, radial = 12, tubular = 64, arc = TAU) => new THREE.TorusGeometry(radius, tube, radial, tubular, arc);
const cone = (radius: number, height: number, segments = 24) => new THREE.ConeGeometry(radius, height, segments);
const capsule = (radius: number, length: number) => new THREE.CapsuleGeometry(radius, length, 8, 20);
const lathe = (profile: [number, number][], segments = 48) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
const tube = (points: V3[], radius: number, segments = 48, radial = 8) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), segments, radius, radial);

function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** A smooth lumpy blob, for organic shapes (hearts, brains, proteins, rocks). */
function organic(radius: number, amplitude: number, frequency: number, seed: number, detail = 5) {
  let geometry: THREE.BufferGeometry = new THREE.IcosahedronGeometry(radius, detail);
  geometry.deleteAttribute("normal"); geometry.deleteAttribute("uv");
  geometry = mergeVertices(geometry);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const n = Math.sin(v.x * frequency + seed) * Math.cos(v.y * frequency * 1.3 + seed * 2) + Math.sin(v.z * frequency * .9 - seed) * .6 + Math.sin((v.x + v.y) * frequency * 2.1 + seed) * .25;
    v.multiplyScalar(1 + n * amplitude);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Sphere cap facing +y with planar UVs, so a flat circular texture maps without distortion. */
function capWithPlanarUV(radius: number, angle: number) {
  const geometry = new THREE.SphereGeometry(radius, 48, 16, 0, TAU, 0, angle);
  const span = radius * Math.sin(angle);
  const position = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) uv.setXY(i, .5 + position.getX(i) / (2 * span), .5 - position.getZ(i) / (2 * span));
  return geometry;
}

const spin = (k: ModelKit, object: THREE.Object3D, speed: number, axis: "x" | "y" | "z" = "y") => {
  k.dynamic(object);
  k.animate((time) => { object.rotation[axis] = time * speed; });
};

const plinthDisc = (k: ModelKit, radius = .32, material?: THREE.Material) => {
  k.add(cyl(radius, radius + .03, .05, 48), material ?? k.m.graphite, [0, .025, 0]);
  k.add(torus(radius + .012, .006, 6, 64), k.m.brass, [0, .05, 0], [HALF_PI, 0, 0]);
};

/* ------------------------------------------------------------------ */
/* Builders                                                            */
/* ------------------------------------------------------------------ */

const BUILDERS: Record<string, (k: ModelKit) => void> = {
  // 2007 — multi-touch phone on a desk stand
  "exhibit-001": (k) => {
    const { m } = k;
    k.add(rbox(.46, .05, .34, .02), m.aluminium, [0, .025, 0]);
    k.add(rbox(.3, .5, .03, .012), m.aluminium, [0, .3, -.12], [-.32, 0, 0]);
    const phone = k.child([0, .74, .02], [-.14, 0, 0]);
    phone.add(rbox(.58, 1.12, .1, .07, 5), m.aluminium);
    phone.add(rbox(.585, .2, .102, .07, 5), m.gloss, [0, .46, 0]);
    phone.add(rbox(.55, 1.09, .012, .06, 4), m.gloss, [0, 0, .048]);
    const screen = m.std("#ffffff", .2, 0, { map: T.phoneScreen().map, emissive: "#ffffff", emissiveMap: T.phoneScreen().map, emissiveIntensity: .9 });
    phone.add(new THREE.PlaneGeometry(.46, .7), screen, [0, .03, .0551]);
    phone.add(torus(.042, .006, 8, 32), m.chrome, [0, -.44, .055]);
    phone.add(cyl(.036, .036, .004, 32), m.gloss, [0, -.44, .054], [HALF_PI, 0, 0]);
    phone.add(rbox(.1, .014, .006, .006), m.graphite, [0, .44, .056]);
    phone.add(cyl(.02, .02, .006, 20), m.gloss, [.18, .48, -.051], [HALF_PI, 0, 0]);
    [.3, .22].forEach((y) => phone.add(rbox(.012, .05, .03, .005), m.chrome, [-.293, y, 0]));
  },
  // 2007 — e-ink reader, page and keyboard
  "exhibit-002": (k) => {
    const { m } = k;
    k.add(rbox(.6, .04, .36, .015), m.wood, [0, .02, 0]);
    k.add(rbox(.6, .06, .05, .015), m.wood, [0, .07, .13]);
    const reader = k.child([0, .7, 0], [-.22, 0, 0]);
    reader.add(rbox(.74, 1.06, .055, .03, 4), m.white);
    reader.add(new THREE.PlaneGeometry(.54, .62), m.paper, [0, .14, .0281]);
    reader.add(rbox(.58, .66, .004, .005), m.ceramic, [0, .14, .025]);
    for (let row = 0; row < 4; row++) for (let key = 0; key < 10; key++)
      reader.add(rbox(.042, .03, .014, .008), m.ceramic, [-.243 + key * .054 + (row % 2) * .01, -.27 - row * .045, .028]);
    [-1, 1].forEach((side) => reader.add(rbox(.018, .26, .016, .006), m.ceramic, [side * .35, .1, .028]));
  },
  // 2010 — depth-sensing camera projecting its infrared dot field
  "exhibit-003": (k) => {
    const { m } = k;
    k.add(rbox(.44, .045, .26, .02), m.gloss, [0, .022, 0]);
    k.add(cyl(.04, .05, .2, 24), m.graphite, [0, .14, 0]);
    k.add(rbox(1.16, .2, .22, .08, 5), m.gloss, [0, .36, 0]);
    k.add(rbox(1.0, .12, .01, .04), m.std("#050606", .05, .2), [0, .36, .111]);
    const lens = (x: number, radius: number, tint: string) => {
      k.add(cyl(radius + .01, radius + .01, .012, 32), m.chrome, [x, .36, .113], [HALF_PI, 0, 0]);
      k.add(sph(radius, 24, 12), m.std(tint, .05, .4, { envMapIntensity: 2 }), [x, .36, .113], [0, 0, 0], [1, 1, .35]);
    };
    lens(-.27, .028, "#2c0d0d"); lens(.02, .03, "#0c1d2e"); lens(.25, .028, "#101010");
    k.add(sph(.008, 12, 8), m.glow("#7cff9a", 3), [-.1, .36, .116]);
    for (let s = 0; s < 6; s++) k.add(box(.08, .006, .02), m.graphite, [-.46 + s * .012, .27, .08]);
    const count = 320, positions = new Float32Array(count * 3), random = seeded(3);
    for (let i = 0; i < count; i++) {
      const depth = .15 + random() * .55;
      positions.set([-.27 + (random() - .5) * depth * 1.6, .36 + (random() - .5) * depth * 1.1, .13 + depth], i * 3);
    }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const dots = new THREE.Points(geometry, new THREE.PointsMaterial({ color: "#ff6a5a", size: .016, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false }));
    k.group.add(dots);
    k.animate((time) => { (dots.material as THREE.PointsMaterial).opacity = .45 + Math.sin(time * 3) * .3; });
  },
  // 2012 — nuclear-powered Mars rover on a patch of Martian ground
  "exhibit-004": (k) => {
    const { m } = k;
    k.add(cyl(.64, .66, .05, 48), m.mars, [0, .025, 0]);
    const random = seeded(12);
    for (let i = 0; i < 9; i++) {
      const a = random() * TAU, r = .35 + random() * .25;
      k.add(new THREE.DodecahedronGeometry(.02 + random() * .04, 0), m.std("#6d3b28", .95), [Math.cos(a) * r, .06, Math.sin(a) * r], [random() * 3, random() * 3, 0], [1, .6, 1]);
    }
    const wheelY = .16;
    [-.36, -.02, .34].forEach((x) => [-.33, .33].forEach((z) => {
      const wheel = k.child([x, wheelY, z], [HALF_PI, 0, 0]);
      wheel.add(cyl(.1, .1, .085, 32), m.aluminium);
      [-.03, 0, .03].forEach((y) => wheel.add(torus(.1, .008, 6, 40), m.graphite, [0, y, 0], [HALF_PI, 0, 0]));
      wheel.add(cyl(.035, .035, .1, 16), m.graphite);
      for (let s = 0; s < 6; s++) wheel.add(box(.008, .09, .14), m.aluminium, [0, 0, 0], [0, s / 6 * Math.PI, 0]);
      k.add(cyl(.014, .014, .14, 10), m.aluminium, [x, wheelY + .1, z]);
    }));
    [-.33, .33].forEach((z) => {
      k.add(box(.44, .03, .03), m.aluminium, [-.17, .29, z], [0, 0, -.18]);
      k.add(box(.4, .03, .03), m.aluminium, [.18, .28, z], [0, 0, .12]);
      k.add(cyl(.03, .03, .05, 16), m.graphite, [0, .33, z], [HALF_PI, 0, 0]);
    });
    k.add(rbox(.66, .2, .44, .02), m.white, [0, .42, 0]);
    k.add(box(.68, .02, .46), m.aluminium, [0, .53, 0]);
    k.add(box(.2, .06, .14), m.gold, [-.1, .57, .08]);
    k.add(box(.12, .08, .1), m.white, [.12, .58, -.1]);
    k.add(cyl(.04, .04, .08, 16), m.graphite, [-.05, .58, -.12]);
    // Mast and head
    k.add(cyl(.022, .026, .5, 12), m.white, [.24, .8, .15]);
    k.add(rbox(.2, .1, .11, .015), m.white, [.24, 1.08, .15]);
    k.add(cyl(.032, .032, .03, 20), m.std("#121820", .05, .3), [.24, 1.1, .21], [HALF_PI, 0, 0]);
    [-.06, .06].forEach((dx) => k.add(cyl(.016, .016, .02, 16), m.std("#121820", .05, .3), [.24 + dx, 1.06, .21], [HALF_PI, 0, 0]));
    // Antennas, RTG and arm
    k.add(cyl(.11, .11, .015, 6), m.white, [-.12, .66, -.12], [.7, 0, .3]);
    k.add(cyl(.01, .01, .14, 8), m.white, [-.12, .6, -.12]);
    k.add(cyl(.012, .012, .2, 8), m.white, [.05, .66, -.18]);
    const rtg = k.child([-.42, .5, 0], [0, 0, .85]);
    rtg.add(cyl(.075, .085, .3, 20), m.graphite);
    for (let fin = 0; fin < 8; fin++) rtg.add(box(.018, .28, .08), m.graphite, [Math.cos(fin / 8 * TAU) * .095, 0, Math.sin(fin / 8 * TAU) * .095], [0, -fin / 8 * TAU, 0]);
    const arm = k.child([.36, .4, .16], [0, -.5, 0]);
    arm.add(box(.3, .035, .035), m.aluminium, [.15, 0, 0]);
    arm.add(box(.035, .035, .22), m.aluminium, [.3, 0, -.11]);
    arm.add(cyl(.055, .055, .08, 16), m.graphite, [.3, -.03, -.24]);
  },
  // 2012 — CRISPR: a DNA helix held and cut by the Cas9 protein, guided by RNA
  "exhibit-005": (k) => {
    const { m } = k;
    plinthDisc(k, .3);
    const steps = 24, rise = .052, radius = .2, turn = .5;
    const strand = (phase: number) => Array.from({ length: steps * 3 + 1 }, (_, i): V3 => {
      const t = i / 3, a = t * turn + phase;
      return [Math.cos(a) * radius, .14 + t * rise, Math.sin(a) * radius];
    });
    k.add(tube(strand(0), .018, 240, 10), m.teal);
    k.add(tube(strand(Math.PI), .018, 240, 10), m.brass);
    const bases = [m.std("#e27a5f", .4), m.std("#e6c45a", .4), m.std("#62a8d8", .4), m.std("#8fcf7a", .4)];
    for (let s = 0; s < steps; s++) {
      if (s >= 11 && s <= 13) continue;
      const a = s * turn, y = .14 + s * rise;
      const rung = k.child([0, y, 0], [0, -a, 0]);
      rung.add(cyl(.009, .009, radius * .98, 8), bases[s % 4], [radius / 2, 0, 0], [0, 0, HALF_PI]);
      rung.add(cyl(.009, .009, radius * .98, 8), bases[(s + 2) % 4], [-radius / 2, 0, 0], [0, 0, HALF_PI]);
    }
    k.add(organic(.25, .1, 9, 4), new THREE.MeshPhysicalMaterial({ color: "#9fd8c8", roughness: .25, transparent: true, opacity: .42, depthWrite: false, clearcoat: 1 }), [0, .78, 0], [0, 0, 0], [1.25, .8, 1.15]);
    k.add(tube([[-.32, .7, .2], [-.12, .8, .12], [.05, .76, .05], [.18, .84, -.05], [.34, .92, -.1]], .011, 60), m.glow("#ffa860", 1.2));
    k.add(torus(.33, .006, 6, 96), m.glowMint, [0, .78, 0], [HALF_PI, 0, 0]);
  },
  // 2013 — 3D-printed heart model on its print bed
  "exhibit-006": (k) => {
    const { m } = k;
    k.add(rbox(.6, .04, .5, .01), m.white, [0, .02, 0]);
    for (let i = -5; i <= 5; i++) { k.add(box(.58, .003, .004), m.graphite, [0, .041, i * .045]); k.add(box(.004, .003, .48), m.graphite, [i * .052, .041, 0]); }
    k.add(cyl(.05, .07, .14, 16), m.ceramic, [0, .11, 0]);
    k.add(organic(.32, .09, 7, 2), m.flesh, [0, .5, 0], [0, 0, .35], [.95, 1.15, .85]);
    k.add(organic(.17, .1, 9, 5), m.flesh, [.15, .66, .06], [0, 0, -.2]);
    const artery = m.std("#c34a42", .4, 0, { emissive: "#3a0b08", emissiveIntensity: .3 });
    const vein = m.std("#5a6fb0", .45);
    k.add(tube([[-.04, .66, .02], [-.06, .9, .02], [.06, 1.04, 0], [.2, .98, -.02], [.22, .78, -.05]], .055, 64, 14), artery);
    [[-.02, .98], [.06, 1.06], [.14, 1.04]].forEach(([x, y]) => k.add(cyl(.016, .02, .14, 10), artery, [x, y + .06, 0]));
    k.add(tube([[.06, .62, .14], [.02, .82, .16], [-.12, .9, .12], [-.24, .88, .06]], .045, 48, 12), vein);
    k.add(tube([[-.2, .3, -.02], [-.24, .55, -.04], [-.2, .82, -.06]], .042, 48, 12), vein);
    k.add(tube([[-.02, .72, .24], [.06, .55, .27], [.04, .36, .24], [-.04, .26, .16]], .012, 40), artery);
    k.add(tube([[.12, .7, .22], [.2, .55, .2], [.18, .38, .12]], .01, 40), artery);
  },
  // 2015 — the reusable booster, legs deployed on a landing pad
  "exhibit-007": (k) => {
    const { m } = k;
    k.add(cyl(.58, .6, .03, 48), m.textured(T.concrete(), "#bdbdbd", .9), [0, .015, 0]);
    k.add(torus(.44, .014, 6, 64), m.ceramic, [0, .032, 0], [HALF_PI, 0, 0]);
    [0, HALF_PI].forEach((r) => k.add(box(.5, .002, .04), m.ceramic, [0, .032, 0], [0, r + Math.PI / 4, 0]));
    k.add(cyl(.15, .15, .1, 32), m.graphite, [0, .16, 0]);
    for (let i = 0; i < 9; i++) {
      const a = i / 8 * TAU, r = i === 8 ? 0 : .09;
      k.add(cone(.028, .07, 16), m.graphite, [Math.cos(a) * r, .085, Math.sin(a) * r]);
    }
    k.add(cyl(.13, .13, 1.2, 40), m.textured(T.sootGradient(), "#ffffff", .5, .1, .6), [0, .81, 0]);
    k.add(cyl(.133, .133, .22, 40), m.gloss, [0, 1.52, 0]);
    k.add(box(.04, .3, .01), m.ink, [0, 1.0, .131]);
    for (let i = 0; i < 4; i++) {
      const angle = i * HALF_PI + Math.PI / 4;
      const leg = k.child([0, 0, 0], [0, -angle, 0]);
      leg.add(box(.04, .62, .025), m.carbon, [.25, .36, 0], [0, 0, .42]);
      leg.add(box(.018, .4, .018), m.aluminium, [.18, .32, 0], [0, 0, -.25]);
      leg.add(rbox(.09, .02, .07, .008), m.graphite, [.37, .03, 0]);
      const fin = k.child([0, 0, 0], [0, -angle + Math.PI / 4, 0]);
      fin.add(box(.12, .1, .012), m.graphite, [.19, 1.58, 0]);
      for (let g = 0; g < 4; g++) fin.add(box(.004, .1, .016), m.aluminium, [.14 + g * .03, 1.58, 0]);
    }
  },
  // 2016 — a 19 × 19 Go board mid-game, with stone bowls
  "exhibit-008": (k) => {
    const { m } = k;
    const top = m.textured(T.goBoard(), "#ffffff", .55, 0, .5);
    const side = m.wood;
    [-.34, .34].forEach((x) => [-.34, .34].forEach((z) => k.add(lathe([[0, 0], [.05, 0], [.06, .04], [.04, .1], [.05, .13], [0, .13]], 24), side, [x, 0, z])));
    k.add(box(.86, .14, .86), [side, side, top, side, side, side], [0, .2, 0]);
    const step = .86 * (1 - .12) / 18, origin = -.86 * .44;
    const stones: [number, number, boolean][] = [[3, 3, true], [15, 15, false], [3, 15, true], [15, 3, false], [9, 9, true], [10, 10, false], [4, 13, true], [13, 4, false], [16, 9, true], [2, 9, false], [10, 4, true], [8, 15, false], [12, 12, true], [5, 5, false], [14, 7, true], [6, 11, false], [11, 13, true]];
    const black = m.std("#0f1111", .25, .1, { envMapIntensity: 1.4 }), whiteStone = m.std("#f2efe6", .2, 0, { envMapIntensity: 1.4 });
    stones.forEach(([gx, gz, isBlack]) => k.add(sph(.022, 20, 10), isBlack ? black : whiteStone, [origin + gx * step, .278, origin + gz * step], [0, 0, 0], [1, .42, 1]));
    k.add(sph(.022, 20, 10), m.glowMint, [origin + 4 * step, .28, origin + 9 * step], [0, 0, 0], [1, .42, 1]); // move 37
    [[-.55, .48, black], [.55, .48, whiteStone]].forEach(([x, z, stone]) => {
      k.add(lathe([[0, 0], [.09, .01], [.11, .06], [.1, .1], [0, .1]], 32), m.wood, [x as number, 0, z as number]);
      for (let i = 0; i < 5; i++) k.add(sph(.018, 12, 8), stone as THREE.Material, [(x as number) + Math.cos(i * 1.3) * .04, .1, (z as number) + Math.sin(i * 1.3) * .04], [0, 0, 0], [1, .42, 1]);
    });
  },
  // 2016 — CubeSat with deployed solar wings
  "exhibit-009": (k) => {
    const { m } = k;
    plinthDisc(k, .26);
    k.add(cyl(.01, .012, .48, 12), m.aluminium, [0, .29, 0]);
    const sat = k.child([0, .78, 0], [0, .4, 0]);
    sat.add(box(.28, .28, .28), m.gold);
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([x, z]) => sat.add(box(.026, .32, .026), m.aluminium, [x * .145, 0, z * .145]));
    [-1, 1].forEach((y) => sat.add(box(.31, .012, .31), m.aluminium, [0, y * .145, 0]));
    sat.add(box(.22, .22, .006), m.solar, [0, 0, .146]);
    [-1, 1].forEach((side) => {
      const wing = sat.child([side * .155, 0, 0]);
      wing.add(box(.004, .02, .02), m.aluminium, [side * .01, 0, 0]);
      wing.add(box(.27, .27, .008), m.solar, [side * .155, 0, 0]);
      wing.add(box(.27, .27, .002), m.white, [side * .155, 0, -.006]);
      wing.add(box(.27, .27, .008), m.solar, [side * .43, 0, 0]);
      wing.add(box(.004, .27, .01), m.aluminium, [side * .292, 0, 0]);
    });
    sat.add(cyl(.035, .04, .04, 20), m.gloss, [0, .05, .165], [HALF_PI, 0, 0]);
    sat.add(box(.004, .4, .012), m.aluminium, [.1, .34, .1], [0, 0, -.2]);
    sat.add(box(.004, .3, .012), m.aluminium, [-.1, -.28, .1], [0, 0, .15]);
    k.dynamic(sat.group);
    k.animate((time) => { sat.group.rotation.y = .4 + Math.sin(time * .5) * .35; });
  },
  // 2020 — mRNA vaccine vials in a cold-chain rack
  "exhibit-010": (k) => {
    const { m } = k;
    k.add(rbox(1.0, .12, .4, .02), m.white, [0, .06, 0]);
    k.add(rbox(1.04, .02, .44, .01), m.std("#6fb3d8", .3, .2), [0, .005, 0]);
    const label = m.std("#ffffff", .5, 0, { map: T.labelVial().map });
    [-.3, 0, .3].forEach((x, i) => {
      k.add(cyl(.085, .085, .02, 24), m.gloss, [x, .121, 0]);
      k.add(lathe([[0, 0], [.08, 0], [.082, .005], [.082, .3], [.07, .33], [.045, .36], [.045, .39], [.055, .4], [0, .4]], 40), m.glass, [x, .12, 0]);
      k.add(cyl(.07, .07, .2, 32), m.vaccine, [x, .23, 0]);
      k.add(cyl(.0835, .0835, .17, 40, true), label, [x, .29, 0], [0, -HALF_PI + .3, 0]);
      k.add(cyl(.06, .06, .05, 32), m.aluminium, [x, .53, 0]);
      k.add(cyl(.064, .06, .025, 32), i === 1 ? m.std("#d65252", .4) : m.std("#e8b448", .4), [x, .565, 0]);
    });
    k.add(new THREE.PlaneGeometry(.3, .07), m.std("#ffffff", .6, 0, { map: T.labelVial().map }), [.32, .07, .2011]);
  },
  // 2021 — Mars helicopter (fallback; a NASA model replaces it when available)
  "exhibit-011": (k) => {
    const { m } = k;
    plinthDisc(k, .4, m.mars);
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([x, z]) => {
      const leg = k.child([x * .12, .22, z * .12], [-z * .4, 0, x * .4]);
      leg.add(cyl(.008, .01, .44, 8), m.carbon);
      leg.add(sph(.025, 12, 8), m.aluminium, [0, -.22, 0]);
    });
    k.add(rbox(.22, .18, .2, .02), m.std("#f0ede4", .5), [0, .46, 0]);
    k.add(box(.225, .04, .205), m.gold, [0, .4, 0]);
    k.add(cyl(.018, .018, .5, 10), m.aluminium, [0, .8, 0]);
    const lower = k.child([0, .72, 0]), upper = k.child([0, .84, 0]);
    [lower, upper].forEach((rotor) => [0, Math.PI].forEach((r) => rotor.add(box(.6, .01, .07), m.carbon, [.3, 0, 0], [.08, r, 0])));
    spin(k, lower.group, 2.2); spin(k, upper.group, -2.2);
    k.add(box(.42, .014, .24), m.solar, [0, 1.08, 0]);
  },
  // 2021 — space telescope primary mirror: gold beryllium segments and secondary mirror
  "exhibit-012": (k) => {
    const { m } = k;
    plinthDisc(k, .34);
    k.add(cyl(.03, .04, .5, 12), m.aluminium, [0, .3, 0]);
    const mount = k.child([0, .9, 0], [-.22, 0, 0]);
    mount.add(cyl(.42, .42, .03, 6), m.gloss, [0, 0, -.03], [HALF_PI, 0, 0]);
    const r = .145, gap = r * Math.sqrt(3) + .012;
    const centres: [number, number][] = [[0, 0], ...Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos(i * Math.PI / 3 + Math.PI / 6) * gap, Math.sin(i * Math.PI / 3 + Math.PI / 6) * gap])];
    centres.forEach(([x, y], i) => {
      if (i === 0) { mount.add(cyl(.05, .05, .05, 24), m.gloss, [x, y, .01], [HALF_PI, 0, 0]); return; }
      mount.add(cyl(r, r, .025, 6), m.mirrorGold, [x, y, .005], [HALF_PI, 0, 0]);
      for (let a = 0; a < 3; a++) mount.add(cyl(.008, .008, .04, 8), m.aluminium, [x + Math.cos(a * 2.1) * .06, y + Math.sin(a * 2.1) * .06, -.015], [HALF_PI, 0, 0]);
    });
    [0, 2.1, 4.2].forEach((a) => {
      const from = new THREE.Vector3(Math.cos(a) * .4, Math.sin(a) * .4, 0), to = new THREE.Vector3(0, 0, .5);
      const strut = mount.add(cyl(.006, .006, from.distanceTo(to), 8), m.carbon, from.clone().lerp(to, .5).toArray() as V3);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    });
    mount.add(cyl(.05, .05, .02, 6), m.mirrorGold, [0, 0, .5], [HALF_PI, 0, 0]);
  },
  // 2022 — conversational AI, imagined as a holographic arc reactor of rotating arcs
  "exhibit-013": (k) => {
    const { m } = k;
    k.add(cyl(.42, .46, .06, 64), m.gloss, [0, .03, 0]);
    k.add(new THREE.CircleGeometry(.4, 64), m.std("#000000", .3, 0, { map: T.reactorFace().map, emissive: "#ffffff", emissiveMap: T.reactorFace().map, emissiveIntensity: 1.6, transparent: true }), [0, .061, 0], [-HALF_PI, 0, 0]);
    k.add(cone(.36, 1.3, 48), new THREE.MeshBasicMaterial({ color: "#62d8ff", transparent: true, opacity: .06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), [0, .72, 0], [Math.PI, 0, 0]);
    const centre = .78;
    k.add(sph(.09, 32, 20), m.glowCyan, [0, centre, 0]);
    k.add(sph(.16, 32, 20), m.glass, [0, centre, 0]);
    const core = k.add(torus(.12, .012, 8, 64), m.glowCyan, [0, centre, 0]);
    const wire = k.add(new THREE.IcosahedronGeometry(.46, 2), new THREE.MeshBasicMaterial({ color: "#62d8ff", wireframe: true, transparent: true, opacity: .07, blending: THREE.AdditiveBlending, depthWrite: false }), [0, centre, 0]);
    const arcs: { mesh: THREE.Object3D; axis: THREE.Vector3; speed: number }[] = [];
    const arcSpecs: [number, number, number, number, string][] = [
      [.24, .012, Math.PI * 1.4, .9, "#9fefff"], [.3, .006, Math.PI * .9, -1.3, "#62d8ff"], [.37, .016, Math.PI * 1.1, .6, "#62d8ff"],
      [.44, .005, Math.PI * 1.6, -.4, "#cfffff"], [.5, .01, Math.PI * .7, .8, "#3fb6ff"], [.56, .004, Math.PI * 1.3, -.7, "#9fefff"],
    ];
    arcSpecs.forEach(([radius, thickness, arc, speed, color], i) => {
      const holder = k.child([0, centre, 0], [i * .7, i * 1.1, i * .4]);
      holder.add(torus(radius, thickness, 6, 120, arc), m.holo(color, .9));
      arcs.push({ mesh: k.dynamic(holder.group), axis: new THREE.Vector3(Math.sin(i), Math.cos(i * 1.7), Math.sin(i * .6)).normalize(), speed });
    });
    // Two segmented "tick" rings, like a HUD dial.
    [[.62, 48, 0], [.34, 24, 1]].forEach(([radius, count, ring]) => {
      const dial = k.child([0, centre, 0], [HALF_PI + (ring ? .5 : -.2), 0, 0]);
      for (let i = 0; i < count; i++) {
        const a = i / count * TAU;
        dial.add(box(i % 4 ? .01 : .025, .004, .03), m.holo("#62d8ff", i % 4 ? .5 : .95), [Math.cos(a) * radius, Math.sin(a) * radius, 0], [0, 0, a]);
      }
      arcs.push({ mesh: k.dynamic(dial.group), axis: new THREE.Vector3(0, 0, 1), speed: ring ? -.5 : .25 });
    });
    const panels = [
      ["SYSTEMS NOMINAL", "Language model · online", "Context · 128k tokens", "Latency · 240 ms", "Mood · curious"],
      ["QUERY", "\"Summarise the week\"", "Drafting reply…", "Sources · 14", "Confidence · 0.92"],
    ].map((lines, i) => k.add(new THREE.PlaneGeometry(.42, .42), new THREE.MeshBasicMaterial({ map: T.hologramPanel(lines, `jarvis-${i}`).map, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      [i ? .52 : -.52, centre + .25, .12], [0, i ? -.5 : .5, 0]));
    [core, wire, ...panels].forEach((part) => k.dynamic(part));
    const q = new THREE.Quaternion();
    k.animate((time) => {
      arcs.forEach(({ mesh, axis, speed }) => { q.setFromAxisAngle(axis, speed * .016); mesh.quaternion.premultiply(q); });
      core.rotation.x = time * 1.5; core.rotation.y = time;
      wire.rotation.y = -time * .1;
      panels.forEach((panel, i) => { panel.position.y = centre + .25 + Math.sin(time * 1.1 + i * 2) * .03; });
    });
  },
  // 2024 — brain-computer interface implant, its threads reaching into cortex
  "exhibit-014": (k) => {
    const { m } = k;
    plinthDisc(k, .36);
    k.add(organic(.3, .06, 22, 7), new THREE.MeshPhysicalMaterial({ color: "#e3a7a2", roughness: .35, clearcoat: .8, transparent: true, opacity: .8, sheen: .6, sheenColor: new THREE.Color("#ffd0c8") }), [0, .3, 0], [0, 0, 0], [1.25, .75, 1.05]);
    k.add(cyl(.02, .025, .5, 12), m.aluminium, [.36, .3, -.12]);
    const coin = k.child([0, .9, 0], [.9, 0, 0]);
    coin.add(cyl(.2, .2, .06, 64), m.aluminium);
    coin.add(cyl(.17, .17, .004, 64), m.std("#ffffff", .4, .3, { map: T.circuit().map }), [0, .031, 0]);
    coin.add(torus(.185, .008, 6, 64), m.glowMint, [0, .032, 0], [HALF_PI, 0, 0]);
    coin.add(rbox(.08, .01, .05, .004), m.gloss, [0, .036, 0]);
    coin.add(cyl(.19, .2, .02, 64), m.std("#4f6a8a", .3, .6), [0, -.04, 0]);
    const random = seeded(14);
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * TAU, spread = .18 + random() * .16;
      k.add(tube([
        [Math.cos(angle) * .06, .85, Math.sin(angle) * .06 - .03],
        [Math.cos(angle) * spread * .6, .66, Math.sin(angle) * spread * .6],
        [Math.cos(angle) * spread, .46 + random() * .04, Math.sin(angle) * spread * .8],
      ], .0035, 32, 5), i % 3 ? m.copper : m.glow("#ffd6a0", 1.2));
    }
  },
  // 2026 — soft robotic exosuit, worn by a museum mannequin
  "exhibit-015": (k) => {
    const { m } = k;
    plinthDisc(k, .36);
    const fabricMat = m.textured(T.fabric("#2f4d59", "exo"), "#ffffff", .85, 0, .35);
    const strap = m.textured(T.fabric("#c9a24c", "strap"), "#ffffff", .7, 0, .3);
    const figure = k.child([0, .05, 0], [0, .45, 0]);
    const s = figure;
    // Mannequin body (≈1.5 m scaled to fit the case)
    s.add(sph(.085, 32, 20), m.mannequin, [0, 1.44, .01], [0, 0, 0], [.92, 1.1, 1]);
    s.add(cyl(.035, .042, .08, 16), m.mannequin, [0, 1.33, 0]);
    s.add(lathe([[0, 0], [.1, 0], [.115, .05], [.11, .14], [.135, .26], [.15, .34], [.13, .4], [.06, .44], [0, .44]], 40), m.mannequin, [0, .86, 0], [0, 0, 0], [1, 1, .7]);
    [-1, 1].forEach((side) => {
      const leg = s.child([side * .065, .86, 0]);
      leg.add(capsule(.052, .3), m.mannequin, [0, -.2, 0]);
      leg.add(sph(.045, 16, 12), m.mannequin, [0, -.41, .005]);
      leg.add(capsule(.04, .3), m.mannequin, [0, -.6, -.01]);
      leg.add(rbox(.075, .05, .2, .02), m.gloss, [0, -.8, .04]);
      const arm = s.child([side * .175, 1.23, 0], [0, 0, side * .1]);
      arm.add(sph(.045, 16, 12), m.mannequin);
      arm.add(capsule(.035, .22), m.mannequin, [0, -.15, 0]);
      arm.add(capsule(.03, .2, ), m.mannequin, [0, -.4, .03], [-.15, 0, 0]);
      arm.add(sph(.03, 12, 8), m.mannequin, [0, -.55, .05]);
    });
    // The suit: textile vest, hip belt, thigh and calf wraps, back actuator and cables.
    s.add(lathe([[.12, 0], [.125, .1], [.14, .22], [.152, .3], [.1, .34]], 40), fabricMat, [0, 1.0, 0], [0, 0, 0], [1, 1, .74]);
    [-1, 1].forEach((side) => s.add(tube([[side * .08, 1.36, .07], [side * .13, 1.33, .1], [side * .14, 1.18, .11], [side * .1, 1.02, .09]], .012, 24), strap));
    [-1, 1].forEach((side) => s.add(tube([[side * .08, 1.36, -.07], [side * .13, 1.33, -.1], [side * .13, 1.15, -.11], [side * .1, 1.02, -.09]], .012, 24), strap));
    s.add(torus(.12, .022, 10, 48), strap, [0, .9, 0], [HALF_PI, 0, 0], [1, .74, 1]);
    s.add(rbox(.07, .05, .02, .008), m.aluminium, [0, .9, .095]);
    const pack = s.child([0, 1.08, -.13]);
    pack.add(rbox(.18, .22, .07, .02), m.carbon);
    pack.add(rbox(.12, .05, .02, .008), k.accent, [0, .06, -.036]);
    [-.05, .05].forEach((x) => pack.add(cyl(.024, .024, .08, 20), m.aluminium, [x, -.06, -.04], [HALF_PI, 0, 0]));
    pack.add(sph(.008, 8, 6), m.glowMint, [.06, .09, -.037]);
    [-1, 1].forEach((side) => {
      const x = side * .065;
      s.add(cyl(.062, .062, .14, 32, true), fabricMat, [x, .67, 0]);
      s.add(torus(.062, .008, 6, 32), strap, [x, .74, 0], [HALF_PI, 0, 0]);
      s.add(torus(.062, .008, 6, 32), strap, [x, .6, 0], [HALF_PI, 0, 0]);
      s.add(cyl(.05, .05, .12, 32, true), fabricMat, [x, .3, -.01]);
      s.add(torus(.05, .008, 6, 32), strap, [x, .36, -.01], [HALF_PI, 0, 0]);
      s.add(cyl(.028, .028, .03, 20), m.aluminium, [x + side * .05, .45, 0], [0, 0, HALF_PI]);
      s.add(torus(.022, .006, 6, 24), k.accent, [x + side * .066, .45, 0], [0, HALF_PI, 0]);
      // Bowden cables: from the back pack, down the back of the thigh, to the calf anchor.
      s.add(tube([[side * .05, 1.0, -.15], [x, .86, -.12], [x, .62, -.075], [x + side * .02, .45, -.06], [x, .32, -.06]], .006, 48, 6), m.graphite);
      s.add(tube([[side * .03, 1.0, -.15], [x - side * .02, .82, -.1], [x - side * .02, .64, -.065]], .005, 32, 6), m.copper);
    });
  },
  // 2028 — solid-state battery cell, cut away to show its layers
  "exhibit-016": (k) => {
    const { m } = k;
    plinthDisc(k, .4);
    const layers = [m.copper, m.std("#efe8d6", .5), m.std("#4a4f52", .5, .3), m.aluminium];
    for (let i = 0; i < 11; i++) k.add(box(.66, .036, .42), layers[i % layers.length], [0, .14 + i * .05, 0]);
    k.add(box(.7, .64, .02), m.aluminium, [0, .4, -.24]);
    k.add(box(.02, .64, .46), m.aluminium, [-.35, .4, -.01]);
    k.add(box(.7, .02, .46), m.aluminium, [0, .09, -.01]);
    k.add(box(.7, .64, .46), m.glass, [0, .4, -.01]);
    k.add(box(.012, .56, .42), m.glowMint, [.34, .4, 0]);
    k.add(rbox(.1, .08, .06, .01), m.brass, [-.22, .77, 0]);
    k.add(rbox(.1, .08, .06, .01), m.graphite, [.22, .77, 0]);
    k.add(box(.3, .1, .004), m.std("#ffffff", .5, 0, { map: T.hologramPanel(["SOLID-STATE", "700 km · 10 min"], "cell", "#2f4d59").map, transparent: true }), [0, .3, .224]);
  },
  // 2030 — a house wearing transparent solar glass
  "exhibit-017": (k) => {
    const { m } = k;
    k.add(rbox(1.0, .05, .8, .01), m.std("#5a7d4c", .9, 0, { map: T.leafVeins().map }), [0, .025, 0]);
    const plaster = m.textured(T.plaster("#e9e4d8", "house"), "#ffffff", .85, 0, .8);
    k.add(box(.6, .36, .42), plaster, [0, .23, 0]);
    const roofGlass = new THREE.MeshPhysicalMaterial({ map: T.solarCells().map, color: "#a8c4e0", roughness: .08, metalness: .3, clearcoat: 1, transparent: true, opacity: .88 });
    [-1, 1].forEach((side) => {
      k.add(box(.7, .015, .3), roofGlass, [0, .5, side * .12], [side * .62, 0, 0]);
      k.add(box(.7, .02, .012), m.brass, [0, .41, side * .245]);
    });
    k.add(box(.7, .02, .02), m.brass, [0, .6, 0]);
    const warm = m.glowWarm;
    [[-.18, .26], [.18, .26]].forEach(([x, y]) => {
      k.add(box(.12, .14, .004), warm, [x, y, .212]);
      k.add(box(.004, .14, .008), m.graphite, [x, y, .214]);
      k.add(box(.12, .004, .008), m.graphite, [x, y, .214]);
    });
    k.add(box(.1, .2, .004), m.wood, [0, .15, .212]);
    k.add(box(.22, .12, .004), m.std("#9cc8e4", .1, .3, { emissive: "#2a5d80", emissiveIntensity: .4 }), [-.3005, .27, 0], [0, HALF_PI, 0]);
    k.add(rbox(.12, .16, .08, .015), m.white, [.38, .1, .1]);
    k.add(sph(.012, 8, 6), m.glowMint, [.38, .15, .142]);
    const flow = k.add(tube([[.3, .48, .1], [.38, .4, .12], [.38, .18, .14]], .006, 24), m.glowMint.clone());
    k.animate((time) => { (flow.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.4 + Math.sin(time * 3) * .8; });
    [[-.38, -.25], [.36, -.28], [-.42, .26]].forEach(([x, z], i) => {
      k.add(cyl(.012, .015, .12, 8), m.wood, [x, .1, z]);
      k.add(sph(.07 + i * .01, 16, 12), m.leaf, [x, .2, z]);
    });
  },
  // 2033 — six-rotor electric air taxi
  "exhibit-018": (k) => {
    const { m } = k;
    plinthDisc(k, .3);
    [-.14, .14].forEach((z) => {
      k.add(rbox(.8, .02, .025, .01), m.graphite, [0, .1, z]);
      [-.2, .2].forEach((x) => k.add(cyl(.01, .01, .26, 8), m.graphite, [x, .22, z]));
    });
    k.add(lathe([[0, -.36], [.08, -.34], [.15, -.22], [.17, -.05], [.16, .12], [.1, .3], [.03, .4], [0, .41]], 48), m.white, [0, .48, 0], [0, 0, -HALF_PI]);
    k.add(sph(.15, 32, 16), m.glass, [.16, .54, 0], [0, 0, 0], [1.3, .7, .95]);
    k.add(box(.5, .015, .345), k.accent, [-.02, .45, 0]);
    k.add(box(.12, .14, .01), m.white, [-.38, .6, 0], [0, 0, -.35]);
    for (let i = 0; i < 6; i++) {
      const angle = i / 6 * TAU + Math.PI / 6;
      const arm = k.child([0, 0, 0], [0, -angle, 0]);
      arm.add(rbox(.5, .025, .035, .01), m.carbon, [.32, .64, 0]);
      arm.add(cyl(.028, .032, .06, 16), m.graphite, [.57, .66, 0]);
      arm.add(torus(.17, .012, 8, 48), m.aluminium, [.57, .69, 0], [HALF_PI, 0, 0]);
      const rotor = arm.child([.57, .7, 0]);
      [0, Math.PI * 2 / 3, Math.PI * 4 / 3].forEach((r) => rotor.add(box(.15, .006, .03), m.graphite, [.075, 0, 0], [.15, r, 0]));
      spin(k, rotor.group, i % 2 ? 3 : -3);
    }
    k.add(sph(.012, 8, 6), m.glow("#ff4a4a", 3), [-.02, .48, -.18]);
    k.add(sph(.012, 8, 6), m.glow("#4aff7a", 3), [-.02, .48, .18]);
  },
  // 2034 — vertical farm shelf under grow lights
  "exhibit-019": (k) => {
    const { m } = k;
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([x, z]) => k.add(box(.03, 1.36, .03), m.aluminium, [x * .45, .68, z * .24]));
    const random = seeded(19);
    const growLight = m.glow("#f3a4ff", 2.2);
    for (let level = 0; level < 4; level++) {
      const y = .1 + level * .34;
      k.add(rbox(.9, .05, .48, .01), m.white, [0, y, 0]);
      k.add(box(.84, .01, .42), m.std("#2b3a35", .9), [0, y + .03, 0]);
      k.add(box(.8, .012, .04), growLight, [0, y + .3, 0]);
      [-.3, -.1, .1, .3].forEach((x) => {
        const head = k.child([x, y + .05, (random() - .5) * .1]);
        for (let leaf = 0; leaf < 6; leaf++) {
          const a = leaf / 6 * TAU + random();
          head.add(sph(.05, 12, 8), m.leaf, [Math.cos(a) * .035, .04 + random() * .03, Math.sin(a) * .035], [random() - .5, a, .6], [1, .5, 1.5]);
        }
        head.add(sph(.03, 12, 8), m.std("#a6d585", .6), [0, .06, 0]);
      });
    }
    k.add(tube([[-.42, .05, -.22], [-.42, 1.3, -.22], [.42, 1.3, -.22]], .012, 48), m.std("#7fb9d8", .3, .2));
    k.add(rbox(.14, .1, .02, .01), m.gloss, [.36, 1.36, .2]);
    k.add(new THREE.PlaneGeometry(.11, .07), m.glowMint, [.36, 1.36, .2101]);
  },
  // 2036 — direct-air-capture panel drawing in a stream of air
  "exhibit-020": (k) => {
    const { m } = k;
    k.add(rbox(1.04, .06, .3, .01), m.graphite, [0, .03, 0]);
    k.add(rbox(1.06, 1.12, .1, .02), m.graphite, [0, .66, 0]);
    const sorbent = m.textured(T.terrazzo("#4d9a82", ["#7ed0b2", "#2f6e5c", "#c5efe0"], "sorbent"), "#ffffff", .7, 0, 1.5);
    for (let row = 0; row < 6; row++) for (let col = 0; col < 6; col++) {
      const x = -.39 + col * .156 + (row % 2) * .078, y = .28 + row * .15;
      if (x > .45) continue;
      const saturated = (row * 7 + col * 3) % 5 === 0;
      k.add(cyl(.074, .074, .035, 6), saturated ? m.glowMint : sorbent, [x, y, .06], [HALF_PI, 0, 0]);
      k.add(torus(.074, .006, 4, 6), m.aluminium, [x, y, .078], [0, 0, HALF_PI / 3]);
    }
    [-.3, .3].forEach((x) => {
      k.add(torus(.1, .01, 8, 40), m.aluminium, [x, 1.26, 0]);
      const fan = k.child([x, 1.26, .06], [HALF_PI, 0, 0]);
      for (let b = 0; b < 5; b++) fan.child([0, 0, 0], [0, b / 5 * TAU, 0]).add(box(.09, .006, .03), m.aluminium, [.05, 0, 0], [.35, 0, 0]);
      k.dynamic(fan.group);
      k.animate((time) => { fan.group.rotation.y = time * 4; });
    });
    k.add(rbox(.82, .26, .08, .02), m.graphite, [0, 1.26, -.02]);
    const count = 160, positions = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const random = seeded(20);
    const seeds = Array.from({ length: count }, () => [(random() - .5) * .9, .2 + random() * .95, random()]);
    const air = new THREE.Points(geometry, new THREE.PointsMaterial({ color: "#d8fff0", size: .018, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false }));
    k.group.add(air);
    k.animate((time) => {
      seeds.forEach(([x, y, phase], i) => positions.set([x, y, .95 - ((time * .25 + phase) % 1) * .85], i * 3));
      geometry.attributes.position.needsUpdate = true;
    });
  },
  // 2038 — compact fusion pilot plant (cutaway tokamak)
  "exhibit-021": (k) => {
    const { m } = k;
    plinthDisc(k, .55);
    const centre = .6, arc = Math.PI * 1.5;
    const shell = new THREE.MeshStandardMaterial({ color: "#c8ccc8", map: T.brushedMetal().map, metalness: .85, roughness: .35, side: THREE.DoubleSide });
    k.add(new THREE.CylinderGeometry(.56, .56, .9, 64, 1, true, 0, arc), shell, [0, centre - .05, 0], [0, HALF_PI, 0]);
    k.add(new THREE.RingGeometry(.1, .56, 64, 1, 0, arc), m.aluminium, [0, centre - .5, 0], [-HALF_PI, 0, HALF_PI]);
    k.add(cyl(.09, .09, .86, 32), m.copper, [0, centre - .05, 0]);
    for (let i = 0; i < 10; i++) k.add(torus(.095, .006, 6, 24), m.brass, [0, centre - .45 + i * .09, 0], [HALF_PI, 0, 0]);
    const plasma = k.add(torus(.3, .07, 24, 96, arc), m.plasma.clone(), [0, centre, 0], [HALF_PI, 0, -HALF_PI]);
    k.add(torus(.3, .085, 24, 96, arc), m.holo("#ff8ad8", .25), [0, centre, 0], [HALF_PI, 0, -HALF_PI]);
    k.add(torus(.3, .13, 24, 96, arc), m.glass, [0, centre, 0], [HALF_PI, 0, -HALF_PI]);
    for (let i = 0; i < 14; i++) {
      const angle = i / 14 * TAU;
      if (angle > arc - .15) continue;
      const a = angle + HALF_PI;
      k.add(torus(.2, .028, 10, 40), m.copper, [Math.cos(a) * .3, centre, -Math.sin(a) * .3], [0, a, 0], [1, 1.35, 1]);
    }
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * arc + HALF_PI;
      k.add(cyl(.03, .03, .16, 16), m.aluminium, [Math.cos(a) * .48, centre, -Math.sin(a) * .48], [0, 0, 0]).rotation.set(0, a, HALF_PI);
    }
    k.animate((time) => { (plasma.material as THREE.MeshStandardMaterial).emissiveIntensity = 2.6 + Math.sin(time * 4) * .8; });
  },
  // 2040 — Europa cryobot melting down through a block of ice, Jupiter overhead
  "exhibit-022": (k) => {
    const { m } = k;
    k.add(rbox(1, .72, .72, .03), m.ice, [0, .36, 0]);
    k.add(cyl(.085, .085, .36, 24), new THREE.MeshStandardMaterial({ color: "#1d3a48", transparent: true, opacity: .5, depthWrite: false }), [0, .54, 0]);
    k.add(cyl(.06, .06, .36, 32), m.aluminium, [0, .3, 0]);
    [.18, .3, .42].forEach((y) => k.add(torus(.061, .006, 6, 32), m.graphite, [0, y, 0], [HALF_PI, 0, 0]));
    k.add(cone(.06, .12, 32), m.copper, [0, .06, 0], [Math.PI, 0, 0]);
    const heat = k.add(sph(.1, 20, 12), m.plasma, [0, .05, 0], [0, 0, 0], [1, .5, 1]);
    k.add(tube([[0, .48, 0], [.02, .62, .01], [-.01, .74, 0]], .004, 24), m.brass);
    const lander = k.child([.26, .72, -.12]);
    lander.add(rbox(.26, .1, .22, .015), m.white, [0, .07, 0]);
    lander.add(box(.27, .03, .23), m.gold, [0, .025, 0]);
    lander.add(new THREE.SphereGeometry(.12, 24, 10, 0, TAU, 0, .9), m.aluminium, [0, .24, 0], [-.6, 0, 0]);
    lander.add(cyl(.008, .008, .12, 8), m.aluminium, [0, .16, 0]);
    k.add(cyl(.006, .006, .5, 8), m.aluminium, [-.35, 1.0, -.2]);
    const jupiterBall = k.add(sph(.13, 48, 32), m.std("#ffffff", .85, 0, { map: T.jupiter().map }), [-.35, 1.3, -.2], [.05, 0, .05]);
    k.dynamic(heat); k.dynamic(jupiterBall);
    k.animate((time) => {
      heat.scale.set(.9 + Math.sin(time * 2.5) * .15, .45 + Math.sin(time * 2.5) * .07, .9 + Math.sin(time * 2.5) * .15);
      jupiterBall.rotation.y = time * .3;
    });
  },
  // 2042 — smart contact lens worn on a model eye, projecting a caption
  "exhibit-023": (k) => {
    const { m } = k;
    plinthDisc(k, .3);
    k.add(cyl(.015, .02, .55, 12), m.aluminium, [0, .3, 0]);
    const eye = k.child([0, .82, 0]);
    eye.add(sph(.26, 48, 32), m.std("#f2eee6", .35, 0, { envMapIntensity: 1.2 }));
    eye.add(capWithPlanarUV(.2605, .62), m.std("#ffffff", .25, 0, { map: T.iris().map }), [0, 0, 0], [HALF_PI, 0, 0]);
    eye.add(capWithPlanarUV(.275, .5), m.glass, [0, 0, 0], [HALF_PI, 0, 0]);
    eye.add(torus(.105, .003, 6, 64), m.mirrorGold, [0, 0, .244]);
    eye.add(torus(.08, .004, 6, 64), m.glowMint, [0, 0, .255]);
    eye.add(box(.025, .025, .003), m.glowCyan, [.05, .05, .262]);
    const caption = k.add(new THREE.PlaneGeometry(.6, .6), new THREE.MeshBasicMaterial({ map: T.hologramPanel(["GATE 14 →", "120 m · boarding 09:40", "Live caption: \"Bonjour !\"", "→ \"Hello!\""], "lens", "#9ff0c8").map, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), [0, 1.32, .1]);
    k.add(cone(.18, .4, 32, ), m.holo("#9ff0c8", .07), [0, 1.04, .14], [-.35, 0, 0]);
    k.dynamic(eye.group); k.dynamic(caption);
    k.animate((time) => { eye.group.rotation.y = Math.sin(time * .6) * .35; eye.group.rotation.x = Math.sin(time * .4) * .12; caption.position.y = 1.32 + Math.sin(time * 1.2) * .025; });
  },
  // 2046 — living memory garden: grasses, flowers, sensors and glowing story seeds
  "exhibit-024": (k) => {
    const { m } = k;
    k.add(lathe([[0, 0], [.52, 0], [.58, .04], [.6, .2], [.55, .22], [0, .22]], 64), m.textured(T.travertine(), "#c8c2b2", .8, 0, 1), [0, 0, 0]);
    k.add(cyl(.55, .55, .02, 64), m.soil, [0, .22, 0]);
    const random = seeded(24);
    const greens = [m.leaf, m.std("#7fb06a", .7), m.std("#4f7f4a", .7), m.std("#a6c77a", .7)];
    for (let i = 0; i < 70; i++) {
      const a = random() * TAU, r = Math.sqrt(random()) * .48, h = .18 + random() * .4;
      k.add(cone(.012, h, 5), greens[i % greens.length], [Math.cos(a) * r, .23 + h / 2, Math.sin(a) * r], [(random() - .5) * .5, 0, (random() - .5) * .5]);
    }
    const petals = [m.std("#f1e7a0", .5), m.std("#f4f1ea", .5), m.std("#c9a0e8", .5)];
    for (let i = 0; i < 9; i++) {
      const a = random() * TAU, r = .1 + random() * .38, h = .35 + random() * .25;
      k.add(cyl(.004, .004, h, 5), m.leaf, [Math.cos(a) * r, .23 + h / 2, Math.sin(a) * r]);
      k.add(sph(.025, 10, 8), petals[i % 3], [Math.cos(a) * r, .23 + h, Math.sin(a) * r], [0, 0, 0], [1, .5, 1]);
    }
    [[.32, .2], [-.28, -.3], [.05, .4]].forEach(([x, z]) => k.add(new THREE.DodecahedronGeometry(.06, 1), m.std("#8b8576", .9), [x, .25, z], [1, 2, 0], [1.3, .6, 1]));
    [[-.35, .1], [.25, -.3]].forEach(([x, z]) => {
      k.add(cyl(.008, .008, .5, 8), m.aluminium, [x, .47, z]);
      k.add(sph(.018, 12, 8), m.glowMint, [x, .73, z]);
    });
    const seeds = [0, 1, 2, 3].map((i) => k.add(sph(.03, 16, 10), m.glowWarm, [Math.cos(i * 1.6) * .3, 1.05, Math.sin(i * 1.6) * .3]));
    seeds.forEach((seed) => k.dynamic(seed));
    k.animate((time) => seeds.forEach((seed, i) => { seed.position.y = 1.0 + Math.sin(time + i * 2) * .1; }));
  },
};

/** Used for any exhibit without a dedicated builder, e.g. new entries from a future data source. */
function fallback(k: ModelKit, exhibit: Exhibit) {
  const { m } = k;
  plinthDisc(k);
  const shapes: Record<string, THREE.BufferGeometry> = {
    Space: new THREE.OctahedronGeometry(.35, 0),
    Energy: new THREE.TorusKnotGeometry(.24, .07, 120, 16),
    Medicine: capsule(.16, .4),
    Climate: new THREE.DodecahedronGeometry(.32, 0),
  };
  const mesh = k.add(shapes[exhibit.category] ?? new THREE.IcosahedronGeometry(.34, 0), k.accent, [0, .7, 0]);
  k.add(torus(.45, .012, 6, 64), m.brass, [0, .7, 0], [HALF_PI, 0, 0]);
  spin(k, mesh, .5);
}

export function buildExhibitModel(exhibit: Exhibit, kit: ModelKit) {
  const builder = BUILDERS[exhibit.id];
  if (builder) builder(kit); else fallback(kit, exhibit);
}
