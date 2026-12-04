/* A cut-away cup that shows, in ml, exactly what goes into the drink.
   The cup shape follows the drink (espresso cup, mug, latte glass…), each layer is
   drawn to scale against printed ml marks, and the whole thing updates live while
   sliders move or the machine pours. */

import { useId } from "react";
import { LAYER_COLORS, coffeeTone, drinkById, totalMl, type DrinkId, type Recipe } from "./machine-model";

type CupSpec = { name: string; cap: number; bw: number; tw: number; h: number; handle: boolean; saucer: boolean };

const CUPS: Record<DrinkId, CupSpec> = {
  espresso: { name: "Espresso cup", cap: 90, bw: 40, tw: 58, h: 46, handle: true, saucer: true },
  ristretto: { name: "Espresso cup", cap: 90, bw: 40, tw: 58, h: 46, handle: true, saucer: true },
  lungo: { name: "Lungo cup", cap: 160, bw: 46, tw: 68, h: 66, handle: true, saucer: true },
  americano: { name: "Mug", cap: 260, bw: 58, tw: 66, h: 94, handle: true, saucer: false },
  cappuccino: { name: "Cappuccino cup", cap: 200, bw: 44, tw: 88, h: 62, handle: true, saucer: true },
  latte: { name: "Latte glass", cap: 260, bw: 48, tw: 60, h: 118, handle: false, saucer: false },
  flatwhite: { name: "Flat white cup", cap: 180, bw: 44, tw: 78, h: 58, handle: true, saucer: true },
  macchiato: { name: "Macchiato glass", cap: 120, bw: 44, tw: 52, h: 66, handle: false, saucer: false },
};

type Layer = { key: string; label: string; ml: number; color: string };

export default function CupGauge({
  drinkId,
  recipe,
  poured,
  pouring,
  className = "",
}: {
  drinkId: DrinkId;
  recipe: Recipe;
  /** ml already in the cup while brewing; omit to show the full recipe. */
  poured?: number;
  /** liquid currently streaming in, drawn as a thin stream. */
  pouring?: "coffee" | "water" | "milk" | null;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const spec = CUPS[drinkId];
  const total = totalMl(recipe);
  const cap = Math.max(spec.cap, Math.ceil(total / 10) * 10);
  const foamShare = recipe.milk > 0 ? Math.min(0.6, 0.15 + drinkById(drinkId).foam * 0.4) : 0;

  // What is in the cup, bottom to top (the machine pours coffee, then water, then milk).
  const avail = poured ?? total;
  const coffee = Math.min(recipe.coffee, avail);
  const water = Math.min(recipe.water, Math.max(0, avail - recipe.coffee));
  const milkIn = Math.min(recipe.milk, Math.max(0, avail - recipe.coffee - recipe.water));
  const foam = milkIn * foamShare;
  const layers: Layer[] = [
    { key: "coffee", label: "coffee", ml: coffee, color: coffeeTone(recipe.strength, recipe.coffee) },
    { key: "water", label: "hot water", ml: water, color: LAYER_COLORS.water },
    { key: "milk", label: "milk", ml: milkIn - foam, color: LAYER_COLORS.milk },
    { key: "foam", label: "foam", ml: foam, color: LAYER_COLORS.foam },
  ].filter((l) => l.ml > 0.5);

  const W = 200;
  const cx = 70;
  const baseY = spec.saucer ? 142 : 150;
  const topY = baseY - spec.h;
  const yOf = (ml: number) => baseY - (ml / cap) * spec.h;
  const halfAt = (y: number) => spec.bw / 2 + ((baseY - y) / spec.h) * ((spec.tw - spec.bw) / 2);
  const inner = `M${cx - spec.bw / 2} ${baseY} L${cx + spec.bw / 2} ${baseY} L${cx + spec.tw / 2} ${topY} L${cx - spec.tw / 2} ${topY} Z`;
  const step = cap <= 100 ? 20 : 50;
  const marks: number[] = [];
  for (let m = step; m <= cap + 0.1; m += step) marks.push(m);

  // label positions (right of the cup), pushed apart so they never overlap
  let acc = 0;
  const placed = layers.map((l) => {
    const mid = yOf(acc + l.ml / 2);
    acc += l.ml;
    return { ...l, y: mid };
  });
  for (let i = placed.length - 2; i >= 0; i--) if (placed[i].y < placed[i + 1].y + 10) placed[i].y = placed[i + 1].y + 10;
  for (let i = 1; i < placed.length; i++) if (placed[i].y > placed[i - 1].y - 10) placed[i].y = placed[i - 1].y - 10;
  const labelX = cx + spec.tw / 2 + 16;
  const inCup = layers.reduce((s, l) => s + l.ml, 0);

  // stacked rectangles, bottom to top
  const bands = layers.map((l, i) => {
    const below = layers.slice(0, i).reduce((sum, x) => sum + x.ml, 0);
    return { ...l, y0: yOf(below), y1: yOf(below + l.ml) };
  });
  return (
    <figure className={`flex flex-col items-center ${className}`}>
      <svg viewBox={`0 0 ${W} 160`} className="h-auto w-full max-w-[220px]" role="img" aria-label={`${spec.name}: ${layers.map((l) => `${Math.round(l.ml)} ml ${l.label}`).join(", ") || "empty"}`}>
        <defs>
          <clipPath id={`in-${uid}`}>
            <path d={inner} />
          </clipPath>
          <pattern id={`foam-${uid}`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill={LAYER_COLORS.foam} />
            <circle cx="2" cy="2" r="1" fill="none" stroke="#e3d6c2" strokeWidth=".5" />
            <circle cx="5" cy="4.5" r=".7" fill="none" stroke="#e3d6c2" strokeWidth=".5" />
          </pattern>
        </defs>

        {/* saucer */}
        {spec.saucer && <ellipse cx={cx} cy={baseY + 6} rx={spec.tw / 2 + 16} ry="4" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.6)" strokeWidth="1" />}

        {/* contents */}
        <g clipPath={`url(#in-${uid})`}>
          <rect x="0" y={topY} width={W} height={spec.h} fill="rgba(255,255,255,0.06)" />
          {bands.map((b) => (
            <rect key={b.key} x="0" y={b.y1} width={W} height={b.y0 - b.y1 + 0.3} fill={b.key === "foam" ? `url(#foam-${uid})` : b.color} />
          ))}
          {/* crema line on top of black coffee */}
          {inCup > 0.5 && recipe.milk === 0 && <rect x="0" y={yOf(inCup) - 0.5} width={W} height="3" fill="#d9913e" opacity="0.9" />}
        </g>

        {/* stream while pouring */}
        {pouring && (
          <line
            x1={cx}
            y1={topY - 14}
            x2={cx}
            y2={yOf(inCup)}
            stroke={pouring === "coffee" ? "#c26a22" : pouring === "milk" ? LAYER_COLORS.milk : LAYER_COLORS.water}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        )}

        {/* cup outline + handle */}
        <path d={inner} fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="1.6" strokeLinejoin="round" />
        {spec.handle && (
          <path
            d={`M${cx + halfAt(topY + spec.h * 0.25) - 1} ${topY + spec.h * 0.22} c14 0 14 ${spec.h * 0.42} 0 ${spec.h * 0.42}`}
            fill="none"
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="1.6"
          />
        )}

        {/* ml marks printed on the cup */}
        {marks.map((m) => {
          const y = yOf(m);
          const xl = cx - halfAt(y);
          return (
            <g key={m}>
              <line x1={xl - 7} y1={y} x2={xl - 1} y2={y} stroke="rgba(255,255,255,0.75)" strokeWidth="0.9" />
              <text x={xl - 9} y={y + 2.5} textAnchor="end" fontSize="7" fill="rgba(255,255,255,0.7)">
                {m}
              </text>
            </g>
          );
        })}
        <text x={cx - spec.tw / 2 - 9} y={topY - 6} textAnchor="end" fontSize="6.5" fill="rgba(255,255,255,0.55)">
          ml
        </text>

        {/* total line */}
        {inCup > 0.5 && (
          <g>
            <line x1={cx - halfAt(yOf(inCup))} y1={yOf(inCup)} x2={cx + halfAt(yOf(inCup)) + 10} y2={yOf(inCup)} stroke="#ffffff" strokeWidth="0.8" strokeDasharray="2 1.5" />
          </g>
        )}

        {/* layer labels */}
        {placed.map((l) => {
          const realY = yOf(layers.slice(0, layers.findIndex((x) => x.key === l.key)).reduce((s, x) => s + x.ml, 0) + l.ml / 2);
          return (
            <g key={l.key}>
              <line x1={cx + halfAt(realY) + 2} y1={realY} x2={labelX - 3} y2={l.y} stroke="rgba(255,255,255,0.45)" strokeWidth="0.6" />
              <rect x={labelX} y={l.y - 3.5} width="7" height="7" rx="1.5" fill={l.key === "foam" ? LAYER_COLORS.foam : l.color} stroke="rgba(255,255,255,0.6)" strokeWidth="0.5" />
              <text x={labelX + 10} y={l.y + 2.6} fontSize="8" fill="#ffffff">
                <tspan fontWeight="700">{Math.round(l.ml)} ml</tspan> {l.label}
              </text>
            </g>
          );
        })}

        {/* sugar cubes on the saucer / beside the cup */}
        {Array.from({ length: recipe.sugar }, (_, i) => (
          <rect key={i} x={cx + spec.tw / 2 + 6 + i * 8} y={baseY - 1} width="6" height="6" rx="1" fill="#ffffff" stroke="#d9d2c4" strokeWidth="0.6" />
        ))}
      </svg>
      <figcaption className="-mt-1 text-center leading-tight">
        <span className="block text-[13px] tabular-nums text-white">
          {Math.round(inCup)}
          {poured !== undefined ? ` / ${total}` : ""} ml
        </span>
        <span className="block text-[10px] text-white/55">
          {spec.name} · {cap} ml{recipe.sugar ? ` · ${recipe.sugar} sugar` : ""}
        </span>
      </figcaption>
    </figure>
  );
}
