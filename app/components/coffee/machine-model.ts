/* Drinks, machine phases and reservoir rules shared by the 3D scene and the touchscreen. */

export type Phase =
  | "idle"
  | "emptying"
  | "sugar"
  | "grinding"
  | "heating"
  | "coffee"
  | "water"
  | "milk"
  | "finishing"
  | "ready"
  | "stopped";

export const BUSY: Phase[] = ["emptying", "sugar", "grinding", "heating", "coffee", "water", "milk", "finishing"];
export const isBusy = (p: Phase) => BUSY.includes(p);

export type DrinkId =
  | "espresso"
  | "ristretto"
  | "lungo"
  | "americano"
  | "cappuccino"
  | "latte"
  | "flatwhite"
  | "macchiato";

/** Volumes in ml, strength 1–5, sugar in portions (cubes). */
export type Recipe = { strength: number; coffee: number; water: number; milk: number; sugar: number };
export type Drink = { id: DrinkId; name: string; recipe: Recipe; foam: number; blurb: string };
export type Order = { drinkId: DrinkId; name: string; recipe: Recipe };

export const DRINKS: Drink[] = [
  { id: "espresso", name: "Espresso", foam: 0, blurb: "Short, intense, golden crema", recipe: { strength: 3, coffee: 40, water: 0, milk: 0, sugar: 0 } },
  { id: "ristretto", name: "Ristretto", foam: 0, blurb: "The first, sweetest drops", recipe: { strength: 5, coffee: 25, water: 0, milk: 0, sugar: 0 } },
  { id: "lungo", name: "Lungo", foam: 0, blurb: "A long extraction", recipe: { strength: 3, coffee: 110, water: 0, milk: 0, sugar: 0 } },
  { id: "americano", name: "Americano", foam: 0, blurb: "Espresso topped with hot water", recipe: { strength: 3, coffee: 40, water: 140, milk: 0, sugar: 0 } },
  { id: "cappuccino", name: "Cappuccino", foam: 1, blurb: "Espresso, milk and thick foam", recipe: { strength: 3, coffee: 40, water: 0, milk: 110, sugar: 1 } },
  { id: "latte", name: "Caffè latte", foam: 0.35, blurb: "Mild, lots of silky milk", recipe: { strength: 2, coffee: 40, water: 0, milk: 180, sugar: 1 } },
  { id: "flatwhite", name: "Flat white", foam: 0.15, blurb: "Double shot, thin microfoam", recipe: { strength: 4, coffee: 60, water: 0, milk: 110, sugar: 0 } },
  { id: "macchiato", name: "Macchiato", foam: 1, blurb: "Espresso marked with foam", recipe: { strength: 4, coffee: 40, water: 0, milk: 30, sugar: 0 } },
];

export const drinkById = (id: DrinkId) => DRINKS.find((d) => d.id === id) ?? DRINKS[0];
export const orderFor = (d: Drink): Order => ({ drinkId: d.id, name: d.name, recipe: { ...d.recipe } });

/** Glass volume: a full glass is this many ml. */
export const CUP_ML = 260;

export const LIMITS: Record<keyof Recipe, { min: number; max: number; step: number }> = {
  strength: { min: 1, max: 5, step: 1 },
  coffee: { min: 20, max: 120, step: 5 },
  water: { min: 0, max: 180, step: 10 },
  milk: { min: 0, max: 200, step: 10 },
  sugar: { min: 0, max: 4, step: 1 },
};

export const totalMl = (r: Recipe) => r.coffee + r.water + r.milk;

/** Clamp a recipe to its limits and make sure it fits in the glass, trimming the other liquids first. */
export function fitRecipe(r: Recipe, changed?: keyof Recipe): Recipe {
  const out = { ...r };
  for (const k of Object.keys(LIMITS) as (keyof Recipe)[]) {
    const { min, max, step } = LIMITS[k];
    out[k] = Math.min(max, Math.max(min, Math.round(out[k] / step) * step));
  }
  for (const k of ["water", "milk", "coffee"] as const) {
    const over = totalMl(out) - CUP_ML;
    if (over <= 0) break;
    if (k === changed) continue;
    out[k] = Math.max(LIMITS[k].min, out[k] - Math.ceil(over / 5) * 5);
  }
  if (totalMl(out) > CUP_ML && changed) out[changed] -= totalMl(out) - CUP_ML;
  return out;
}

/* ------------------------------------------------------------------ */
/* Reservoirs                                                          */
/* ------------------------------------------------------------------ */
export type ResourceKey = "beans" | "water" | "milk" | "sugar";
export type Levels = Record<ResourceKey, number>;
export const RESOURCES: ResourceKey[] = ["beans", "water", "milk", "sugar"];

export const CAPACITY: Levels = { beans: 110, water: 1200, milk: 500, sugar: 20 };
export const RESOURCE_INFO: Record<ResourceKey, { label: string; unit: string; noun: string }> = {
  beans: { label: "Bean hopper", unit: "g", noun: "coffee beans" },
  water: { label: "Water tank", unit: "ml", noun: "water" },
  milk: { label: "Milk container", unit: "ml", noun: "milk" },
  sugar: { label: "Sugar dispenser", unit: "", noun: "sugar" },
};
/** Below this share of capacity a reservoir is reported as low. */
export const LOW_SHARE = 0.2;
/** Smallest amount that still makes a drink; below it the reservoir counts as empty. */
const EMPTY_BELOW: Levels = { beans: 6.5, water: 20, milk: 10, sugar: 1 };

export const beansFor = (r: Recipe) => 5 + r.strength * 1.5;
export const needsFor = (r: Recipe): Levels => ({
  beans: beansFor(r),
  water: r.coffee + r.water,
  milk: r.milk,
  sugar: r.sugar,
});

export const formatAmount = (k: ResourceKey, v: number) =>
  k === "sugar" ? `${Math.max(0, Math.floor(v + 1e-6))} portion${Math.floor(v + 1e-6) === 1 ? "" : "s"}` : `${Math.max(0, Math.round(v))} ${RESOURCE_INFO[k].unit}`;

export type LevelState = "ok" | "low" | "empty";
export const levelState = (k: ResourceKey, v: number): LevelState =>
  v < EMPTY_BELOW[k] ? "empty" : v / CAPACITY[k] < LOW_SHARE ? "low" : "ok";

export type Notice = { key: ResourceKey; message: string };

/** What stops this order from brewing, and what will be running low after it. */
export function checkOrder(levels: Levels, r: Recipe): { blocking: Notice[]; warnings: Notice[] } {
  const need = needsFor(r);
  const blocking: Notice[] = [];
  const warnings: Notice[] = [];
  for (const k of RESOURCES) {
    if (need[k] <= 0) continue;
    const { label, noun } = RESOURCE_INFO[k];
    const have = levels[k];
    if (levelState(k, have) === "empty") {
      blocking.push({ key: k, message: `${label} is empty. Refill it to brew.` });
    } else if (have + 1e-6 < need[k]) {
      blocking.push({
        key: k,
        message: `Not enough ${noun}: this drink needs ${formatAmount(k, need[k])}, only ${formatAmount(k, have)} left.`,
      });
    } else {
      const after = have - need[k];
      if (after / CAPACITY[k] < LOW_SHARE)
        warnings.push({
          key: k,
          message:
            levelState(k, after) === "empty"
              ? `${label} will be empty after this drink.`
              : `${label} is running low (${Math.round((after / CAPACITY[k]) * 100)}% left after this drink).`,
        });
    }
  }
  return { blocking, warnings };
}

/** One-line machine status for the touchscreen top bar when nothing is brewing. */
export function machineNotice(levels: Levels): { tone: "ok" | "low" | "empty"; message: string } {
  const empty = RESOURCES.filter((k) => levelState(k, levels[k]) === "empty");
  if (empty.length)
    return { tone: "empty", message: `${RESOURCE_INFO[empty[0]].label} empty${empty.length > 1 ? ` (+${empty.length - 1} more)` : ""} · refill needed` };
  const low = RESOURCES.filter((k) => levelState(k, levels[k]) === "low");
  if (low.length)
    return { tone: "low", message: `${RESOURCE_INFO[low[0]].label} running low${low.length > 1 ? ` (+${low.length - 1} more)` : ""}` };
  return { tone: "ok", message: "Ready · choose your coffee" };
}

export function statusText(phase: Phase, order: Order | null, stoppedPct: number): string {
  const name = order?.name ?? "espresso";
  const sugar = order?.recipe.sugar ?? 0;
  switch (phase) {
    case "idle":
      return "Ready to brew";
    case "emptying":
      return "Emptying the glass…";
    case "sugar":
      return `Adding ${sugar} sugar${sugar > 1 ? "s" : ""}…`;
    case "grinding":
      return "Grinding fresh Litha beans…";
    case "heating":
      return "Heating water · 9 bar…";
    case "coffee":
      return "Extracting espresso…";
    case "water":
      return "Adding hot water…";
    case "milk":
      return "Frothing & pouring milk…";
    case "finishing":
      return "Last drops…";
    case "ready":
      return `Your ${name.toLowerCase()} is ready!`;
    case "stopped":
      return `Brewing stopped at ${stoppedPct}%`;
  }
}

/** Brew steps of an order, in machine order. */
export type Step = "sugar" | "grinding" | "heating" | "coffee" | "water" | "milk";
export const stepsFor = (r: Recipe): Step[] => [
  ...(r.sugar > 0 ? (["sugar"] as const) : []),
  "grinding",
  "heating",
  "coffee",
  ...(r.water > 0 ? (["water"] as const) : []),
  ...(r.milk > 0 ? (["milk"] as const) : []),
];

/* ------------------------------------------------------------------ */
/* Colours of what is in the cup (shared by the 3D glass and the cup gauge) */
/* ------------------------------------------------------------------ */
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixHex = (a: string, b: string, t: number) => {
  const A = hex(a), B = hex(b);
  const k = Math.min(1, Math.max(0, t));
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join("")}`;
};

/** Espresso colour: stronger is darker, a longer extraction is lighter and redder. */
export const coffeeTone = (strength: number, coffeeMl: number) =>
  mixHex(mixHex("#7a4120", "#2a1309", (strength - 1) / 4), "#94542a", Math.min(1, Math.max(0, (coffeeMl - 40) / 80)) * 0.45);

/** Body colour of the mixed drink. */
export function drinkTone(strength: number, coffee: number, water: number, milk: number) {
  const total = Math.max(1e-3, coffee + water + milk);
  const ws = water / total;
  const ms = milk / total;
  let c = coffeeTone(strength, coffee);
  c = mixHex(c, "#9a5428", Math.pow(ws, 0.8) * 0.85); // americano: lighter, warm reddish brown
  c = mixHex(c, mixHex("#b07a48", "#d4ab80", ms), Math.pow(ms, 0.6) * 0.92); // milk: caramel → latte beige (never white)
  return c;
}

export const LAYER_COLORS = { water: "#8fd0f0", milk: "#f1e4cf", foam: "#fdfaf4", sugar: "#ffffff" } as const;
