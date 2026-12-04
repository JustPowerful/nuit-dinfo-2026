// Chachou, the museum's guide: a small terracotta voxel creature wearing a red Tunisian chachia.
// It hovers at the bottom right of the view and follows the visitor. When asked to show
// something, it drops to the floor, walks the gallery route and waits for the visitor to follow.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as T from "./textures";
import { armVoice, babble, footstep, giggle } from "./mascot-voice";
import { createSkins, skinById, type SkinId } from "./mascot-skins";

type Vec = THREE.Vector3;

export type MascotHost = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  environment: THREE.Texture;
  /** Walkable route between two floor points (y is ignored). */
  route: (from: Vec, to: Vec) => Vec[];
  blocked: (x: number, z: number) => boolean;
  playerPosition: () => Vec;
  bubble: () => HTMLElement | null;
};

export type GuideTarget = { id: string; title: string; stand: Vec; plinth: Vec };

const TERRACOTTA = "#d97757";
const COMPANION_OFFSET = new THREE.Vector3(.78, -.44, -1.65);
const WALK_SPEED = 1.7;
const WAIT_FAR = 3.4, WAIT_NEAR = 2.3, ARRIVE_NEAR = 2.1;

function build() {
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  const clay = new THREE.MeshStandardMaterial({ color: TERRACOTTA, roughness: .62, metalness: 0, emissive: "#3a1408", emissiveIntensity: .25 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1a1412", roughness: .35 });
  const felt = T.fabric("#a8141f", "chachia");
  const chachiaMat = new THREE.MeshStandardMaterial({ color: "#ffffff", map: felt.map, roughness: .95 });
  if (felt.bump) { chachiaMat.bumpMap = felt.bump; chachiaMat.bumpScale = .3; }
  const chachiaTop = new THREE.MeshStandardMaterial({ color: "#8e0f19", map: felt.map, roughness: .95 });
  const silk = new THREE.MeshPhysicalMaterial({ color: "#121010", roughness: .45, sheen: 1, sheenColor: new THREE.Color("#5a4a40") });

  const LEG = .09, W = .42, H = .3, D = .3;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  add(new RoundedBoxGeometry(W, H, D, 3, .025), clay, 0, LEG + H / 2, 0);
  // Side nubs (arms) and four short legs in a row: the pixel-creature silhouette.
  const arms = [-1, 1].map((side) => add(new RoundedBoxGeometry(.075, .09, .13, 2, .012), clay, side * (W / 2 + .03), LEG + H * .45, 0));
  const legs = [-.155, -.055, .055, .155].map((x) => {
    const pivot = new THREE.Group(); pivot.position.set(x, LEG, 0); body.add(pivot);
    add(new RoundedBoxGeometry(.065, LEG + .02, .075, 2, .01), clay, 0, -LEG / 2, 0, pivot);
    return pivot;
  });
  const eyes = [-1, 1].map((side) => add(new RoundedBoxGeometry(.042, .08, .02, 2, .008), dark, side * .09, LEG + H * .58, D / 2 + .004));

  // The chachia: a short red felt cap, slightly tilted, with a black silk tassel.
  const hat = new THREE.Group(); hat.position.set(.03, LEG + H - .006, -.01); hat.rotation.z = -.12; body.add(hat);
  add(new THREE.CylinderGeometry(.112, .124, .115, 40, 1, true), chachiaMat, 0, .057, 0, hat);
  add(new THREE.CircleGeometry(.112, 40).rotateX(-Math.PI / 2), chachiaTop, 0, .1145, 0, hat);
  add(new THREE.TorusGeometry(.123, .006, 8, 48).rotateX(Math.PI / 2), chachiaTop, 0, .004, 0, hat);
  add(new THREE.SphereGeometry(.012, 12, 8), silk, 0, .118, 0, hat);
  const tassel = new THREE.Group(); tassel.position.set(0, .118, 0); hat.add(tassel);
  const cord = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-.07, .005, -.03), new THREE.Vector3(-.118, -.03, -.045), new THREE.Vector3(-.13, -.08, -.05)]);
  add(new THREE.TubeGeometry(cord, 20, .005, 6), silk, 0, 0, 0, tassel);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const strand = add(new THREE.CylinderGeometry(.003, .002, .075, 4), silk, -.13 + Math.cos(a) * .008, -.115, -.05 + Math.sin(a) * .008, tassel);
    strand.rotation.set(Math.sin(a) * .15, 0, Math.cos(a) * .15);
  }
  add(new THREE.SphereGeometry(.011, 10, 8), silk, -.13, -.08, -.05, tassel);

  // A soft contact shadow, shown only while walking on the floor.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.3, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: .35, depthWrite: false }));
  shadow.position.y = .006; shadow.scale.set(1, 1, .75); group.add(shadow);

  group.traverse((node) => { if (node instanceof THREE.Mesh && node !== shadow) node.castShadow = false; });
  const clayMeshes: THREE.Mesh[] = [];
  body.traverse((node) => { if (node instanceof THREE.Mesh && node.material === clay) clayMeshes.push(node); });
  return { group, body, arms, legs, eyes, tassel, shadow, hat, clay, clayMeshes, size: { W, H, D, LEG } };
}

export function createMascot(host: MascotHost) {
  const { scene, camera } = host;
  const parts = build();
  const { group } = parts;
  const skins = createSkins(parts);

  // While it rides along with the camera it is drawn in its own pass on top, so walls never cut it.
  const overlay = new THREE.Scene();
  overlay.environment = host.environment;
  overlay.environmentIntensity = .55;
  overlay.add(new THREE.HemisphereLight("#fff4e6", "#2a3330", 1.6));
  const key = new THREE.DirectionalLight("#fff1dc", 2.2); key.position.set(2, 4, 3); overlay.add(key);
  overlay.add(group);

  type Mode = "companion" | "drop" | "walk" | "return";
  let mode: Mode = "companion";
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = { value: .62 };
  let target: GuideTarget | null = null;
  let path: Vec[] = [], segment = 1;
  let drop = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0 };
  let waiting = false, arrived = false, stride = 0, lastSpoke = -99, bubbleUntil = 0, bubbleText = "";
  let onArrive: ((id: string) => void) | null = null;
  let first = true;

  /** Shows a speech bubble; `voice` adds the cute babble (off for silent refreshes of the same line). */
  const say = (text: string, seconds: number, time: number, voice = true) => {
    if (voice && (text !== bubbleText || time > bubbleUntil)) babble(text);
    bubbleText = text; bubbleUntil = time + seconds;
  };
  let hovered = false, hoverScale = 1, lastFoot = 0;
  armVoice();
  const speak = (text: string, time: number) => {
    if (time - lastSpoke < 7 || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    lastSpoke = time;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.pitch = 1.55; utterance.rate = 1.05; utterance.volume = .9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const companionTarget = () => {
    const narrow = Math.min(1, camera.aspect / 1.45);
    const offset = COMPANION_OFFSET.clone(); offset.x *= narrow; offset.y *= .85 + .15 * narrow;
    return offset.applyQuaternion(camera.quaternion).add(camera.position);
  };
  const companionScale = () => .62 * (.6 + .4 * Math.min(1, camera.aspect / 1.45));
  const companionRotation = () => camera.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -.42));
  const floorPoint = (v: Vec) => new THREE.Vector3(v.x, 0, v.z);

  let clock = 0;
  const guide = (to: GuideTarget, arrive: (id: string) => void) => {
    target = to; onArrive = arrive; arrived = false; waiting = false;
    const player = host.playerPosition();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
    let start = floorPoint(player).addScaledVector(forward, 1.1);
    if (host.blocked(start.x, start.z)) start = floorPoint(player).addScaledVector(forward, .4);
    if (host.blocked(start.x, start.z)) start = floorPoint(player);
    path = host.route(start.clone(), floorPoint(to.stand)).map(floorPoint);
    segment = 1;
    drop = { from: pos.clone(), to: start, t: 0 };
    mode = "drop";
    scene.add(group); // walk among the exhibits, hidden by walls like everything else
    say("Follow me!", 3.5, clock, false); lastSpoke = -99; speak("Follow me!", clock);
  };

  const backToCompanion = () => {
    mode = "return"; target = null; path = [];
    overlay.add(group);
  };

  const facePoint = (point: Vec, k: number) => {
    const yaw = Math.atan2(point.x - pos.x, point.z - pos.z); // +z is the mascot's front
    quat.slerp(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), k);
  };

  const update = (delta: number, time: number) => {
    clock = time;
    if (first) { first = false; pos.copy(companionTarget()); quat.copy(companionRotation()); scale.value = companionScale(); say("Marhba! Click me to chat.", 6, time); }
    const player = host.playerPosition();
    let moving = 0, hop = 0;

    if (mode === "companion" || mode === "return") {
      const goal = companionTarget();
      const k = 1 - Math.exp(-delta * (mode === "return" ? 3.2 : 5));
      pos.lerp(goal, k);
      quat.slerp(companionRotation(), k);
      scale.value += (companionScale() - scale.value) * k;
      if (mode === "return" && pos.distanceTo(goal) < .05) mode = "companion";
      hop = Math.sin(time * 2.2) * .018;
    } else if (mode === "drop") {
      drop.t = Math.min(1, drop.t + delta / .75);
      const e = drop.t * drop.t * (3 - 2 * drop.t);
      pos.lerpVectors(drop.from, drop.to, e); pos.y += Math.sin(Math.PI * e) * .45;
      scale.value += (1.05 - scale.value) * (1 - Math.exp(-delta * 6));
      facePoint(path[1] ?? drop.to, 1 - Math.exp(-delta * 8));
      if (drop.t >= 1) mode = "walk";
    } else if (mode === "walk" && target) {
      const gap = Math.hypot(player.x - pos.x, player.z - pos.z);
      if (!waiting && gap > WAIT_FAR) waiting = true;
      else if (waiting && gap < WAIT_NEAR) waiting = false;
      if (arrived) {
        facePoint(player, 1 - Math.exp(-delta * 5));
        const near = Math.hypot(player.x - target.stand.x, player.z - target.stand.z);
        if (near < ARRIVE_NEAR) {
          const id = target.id;
          say(`Here it is: ${target.title}`, 4, time);
          backToCompanion();
          onArrive?.(id);
        } else if (time > bubbleUntil - .5) { say("Follow me! It's right here.", 3, time, false); speak("Follow me!", time); }
        hop = Math.abs(Math.sin(time * 5)) * .05;
      } else if (waiting) {
        facePoint(player, 1 - Math.exp(-delta * 5));
        hop = Math.abs(Math.sin(time * 6)) * .07;
        if (time > bubbleUntil - .5) { say("Follow me!", 3, time, false); speak("Follow me!", time); }
      } else {
        let step = WALK_SPEED * delta;
        while (step > 0 && segment < path.length) {
          const next = path[segment], remaining = Math.hypot(next.x - pos.x, next.z - pos.z);
          if (remaining <= step) { pos.set(next.x, 0, next.z); step -= remaining; segment++; }
          else { pos.x += (next.x - pos.x) / remaining * step; pos.z += (next.z - pos.z) / remaining * step; step = 0; }
        }
        pos.y = 0;
        moving = 1;
        if (time > bubbleUntil - .3) say("Follow me!", 2, time, false);
        if (segment >= path.length) {
          arrived = true;
          // Step aside so the visitor can take the spot in front of the plinth.
          const aside = new THREE.Vector3(target.stand.x + .62, 0, target.stand.z - .3);
          if (!host.blocked(aside.x, aside.z)) pos.copy(aside);
          say("Here! Come closer.", 3, time);
        } else facePoint(path[segment], 1 - Math.exp(-delta * 8));
      }
    }

    // Walk cycle, arm swing, blinking and the tassel's sway.
    stride += delta * (moving ? 11 : 2);
    // Pitter-patter: a soft footstep each time a foot comes down.
    const foot = Math.floor(stride / Math.PI);
    if (moving && foot !== lastFoot) footstep();
    lastFoot = foot;
    parts.legs.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(stride + (i % 2) * Math.PI) * .6 : Math.sin(time * 1.5 + i) * .08; });
    parts.arms.forEach((arm, i) => { arm.rotation.x = moving ? Math.sin(stride + i * Math.PI) * .35 : Math.sin(time * 2 + i) * .1; arm.rotation.z = waiting || arrived ? (i ? -1 : 1) * Math.abs(Math.sin(time * 7)) * .5 : 0; });
    const blink = (time % 4.2) < .12 ? .12 : 1;
    parts.eyes.forEach((eye) => { eye.scale.y = blink; });
    parts.tassel.rotation.z = Math.sin(time * 2.6) * .18 + (moving ? Math.sin(stride) * .15 : 0);
    parts.tassel.rotation.x = Math.sin(time * 1.9) * .12;
    skins.update(time);
    parts.body.position.y = hop + (moving ? Math.abs(Math.sin(stride)) * .025 : 0);
    parts.shadow.visible = mode === "walk";

    group.position.copy(pos);
    group.quaternion.copy(quat);
    // Hovered: grow a little, with a springy ease.
    hoverScale += ((hovered ? 1.18 : 1) - hoverScale) * (1 - Math.exp(-delta * 12));
    group.scale.setScalar(scale.value * hoverScale);

    // Speech bubble above the head.
    const label = host.bubble();
    if (label) {
      const show = time < bubbleUntil;
      if (show) {
        const head = pos.clone().add(new THREE.Vector3(0, .62 * scale.value, 0)).project(camera);
        const visible = head.z < 1 && Math.abs(head.x) < 1.1 && Math.abs(head.y) < 1.1;
        const rect = label.parentElement?.getBoundingClientRect();
        if (rect && visible) {
          label.style.transform = `translate(${(head.x * .5 + .5) * rect.width}px, ${(-head.y * .5 + .5) * rect.height}px) translate(-50%, -100%)`;
        }
        if (label.textContent !== bubbleText) label.textContent = bubbleText;
        label.style.opacity = visible ? "1" : "0";
      } else label.style.opacity = "0";
    }
  };

  const raycaster = new THREE.Raycaster();
  const hit = (ray: THREE.Raycaster) => { raycaster.ray.copy(ray.ray); return raycaster.intersectObject(group, true).length > 0; };

  /** Draws the companion on top of the museum (after the composer has written to the screen). */
  const renderOverlay = (renderer: THREE.WebGLRenderer) => {
    if (group.parent !== overlay) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(overlay, camera);
    renderer.autoClear = autoClear;
  };

  const compile = (renderer: THREE.WebGLRenderer) =>
    Promise.all([renderer.compileAsync(overlay, camera), renderer.compileAsync(group, camera, scene)]).catch(() => undefined);

  const dispose = () => {
    group.removeFromParent();
    const seen = new Set<THREE.Material>();
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      (Array.isArray(node.material) ? node.material : [node.material]).forEach((m: THREE.Material) => { if (!seen.has(m)) { seen.add(m); m.dispose(); } });
    });
    skins.dispose(); parts.clay.dispose();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  /** Puts on a skin from the wardrobe; Chachou shows it off with its line. */
  const setSkin = (id: SkinId, announce = true) => {
    if (id === skins.current()) return;
    skins.apply(id, clock);
    if (announce) { say(skinById(id).line, 4.5, clock); giggle(); }
  };

  /** Pointer over the mascot: it grows a little and asks to be clicked. */
  const hover = (on: boolean) => {
    if (on === hovered) return;
    hovered = on;
    if (on && mode === "companion") { say("Click me!", 1.8, clock, false); giggle(); }
  };

  return { update, guide, hit, hover, setSkin, renderOverlay, compile, dispose, isGuiding: () => mode === "drop" || mode === "walk", say: (text: string, seconds = 4) => say(text, seconds, clock) };
}
