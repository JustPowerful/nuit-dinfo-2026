// The Avengers lounge's casino tables: an American roulette table (0 and 00) whose wheel and ball
// land on the pocket the game picked, and a half-round blackjack table. The games themselves are
// played in HTML panels (app/casino-games.tsx); these are the 3D props they bring to life.
import * as THREE from "three";

export type CasinoGame = "roulette" | "blackjack";

/** American wheel order, clockwise. */
export const WHEEL = ["0", "28", "9", "26", "30", "11", "7", "20", "32", "17", "5", "22", "34", "15", "3", "24", "36", "13", "1", "00", "27", "10", "25", "29", "12", "8", "19", "31", "18", "6", "21", "33", "16", "4", "23", "35", "14", "2"];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].map(String));
export const pocketColour = (pocket: string) => (pocket === "0" || pocket === "00" ? "green" : RED.has(pocket) ? "red" : "black");
/** How long the wheel takes to come to rest; the roulette panel reveals the result after it. */
export const ROULETTE_SPIN_SECONDS = 4.4;

const POCKET = (Math.PI * 2) / WHEEL.length;
const TOP = .82; // table height

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

const COLOURS = { red: "#b3121d", black: "#141414", green: "#0f7a3b" };

/** The wheel's face. Canvas x maps to world x and canvas y (down) to world +z once laid flat. */
function wheelTexture() {
  return canvasTexture(1024, 1024, (ctx) => {
    const c = 512;
    ctx.fillStyle = "#3a2010"; ctx.fillRect(0, 0, 1024, 1024);
    WHEEL.forEach((pocket, i) => {
      const a0 = (i - .5) * POCKET, a1 = (i + .5) * POCKET;
      ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, 500, a0, a1); ctx.closePath();
      ctx.fillStyle = COLOURS[pocketColour(pocket)]; ctx.fill();
      ctx.strokeStyle = "#d9b45a"; ctx.lineWidth = 4; ctx.stroke();
      ctx.save(); ctx.translate(c, c); ctx.rotate(i * POCKET + Math.PI / 2);
      ctx.fillStyle = "#f6efe0"; ctx.font = "bold 40px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(pocket, 0, -440);
      ctx.restore();
    });
    // Inner cone: polished wood with brass spokes.
    const g = ctx.createRadialGradient(c, c, 20, c, c, 360);
    g.addColorStop(0, "#8a5a2b"); g.addColorStop(1, "#4a2a12");
    ctx.beginPath(); ctx.arc(c, c, 360, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "#d9b45a"; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(c, c, 360, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) { ctx.save(); ctx.translate(c, c); ctx.rotate(i * Math.PI / 4); ctx.fillStyle = "#c9a04a"; ctx.fillRect(-6, 60, 12, 290); ctx.restore(); }
  });
}

/** The betting layout printed on the felt. */
function layoutTexture() {
  return canvasTexture(1024, 512, (ctx) => {
    ctx.fillStyle = "#0d5a2e"; ctx.fillRect(0, 0, 1024, 512);
    ctx.strokeStyle = "#f2e6c8"; ctx.lineWidth = 3; ctx.font = "bold 30px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const x0 = 120, y0 = 60, w = 66, h = 100;
    [["0", 0], ["00", 1]].forEach(([label, row]) => {
      ctx.fillStyle = COLOURS.green; ctx.fillRect(40, y0 + Number(row) * 150, 80, 150); ctx.strokeRect(40, y0 + Number(row) * 150, 80, 150);
      ctx.fillStyle = "#f6efe0"; ctx.fillText(String(label), 80, y0 + Number(row) * 150 + 75);
    });
    for (let n = 1; n <= 36; n++) {
      const col = Math.floor((n - 1) / 3), row = 2 - ((n - 1) % 3);
      const x = x0 + col * w, y = y0 + row * h;
      ctx.fillStyle = COLOURS[pocketColour(String(n))]; ctx.fillRect(x + 6, y + 18, w - 12, h - 36);
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = "#f6efe0"; ctx.fillText(String(n), x + w / 2, y + h / 2);
    }
    const labels = ["1–18", "EVEN", "RED", "BLACK", "ODD", "19–36"];
    labels.forEach((label, i) => {
      const x = x0 + i * w * 2, y = y0 + 3 * h;
      ctx.strokeRect(x, y, w * 2, 80);
      if (label === "RED" || label === "BLACK") { ctx.fillStyle = label === "RED" ? COLOURS.red : COLOURS.black; ctx.beginPath(); ctx.moveTo(x + w, y + 14); ctx.lineTo(x + w * 1.6, y + 40); ctx.lineTo(x + w, y + 66); ctx.lineTo(x + w * .4, y + 40); ctx.closePath(); ctx.fill(); }
      else { ctx.fillStyle = "#f6efe0"; ctx.font = "bold 24px Georgia, serif"; ctx.fillText(label, x + w, y + 40); ctx.font = "bold 30px Georgia, serif"; }
    });
  });
}

/** Blackjack felt (a half disc, round side towards the players at +z). */
function blackjackTexture() {
  return canvasTexture(1024, 1024, (ctx) => {
    ctx.fillStyle = "#0e5c35"; ctx.fillRect(0, 0, 1024, 1024);
    const c = 512;
    ctx.strokeStyle = "#f2e6c8"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(c, c, 330, 0, Math.PI); ctx.stroke();
    ctx.fillStyle = "#f2d78a"; ctx.font = "bold 46px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // Curved title along the arc.
    const title = "BLACKJACK PAYS 3 TO 2";
    [...title].forEach((ch, i) => {
      const a = Math.PI * (.78 - i * (.56 / (title.length - 1)));
      ctx.save(); ctx.translate(c + Math.cos(a) * 270, c + Math.sin(a) * 270); ctx.rotate(a - Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore();
    });
    ctx.font = "26px Georgia, serif"; ctx.fillStyle = "#e8dcc0";
    ctx.fillText("Dealer must stand on 17 and draw to 16", c, c + 150);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (.85 - i * .175);
      ctx.strokeStyle = "#f2e6c8"; ctx.strokeRect(c + Math.cos(a) * 420 - 34, c + Math.sin(a) * 420 - 46, 68, 92);
    }
  });
}

export function createCasinoTables() {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture>(t: T) => (textures.push(t), t);
  const std = (color: string, roughness = .6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const wood = std("#4a2614", .45, 0), darkWood = std("#2a140a", .5), brass = std("#d9b45a", .25, 1), chrome = std("#e6ecef", .15, 1);
  const leather = std("#3a1a10", .55);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  };

  /* Roulette ---------------------------------------------------------- */
  const roulette = new THREE.Group(); group.add(roulette);
  add(new THREE.BoxGeometry(2.1, .08, 1.0), wood, 0, TOP - .04, 0, roulette);
  add(new THREE.BoxGeometry(2.14, .05, 1.04), leather, 0, TOP + .015, 0, roulette);
  add(new THREE.PlaneGeometry(1.2, .6).rotateX(-Math.PI / 2), std("#ffffff", .9, 0, { map: keep(layoutTexture()) }), .38, TOP + .045, 0, roulette);
  add(new THREE.BoxGeometry(1.9, TOP - .1, .8), darkWood, 0, (TOP - .1) / 2, 0, roulette);
  // The wheel: a wooden bowl, a spinning wheel head and the ball.
  const bowlX = -.6;
  add(new THREE.LatheGeometry([new THREE.Vector2(.0, 0), new THREE.Vector2(.42, 0), new THREE.Vector2(.45, .08), new THREE.Vector2(.43, .12), new THREE.Vector2(.36, .07)], 64), darkWood, bowlX, TOP + .04, 0, roulette);
  add(new THREE.TorusGeometry(.44, .012, 8, 64).rotateX(Math.PI / 2), brass, bowlX, TOP + .155, 0, roulette);
  const wheel = new THREE.Group(); wheel.position.set(bowlX, TOP + .11, 0); roulette.add(wheel);
  add(new THREE.CircleGeometry(.34, 96).rotateX(-Math.PI / 2), std("#ffffff", .35, .1, { map: keep(wheelTexture()) }), 0, 0, 0, wheel);
  add(new THREE.ConeGeometry(.08, .1, 32), chrome, 0, .05, 0, wheel);
  [0, 1].forEach((i) => { const bar = add(new THREE.CylinderGeometry(.008, .008, .2, 8).rotateZ(Math.PI / 2), chrome, 0, .09, 0, wheel); bar.rotation.y = i * Math.PI / 2; });
  const ball = add(new THREE.SphereGeometry(.014, 16, 12), std("#fbfbf6", .15), 0, 0, 0, roulette);
  // A few chip stacks on the layout.
  const chipColours = ["#d4202a", "#1d4fb8", "#1a1a1a", "#e8e2d0"];
  chipColours.forEach((colour, i) => {
    for (let k = 0; k < 3 + i; k++) add(new THREE.CylinderGeometry(.03, .03, .008, 20), std(colour, .4), .1 + i * .17, TOP + .05 + k * .009, .22, roulette);
  });

  let spin: { start: number; from: number; to: number; ballFrom: number } | null = null;
  let wheelAngle = 0, ballAngle = Math.PI / 2, ballRadius = .3;
  /** Spins the wheel so the ball comes to rest in `pocket`, at the front of the wheel (+z). */
  const spinRoulette = (pocket: string, time: number) => {
    const index = Math.max(0, WHEEL.indexOf(pocket));
    // Pocket i sits at angle i·POCKET on the face; the wheel's rotation r moves it to i·POCKET − r.
    const target = index * POCKET - Math.PI / 2;
    const base = wheelAngle + Math.PI * 2 * 4;
    const to = base + ((target - base) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    spin = { start: time, from: wheelAngle, to, ballFrom: ballAngle };
  };

  /* Blackjack ----------------------------------------------------------- */
  const blackjack = new THREE.Group(); group.add(blackjack);
  const R = .95;
  add(new THREE.CylinderGeometry(R, R, .07, 64, 1, false, -Math.PI / 2, Math.PI), wood, 0, TOP - .035, 0, blackjack);
  add(new THREE.CircleGeometry(R - .06, 64, Math.PI, Math.PI).rotateX(-Math.PI / 2), std("#ffffff", .9, 0, { map: keep(blackjackTexture()) }), 0, TOP + .002, 0, blackjack);
  add(new THREE.TorusGeometry(R - .02, .045, 12, 64, Math.PI).rotateX(Math.PI / 2), leather, 0, TOP + .02, 0, blackjack);
  add(new THREE.BoxGeometry(1.0, TOP - .1, .5), darkWood, 0, (TOP - .1) / 2, .2, blackjack);
  add(new THREE.BoxGeometry(2 * R, .1, .06), darkWood, 0, TOP - .02, -.03, blackjack);
  // Card shoe and the dealer's chip rack.
  const shoe = add(new THREE.BoxGeometry(.16, .1, .26), std("#1c1c1c", .4), .6, TOP + .05, .1, blackjack); shoe.rotation.y = -.4;
  add(new THREE.BoxGeometry(.5, .04, .14), darkWood, 0, TOP + .02, .1, blackjack);
  chipColours.forEach((colour, i) => { for (let k = 0; k < 6; k++) add(new THREE.CylinderGeometry(.028, .028, .008, 20).rotateX(Math.PI / 2), std(colour, .4), -.18 + i * .12, TOP + .065, .07 + k * .009, blackjack); });
  // Two dealt cards, one face down.
  const cardBack = std("#7a1420", .5), cardFace = std("#fbf8f0", .5);
  [[-.08, cardFace], [.08, cardBack]].forEach(([dx, mat]) => { const card = add(new THREE.BoxGeometry(.09, .002, .13), mat as THREE.Material, dx as number, TOP + .006, .34, blackjack); card.rotation.y = (dx as number) * 1.5; });

  // Low stools for the players.
  const stool = (parent: THREE.Object3D, x: number, z: number) => {
    add(new THREE.CylinderGeometry(.2, .2, .07, 32), std("#7a1420", .6), x, .68, z, parent);
    add(new THREE.CylinderGeometry(.03, .03, .64, 12), chrome, x, .34, z, parent);
    add(new THREE.CylinderGeometry(.18, .2, .03, 32), chrome, x, .02, z, parent);
  };

  const update = (time: number) => {
    if (spin) {
      const t = THREE.MathUtils.clamp((time - spin.start) / ROULETTE_SPIN_SECONDS, 0, 1);
      const e = 1 - Math.pow(1 - t, 3);
      wheelAngle = spin.from + (spin.to - spin.from) * e;
      // The ball races the other way around the rim, then drops into the pocket at the front.
      ballAngle = Math.PI / 2 + (1 - e) * Math.PI * 2 * 7;
      ballRadius = THREE.MathUtils.lerp(.4, .3, THREE.MathUtils.smoothstep(t, .55, .9));
      if (t >= 1) spin = null;
    }
    wheel.rotation.y = wheelAngle;
    ball.position.set(bowlX + Math.cos(ballAngle) * ballRadius, TOP + .125 + (ballRadius > .32 ? .015 : 0), Math.sin(ballAngle) * ballRadius);
  };

  const raycaster = new THREE.Raycaster();
  const hit = (ray: THREE.Raycaster): CasinoGame | null => {
    raycaster.ray.copy(ray.ray);
    const first = raycaster.intersectObjects([roulette, blackjack], true)[0];
    if (!first) return null;
    for (let node: THREE.Object3D | null = first.object; node; node = node.parent) {
      if (node === roulette) return "roulette";
      if (node === blackjack) return "blackjack";
    }
    return null;
  };

  const dispose = () => {
    textures.forEach((t) => t.dispose());
    const seen = new Set<THREE.Material>();
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      (Array.isArray(node.material) ? node.material : [node.material]).forEach((m: THREE.Material) => { if (!seen.has(m)) { seen.add(m); m.dispose(); } });
    });
  };

  return {
    group, roulette, blackjack, stool, hit, spinRoulette, update, dispose,
    footprint: { roulette: { width: 2.2, depth: 1.1 }, blackjack: { width: 2 * R + .1, depth: R + .1 } },
  };
}
