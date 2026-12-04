// Chachou's wardrobe: skins bought with slot-machine coins. Each skin is an accessory group on
// the mascot (hidden until worn) and/or a material swap; `SKINS` is the catalogue the HUD shop
// shows, in order of price.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type SkinId = "classic" | "shades" | "banana" | "hardhat" | "wizard" | "tuxedo" | "gold";

export type Skin = { id: SkinId; name: string; price: number; icon: string; blurb: string; line: string };

export const SKINS: Skin[] = [
  { id: "classic", name: "Classic Chachou", price: 0, icon: "🧱", blurb: "Terracotta and a red chachia. The original.", line: "Back to my roots. Literally clay." },
  { id: "shades", name: "Deal With It", price: 50, icon: "😎", blurb: "Pixel sunglasses that drop in from the sky.", line: "Deal with it." },
  { id: "banana", name: "Top Banana", price: 120, icon: "🍌", blurb: "A ripe banana balanced on the head. Don't ask.", line: "I'm the top banana now!" },
  { id: "hardhat", name: "Site Foreman", price: 250, icon: "👷", blurb: "A yellow hard hat for building the future.", line: "Safety first! The future is under construction." },
  { id: "wizard", name: "Grand Wizard", price: 450, icon: "🧙", blurb: "A starry hat and a wand with a star on top.", line: "Abracadabra! Sufficiently advanced technology, at your service." },
  { id: "tuxedo", name: "Black Tie", price: 700, icon: "🤵", blurb: "A tuxedo with a bow tie, for the casino crowd.", line: "Shaken, not stirred. Like a good coffee." },
  { id: "gold", name: "Solid Gold", price: 1200, icon: "✨", blurb: "Chachou cast in polished gold. Pure flex.", line: "Twenty-four carats of guide. Follow the shine!" },
];

export const skinById = (id: SkinId) => SKINS.find((skin) => skin.id === id) ?? SKINS[0];

/** What the skins need from the mascot's build. */
export type SkinParts = {
  body: THREE.Group;
  /** The chachia; hidden under other headwear. */
  hat: THREE.Object3D;
  /** Arm meshes [left, right]; the wand goes in the right hand. */
  arms: THREE.Mesh[];
  /** Every mesh made of the terracotta clay (body, arms, legs). */
  clayMeshes: THREE.Mesh[];
  clay: THREE.Material;
  /** Body box size and leg height, to fit the accessories. */
  size: { W: number; H: number; D: number; LEG: number };
};

const std = (color: string, roughness = .5, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export function createSkins(parts: SkinParts) {
  const { body, size: { W, H, D, LEG } } = parts;
  const top = LEG + H; // top of the head
  const textures: THREE.Texture[] = [];
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  const accessory = () => { const g = new THREE.Group(); g.visible = false; body.add(g); return g; };

  /* "Deal with it" pixel sunglasses ---------------------------------------- */
  const shades = accessory();
  const glassesDrop = new THREE.Group(); shades.add(glassesDrop);
  const PIXELS = [
    "XXXXXXXXXXXXXXXX",
    ".XXWWXXX.XXWWXX.",
    ".XWWXXXX.XWWXXX.",
    "..XXXX.....XXXX.",
  ];
  const pixel = .019, black = std("#050505", .35), white = std("#ffffff", .3, 0, { emissive: "#ffffff", emissiveIntensity: .3 });
  const cube = new THREE.BoxGeometry(pixel, pixel, .012);
  PIXELS.forEach((row, r) => [...row].forEach((c, col) => {
    if (c === ".") return;
    add(cube, c === "W" ? white : black, (col - (row.length - 1) / 2) * pixel, LEG + H * .62 - r * pixel, D / 2 + .016, glassesDrop);
  }));

  /* Banana on the head ----------------------------------------------------- */
  const banana = accessory();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.16, .07, 0), new THREE.Vector3(-.08, .02, 0), new THREE.Vector3(0, .005, 0), new THREE.Vector3(.08, .02, 0), new THREE.Vector3(.16, .075, 0),
  ]);
  const tube = new THREE.TubeGeometry(curve, 48, .036, 12, false);
  {
    // Taper the tube towards both ends, like a real banana.
    const position = tube.attributes.position, point = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= 48; i++) {
      const t = i / 48, taper = Math.max(.22, Math.pow(Math.sin(Math.PI * t), .55));
      curve.getPointAt(t, point);
      for (let j = 0; j <= 12; j++) {
        const index = i * 13 + j;
        v.fromBufferAttribute(position, index).sub(point).multiplyScalar(taper).add(point);
        position.setXYZ(index, v.x, v.y, v.z);
      }
    }
    tube.computeVertexNormals();
  }
  const peel = std("#f5d02e", .55, 0, { emissive: "#5a4500", emissiveIntensity: .15 }), brown = std("#4a3218", .7);
  const fruit = new THREE.Group(); fruit.position.set(0, top + .03, .01); fruit.rotation.set(-.12, .5, .08); banana.add(fruit);
  add(tube, peel, 0, 0, 0, fruit);
  const stem = add(new THREE.CylinderGeometry(.008, .012, .045, 8), std("#7a8a2a", .7), .175, .1, 0, fruit); stem.rotation.z = -.7;
  add(new THREE.SphereGeometry(.009, 8, 6), brown, -.165, .074, 0, fruit);

  /* Construction hard hat ---------------------------------------------------- */
  const hardhat = accessory();
  const yellow = std("#f6b40e", .35, .05, { emissive: "#3a2600", emissiveIntensity: .2 });
  const shell = add(new THREE.SphereGeometry(.16, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), yellow, 0, top - .004, 0, hardhat);
  shell.scale.set(1.05, .82, 1);
  const brim = add(new THREE.CylinderGeometry(.19, .19, .014, 40), yellow, 0, top + .002, .03, hardhat);
  brim.scale.set(1, 1, 1.12);
  add(new RoundedBoxGeometry(.035, .03, .3, 2, .01), yellow, 0, top + .125, 0, hardhat); // the ridge
  add(new THREE.BoxGeometry(.07, .03, .004), std("#ffffff", .5), 0, top + .06, .155, hardhat); // a little white badge
  add(new THREE.BoxGeometry(.045, .006, .005), std("#f6b40e", .5), 0, top + .06, .158, hardhat);

  /* Wizard: starry hat and a wand with a star ------------------------------ */
  const wizard = accessory();
  const starry = (() => {
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#26215f"; ctx.fillRect(0, 0, 256, 256);
    const star = (x: number, y: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    };
    ctx.fillStyle = "#f5d65a";
    for (let i = 0; i < 16; i++) star((i * 71) % 256, (i * 113 + 30) % 256, 7 + (i % 3) * 4);
    ctx.fillStyle = "#d8d2ff"; for (let i = 0; i < 40; i++) ctx.fillRect((i * 53) % 256, (i * 97) % 256, 2, 2);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    textures.push(texture); return texture;
  })();
  const robe = std("#ffffff", .7, 0, { map: starry });
  add(new THREE.CylinderGeometry(.2, .2, .012, 40), robe, 0, top + .004, 0, wizard);
  const cone = new THREE.Group(); cone.position.set(0, top + .01, 0); wizard.add(cone);
  add(new THREE.ConeGeometry(.13, .2, 36, 1, true), robe, 0, .1, 0, cone);
  const tip = new THREE.Group(); tip.position.set(0, .2, 0); tip.rotation.z = -.55; cone.add(tip);
  add(new THREE.ConeGeometry(.045, .11, 24), robe, 0, .045, 0, tip);
  add(new THREE.TorusGeometry(.128, .012, 8, 40).rotateX(Math.PI / 2), std("#f5d65a", .3, .8), 0, .02, 0, cone);
  // The wand, held in the right hand.
  const wand = new THREE.Group(); wand.visible = false; parts.arms[1].add(wand);
  wand.position.set(.03, .02, .06); wand.rotation.set(-.5, 0, -.35);
  add(new THREE.CylinderGeometry(.008, .01, .28, 10), std("#3a2414", .5), 0, .13, 0, wand);
  add(new THREE.CylinderGeometry(.011, .011, .03, 10), std("#f5d65a", .3, .9), 0, .02, 0, wand);
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .022 : .05; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) starShape.lineTo(x, y); else starShape.moveTo(x, y); }
  const wandStar = add(new THREE.ExtrudeGeometry(starShape, { depth: .012, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 }).center(),
    std("#ffd84a", .25, .6, { emissive: "#ffc21a", emissiveIntensity: 1.4 }), 0, .3, 0, wand);

  /* Tuxedo ----------------------------------------------------------------- */
  const tuxedo = accessory();
  const jacketMat = std("#121216", .55), shirt = std("#f7f5ef", .6), satin = std("#050507", .25, .2);
  const jacketH = H * .42;
  add(new RoundedBoxGeometry(W + .014, jacketH, D + .014, 2, .02), jacketMat, 0, LEG + jacketH / 2 - .002, 0, tuxedo);
  // White shirt front in a V between the lapels, with satin lapel edges.
  const shirtShape = new THREE.Shape([new THREE.Vector2(-.06, jacketH), new THREE.Vector2(.06, jacketH), new THREE.Vector2(0, .015)]);
  add(new THREE.ShapeGeometry(shirtShape), shirt, 0, LEG - .002, D / 2 + .009, tuxedo);
  [-1, 1].forEach((side) => {
    const lapel = add(new THREE.BoxGeometry(.012, jacketH * 1.02, .004), satin, side * .032, LEG + jacketH / 2 + .006, D / 2 + .011, tuxedo);
    lapel.rotation.z = side * .27;
  });
  [.035, .065].forEach((y) => add(new THREE.SphereGeometry(.006, 8, 6), satin, 0, LEG + y, D / 2 + .012, tuxedo)); // shirt studs
  // Bow tie at the collar.
  const bow = new THREE.Group(); bow.position.set(0, LEG + jacketH + .008, D / 2 + .016); tuxedo.add(bow);
  [-1, 1].forEach((side) => { const wing = add(new THREE.ConeGeometry(.022, .04, 4), satin, side * .02, 0, 0, bow); wing.rotation.z = side * Math.PI / 2; });
  add(new THREE.BoxGeometry(.014, .016, .014), satin, 0, 0, .002, bow);
  // Sleeves: the arms turn black while the tuxedo is on (see apply).
  // A red rose on the lapel, for style.
  add(new THREE.SphereGeometry(.014, 10, 8), std("#c8102e", .5), -.11, LEG + jacketH - .02, D / 2 + .012, tuxedo);

  /* Gold ------------------------------------------------------------------- */
  const gold = std("#f2c14a", .22, 1, { emissive: "#3a2400", emissiveIntensity: .35 });

  const accessories: Record<SkinId, THREE.Object3D[]> = {
    classic: [], shades: [shades], banana: [banana], hardhat: [hardhat], wizard: [wizard, wand], tuxedo: [tuxedo], gold: [],
  };
  const hidesChachia: SkinId[] = ["banana", "hardhat", "wizard"];

  let current: SkinId = "classic", equippedAt = -1;
  const apply = (id: SkinId, time: number) => {
    current = id; equippedAt = time;
    Object.entries(accessories).forEach(([skin, objects]) => objects.forEach((object) => { object.visible = skin === id; }));
    parts.hat.visible = !hidesChachia.includes(id);
    parts.clayMeshes.forEach((mesh) => { mesh.material = id === "gold" ? gold : parts.clay; });
    if (id === "tuxedo") parts.arms.forEach((arm) => { arm.material = jacketMat; });
  };

  /** Equip animations: the shades drop down, everything else pops in; the wand star twinkles. */
  const update = (time: number) => {
    const t = equippedAt < 0 ? 1 : Math.min(1, (time - equippedAt) / .7);
    if (current === "shades") {
      // From above the head, with a little bounce at the end.
      const fall = 1 - t, bounce = t > .8 ? Math.sin((t - .8) / .2 * Math.PI) * .012 : 0;
      glassesDrop.position.y = fall * fall * .45 + bounce;
    } else {
      const back = 1.7, k = t - 1; // easeOutBack
      const s = Math.max(.001, 1 + (back + 1) * k * k * k + back * k * k);
      accessories[current].forEach((object) => object.scale.setScalar(s));
    }
    if (current === "wizard") { wandStar.rotation.y = time * 2.2; (wandStar.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(time * 6) * .5; }
  };

  const dispose = () => {
    textures.forEach((texture) => texture.dispose());
    gold.dispose(); jacketMat.dispose();
  };

  return { apply, update, dispose, current: () => current };
}
