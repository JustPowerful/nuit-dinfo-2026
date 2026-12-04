"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ALL_CATEGORIES, FIRST_YEAR, GALLERIES, LAST_YEAR, PRESENT_YEAR,
  galleryFor, isProjected, matchesFilters, type Era, type Exhibit,
} from "./collection";
import { createMuseum, type GuideRequest, type RouletteRequest, type SceneCallbacks, type SceneView, type Travel } from "./museum-scene";
import CasinoPanel from "./casino-games";
import type { CasinoGame } from "./casino-tables";
import type { SlotResult } from "./slot-machine";
import Wardrobe from "./wardrobe";
import type { SkinId } from "./mascot-skins";
import MascotChat from "./mascot-chat";
import MuseumLoader from "./components/museum-loader";

type SceneProps = SceneView & SceneCallbacks & { exhibits: Exhibit[] };

/** Mounts the Three.js museum once per exhibit list; React state reaches its render loop through refs. */
function MuseumScene({ exhibits, onSelect, onDeselect, onRoom, onMove, onMascot, onNearest, onLoad, onUnlock, onSlot, onCasino, ...view }: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const viewRef = useRef<SceneView>(view);
  const callbacks = useRef<SceneCallbacks>({ onSelect, onDeselect, onRoom, onMove, onMascot, onNearest, onLoad, onUnlock, onSlot, onCasino });
  const { year, category, era, travel, selectedId, guide, active, roulette, skin } = view;

  useEffect(() => { viewRef.current = { year, category, era, travel, selectedId, guide, active, roulette, skin }; }, [year, category, era, travel, selectedId, guide, active, roulette, skin]);
  useEffect(() => { callbacks.current = { onSelect, onDeselect, onRoom, onMove, onMascot, onNearest, onLoad, onUnlock, onSlot, onCasino }; }, [onSelect, onDeselect, onRoom, onMove, onMascot, onNearest, onLoad, onUnlock, onSlot, onCasino]);
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    // Building the scene blocks the main thread for a moment: let the loading screen paint first.
    let dispose: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      dispose = createMuseum(root, { exhibits, getView: () => viewRef.current, callbacks: () => callbacks.current, tip: () => tip.current, bubble: () => bubble.current });
    }, 450);
    return () => { window.clearTimeout(timer); dispose?.(); };
  }, [exhibits]);

  return <div ref={host} className="world-canvas" role="application" aria-label="First-person Three.js museum. Walk with W A S D or the arrow keys, hold Shift to run, drag to look around, click the floor to walk there, and click an object to inspect it.">
    <div ref={tip} className="hover-tip" aria-hidden="true" />
    <i className="reticle" aria-hidden="true" />
    <div ref={bubble} className="mascot-bubble" aria-live="polite" />
  </div>;
}

/* ------------------------------------------------------------------ */
/* Heads-up display                                                    */
/* ------------------------------------------------------------------ */

function Arrow() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 5l7 7-7 7" /></svg>; }

const ERAS: { value: Era; label: string }[] = [
  { value: "all", label: "Every object" },
  { value: "archived", label: "Archived · real" },
  { value: "projected", label: "Projected · speculative" },
];

const pad = (value: number) => String(value).padStart(2, "0");

export default function Museum({ exhibits }: { exhibits: Exhibit[] }) {
  const [year, setYear] = useState(LAST_YEAR);
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [era, setEra] = useState<Era>("all");
  const [travel, setTravel] = useState<Travel>({ room: 0, n: 0 });
  const [currentRoom, setCurrentRoom] = useState(-1);
  const [hasMoved, setHasMoved] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [guide, setGuide] = useState<GuideRequest>({ id: "", n: 0 });
  const nearest = useRef<string | null>(null);
  const [load, setLoad] = useState({ progress: 0, label: "Opening the archive" });
  const [entered, setEntered] = useState(false);
  const onLoad = useCallback((progress: number, label: string) => setLoad({ progress, label }), []);
  const [secretOpen, setSecretOpen] = useState(false);
  const [jackpotToast, setJackpotToast] = useState(false);
  const onUnlock = useCallback(() => { setSecretOpen(true); setJackpotToast(true); }, []);
  // Coins switch on with the first jackpot (plus a starter bonus); later slot wins pay into them.
  const [coins, setCoins] = useState<number | null>(null);
  const [coinPop, setCoinPop] = useState({ amount: 0, n: 0 });
  const addCoins = useCallback((delta: number) => {
    setCoins((current) => Math.max(0, (current ?? 0) + delta));
    if (delta > 0) setCoinPop((previous) => ({ amount: delta, n: previous.n + 1 }));
  }, []);
  const onSlot = useCallback((result: SlotResult) => {
    if (result.jackpot && coins === null) { setCoins(100); setCoinPop((previous) => ({ amount: 100, n: previous.n + 1 })); return; }
    if (coins !== null && result.payout) addCoins(result.payout);
  }, [addCoins, coins]);
  const [casino, setCasino] = useState<CasinoGame | null>(null);
  const [roulette, setRoulette] = useState<RouletteRequest>({ pocket: "0", n: 0 });
  const onCasino = useCallback((game: CasinoGame) => setCasino(game), []);
  // Chachou's wardrobe: skins bought with coins (the classic one is free).
  const [skin, setSkin] = useState<SkinId>("classic");
  const [ownedSkins, setOwnedSkins] = useState<SkinId[]>(["classic"]);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const buySkin = useCallback((id: SkinId, price: number) => {
    if ((coins ?? 0) < price) return;
    addCoins(-price);
    setOwnedSkins((owned) => (owned.includes(id) ? owned : [...owned, id]));
    setSkin(id);
  }, [addCoins, coins]);

  const ordered = useMemo(() => [...exhibits].sort((a, b) => a.makingYear - b.makingYear), [exhibits]);
  const categories = useMemo(() => [ALL_CATEGORIES, ...Array.from(new Set(ordered.map((item) => item.category))).sort()], [ordered]);
  const visible = useMemo(() => ordered.filter((item) => matchesFilters(item, category, era) && item.makingYear <= year), [ordered, category, era, year]);
  const selected = visible.find((item) => item.id === selectedId) ?? null;
  const selectedIndex = selected ? visible.indexOf(selected) : -1;

  const select = useCallback((id: string) => { setSelectedId(id); setHasMoved(true); }, []);
  const deselect = useCallback(() => setSelectedId(null), []);
  const markMoved = useCallback(() => setHasMoved(true), []);
  const goTo = useCallback((room: number) => {
    setSelectedId(null);
    setHasMoved(true);
    setTravel((previous) => ({ room, n: previous.n + 1 }));
  }, []);
  const openChat = useCallback(() => { setChatOpen(true); setHasMoved(true); }, []);
  const onNearest = useCallback((id: string | null) => { nearest.current = id; }, []);
  const chatContext = () => ({ room: currentRoom, year, selectedId: selected?.id ?? null, nearestId: nearest.current });
  const followGuide = (id: string) => {
    const target = exhibits.find((item) => item.id === id);
    if (!target) return;
    // Make sure the object the guide walks to is on display.
    if (!matchesFilters(target, category, era) || target.makingYear > year) { setYear(LAST_YEAR); setCategory(ALL_CATEGORIES); setEra("all"); }
    setSelectedId(null);
    setChatOpen(false);
    setGuide((previous) => ({ id, n: previous.n + 1 }));
  };
  const neighbour = (from: number, direction: number) => visible[(from + direction + visible.length) % visible.length];
  const step = (direction: number) => { if (selectedIndex >= 0) select(neighbour(selectedIndex, direction).id); };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!entered || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      if (event.key === "Escape") { setSelectedId(null); setChatOpen(false); }
      else if (selectedIndex >= 0 && (event.key === "]" || event.key === "[")) {
        select(visible[(selectedIndex + (event.key === "]" ? 1 : -1) + visible.length) % visible.length].id);
      }
      else if (/^[1-3]$/.test(event.key) || (secretOpen && event.key === "4")) goTo(Number(event.key) - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entered, goTo, secretOpen, select, selectedIndex, visible]);

  const tabs = [
    ...GALLERIES.map((gallery, index) => ({
      index, name: gallery.name.replace(/^The /, ""), years: `${gallery.from} — ${gallery.to}`,
      count: visible.filter((item) => galleryFor(item.makingYear) === index).length,
      note: "",
    })),
    // The secret room joins the selector once the slot machine has opened the vault.
    ...(secretOpen ? [{ index: GALLERIES.length, name: "The Team", years: "SECRET ROOM", count: 0, note: "UNLOCKED" }] : []),
  ];
  const progress = (year - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR) * 100;
  const presentAt = (PRESENT_YEAR - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR) * 100;
  const focused = hasMoved || selected !== null;

  return <main className={chatOpen ? "museum-world with-chat" : "museum-world"}>
    <MuseumScene exhibits={ordered} year={year} category={category} era={era} travel={travel} selectedId={selected?.id ?? null} guide={guide} active={entered} roulette={roulette} skin={skin}
      onSelect={select} onDeselect={deselect} onRoom={setCurrentRoom} onMove={markMoved} onMascot={openChat} onNearest={onNearest} onLoad={onLoad} onUnlock={onUnlock} onSlot={onSlot} onCasino={onCasino} />
    <div className="world-vignette" />

    <header className="hud-header">
      <a className="world-brand" href="#top" onClick={(event) => { event.preventDefault(); goTo(0); }}>
        <span className="world-mark"><i /><i /><i /></span>
        <span>THE TOMORROW ARCHIVE<small>AN IMMERSIVE MUSEUM · {FIRST_YEAR}—{LAST_YEAR}</small></span>
      </a>
      <div className="world-status"><span className="status-dot" /> MUSEUM OPEN <i /> {pad(visible.length)} OF {pad(ordered.length)} OBJECTS IN VIEW</div>
      <span className="sound-button">FIRST-PERSON VISIT <span>◉</span></span>
    </header>

    <aside className={focused ? "world-intro is-quiet" : "world-intro"}>
      <span className="micro-label"><i /> A MUSEUM OF THE NEAR FUTURE</span>
      <h1>Walk through<br />what comes <em>next.</em></h1>
      <p>Forty years of invention under one roof. Real objects rest in glass cases; speculative ones float above a ring of light.</p>
      <div className="intro-rule" />
      <span className="intro-caption">{ordered.filter((item) => !isProjected(item)).length} ARCHIVED · {ordered.filter(isProjected).length} PROJECTED<br />TODAY IS {PRESENT_YEAR}</span>
    </aside>

    <nav className="room-selector" aria-label="Walk to a gallery">
      {tabs.map((tab) => <button key={tab.index} className={currentRoom === tab.index ? "room-tab selected" : "room-tab"} onClick={() => goTo(tab.index)} aria-current={currentRoom === tab.index ? "location" : undefined}>
        <span className="room-tab-index">{pad(tab.index + 1)}</span>
        <span><b>{tab.name}</b><small>{tab.years} · {tab.note || `${pad(tab.count)} OBJ.`}</small></span>
        <i className="room-tab-mark" />
      </button>)}
    </nav>

    <div className="interaction-hint"><span className="mouse-icon"><i /></span><span>WASD / ARROWS TO WALK · SHIFT TO RUN<br /><b>DRAG TO LOOK · CLICK THE FLOOR TO GO THERE</b><br /><b>CLICK AN OBJECT · KEYS 1–3 FOR ROOMS</b><br /><b>CLICK CHACHOU TO CHAT</b></span></div>

    <section className="control-dock" aria-label="Exhibit selectors">
      <div className="dock-heading">
        <span>TRAVEL THROUGH TIME</span>
        <b>{year}<small> CE · {year > PRESENT_YEAR ? "PROJECTED" : year === PRESENT_YEAR ? "TODAY" : "ARCHIVE"}</small></b>
      </div>
      <div className="time-control">
        <span>{FIRST_YEAR}</span>
        <div className="time-track">
          <input type="range" min={FIRST_YEAR} max={LAST_YEAR} value={year} aria-label="Show objects made up to this year" onChange={(event) => setYear(Number(event.target.value))} style={{ "--progress": `${progress}%` } as CSSProperties} />
          <i className="present-mark" style={{ left: `${presentAt}%` }}><small>TODAY</small></i>
        </div>
        <span>{LAST_YEAR}</span>
      </div>
      <div className="era-toggle" role="radiogroup" aria-label="Real or speculative objects">
        {ERAS.map((option) => <button key={option.value} role="radio" aria-checked={era === option.value} className={era === option.value ? "selected" : ""} onClick={() => setEra(option.value)}>{option.label}</button>)}
      </div>
      <div className="dock-bottom">
        <label htmlFor="category-select">COLLECTION</label>
        <select id="category-select" value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.map((item) => <option key={item}>{item}</option>)}
        </select>
        <span className="view-count">{pad(visible.length)} OBJECTS</span>
      </div>
    </section>

    {selected && <aside className="artifact-inspector" aria-live="polite">
      <button className="inspector-close" onClick={() => setSelectedId(null)} aria-label="Close exhibit details">×</button>
      <div className={isProjected(selected) ? "inspector-kicker is-projected" : "inspector-kicker"}>
        <span /> {isProjected(selected) ? "PROJECTED · SPECULATIVE" : "ARCHIVED · REAL"} <i /> {selected.id.toUpperCase()}
      </div>
      <div className="inspector-year">{selected.makingYear}<small> CE · {GALLERIES[galleryFor(selected.makingYear)].name.toUpperCase()}</small></div>
      <h2>{selected.title}</h2>
      {selected.image && (
        // Remote collection images come from an arbitrary future data source.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="inspector-image" src={selected.image} alt={selected.title} />
      )}
      <p>{selected.description}</p>
      <div className="inspector-footer">
        <span>{selected.category.toUpperCase()}</span>
        {selected.model3D && <a href={selected.model3D} target="_blank" rel="noreferrer">OPEN MODEL <Arrow /></a>}
      </div>
      <div className="inspector-nav">
        <button onClick={() => step(-1)} aria-label="Previous object" title="[">← PREV</button>
        <span>{pad(selectedIndex + 1)} / {pad(visible.length)}</span>
        <button onClick={() => step(1)} aria-label="Next object" title="]">NEXT →</button>
      </div>
    </aside>}

    {jackpotToast && <aside className="jackpot-toast" role="status">
      <span className="jackpot-reels" aria-hidden="true"><i>7</i><i>7</i><i>7</i></span>
      <span><b>JACKPOT!</b><small>The vault is open and coins are on: +100 to start. Every slot win now pays, and the secret room has casino tables.</small></span>
      <button onClick={() => { setJackpotToast(false); goTo(GALLERIES.length); }}>Take me there →</button>
      <button className="jackpot-close" onClick={() => setJackpotToast(false)} aria-label="Dismiss">×</button>
    </aside>}

    {coins !== null && <div className="coin-counter" role="status" aria-label={`${coins} coins`}>
      <i className="coin-icon" aria-hidden="true" /><b>{coins}</b><small>COINS</small>
      {coinPop.n > 0 && <span key={coinPop.n} className="coin-pop">+{coinPop.amount}</span>}
      <button className="wardrobe-launch" onClick={() => setWardrobeOpen((open) => !open)} aria-expanded={wardrobeOpen}>Chachou&apos;s wardrobe</button>
    </div>}

    {wardrobeOpen && coins !== null && <Wardrobe coins={coins} skin={skin} owned={ownedSkins} onBuy={buySkin} onWear={setSkin} onClose={() => setWardrobeOpen(false)} />}

    {casino && <CasinoPanel game={casino} coins={coins ?? 0} onCoins={addCoins} onClose={() => setCasino(null)}
      onRouletteSpin={(pocket) => setRoulette((previous) => ({ pocket, n: previous.n + 1 }))} />}

    {!chatOpen && <button className="mascot-launch" onClick={openChat}>Ask Chachou, the guide</button>}
    <MascotChat open={chatOpen} onClose={() => setChatOpen(false)} context={chatContext} onGuide={followGuide} />

    <MuseumLoader progress={load.progress} label={load.label} onEnter={() => setEntered(true)} />

    <footer className="world-footer">
      <span>THE TOMORROW ARCHIVE <i /> {ordered.length} OBJECTS ON LOAN FROM TIME</span>
      <span>THEN <b>{FIRST_YEAR}</b> <i /> NOW <b>{PRESENT_YEAR}</b> <i /> NEXT <b>{LAST_YEAR}</b></span>
      <span>AN OPEN COLLECTION OF WHAT MIGHT BE</span>
    </footer>
  </main>;
}
