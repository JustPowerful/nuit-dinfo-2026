"use client";

/* The machine's touchscreen: drink menu, recipe sliders, sugar, PIN profiles, settings and reservoir status.
   Styled after the reference bean-to-cup screen: warm taupe glass, thin white type, vertical sliders. */

import Image from "next/image";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import CupGauge from "./cup-gauge";
import {
  CAPACITY,
  DRINKS,
  LIMITS,
  RESOURCES,
  RESOURCE_INFO,
  checkOrder,
  drinkById,
  fitRecipe,
  formatAmount,
  isBusy,
  levelState,
  machineNotice,
  orderFor,
  statusText,
  stepsFor,
  totalMl,
  type Levels,
  type Notice,
  type Order,
  type Phase,
  type Recipe,
  type ResourceKey,
  type Step,
} from "./machine-model";
import { accountsStore, hashPin, newId, sessionStore, useStore, type Favorite, type Settings } from "./machine-store";
import {
  AlertIcon,
  BackIcon,
  BeanIcon,
  CheckIcon,
  CloseIcon,
  CupIcon,
  DrinkIcon,
  DropIcon,
  FlameIcon,
  HeartIcon,
  LockIcon,
  MilkIcon,
  PlayPauseIcon,
  ProfileIcon,
  SettingsIcon,
  SoundOffIcon,
  SoundOnIcon,
  StatusIcon,
  SugarIcon,
  VibrateIcon,
  WifiIcon,
} from "./icons";

type View = "home" | "drinks" | "custom" | "profile" | "settings" | "status";

export type TouchScreenProps = {
  phase: Phase;
  /** Progress of the current step, 0–100. */
  stepPct: number;
  /** Share of the order's liquid already in the glass, 0–100. */
  pourPct: number;
  /** Phase the brew was in when it was stopped (or when it finished). */
  stoppedFrom: Phase;
  order: Order | null;
  levels: Levels;
  settings: Settings;
  shaking: boolean;
  onBrew: (o: Order) => void;
  onStop: () => void;
  onRefill: (k: ResourceKey) => void;
  onSettings: (s: Partial<Settings>) => void;
  onTap: () => void;
  onAlert: () => void;
  /** Hides the touchscreen again (it opens by tapping the machine's screen). */
  onClose: () => void;
  logoSrc: string;
};

type Dialog =
  | { kind: "blocked"; notices: Notice[] }
  | { kind: "save"; name: string }
  | { kind: "signin" };

const RES_ICON: Record<ResourceKey, (p: { className?: string }) => ReactNode> = {
  beans: BeanIcon,
  water: DropIcon,
  milk: MilkIcon,
  sugar: SugarIcon,
};
const STEP_INFO: Record<Step | "emptying", { label: string; Icon: (p: { className?: string }) => ReactNode }> = {
  emptying: { label: "Empty", Icon: CupIcon },
  sugar: { label: "Sugar", Icon: SugarIcon },
  grinding: { label: "Grind", Icon: BeanIcon },
  heating: { label: "Heat", Icon: FlameIcon },
  coffee: { label: "Coffee", Icon: CupIcon },
  water: { label: "Water", Icon: DropIcon },
  milk: { label: "Milk", Icon: MilkIcon },
};
const TONE = { ok: "text-white/85", low: "text-amber-300", empty: "text-red-300" } as const;

const recipeSummary = (r: Recipe) =>
  [
    `Strength ${r.strength}`,
    `${r.coffee} ml coffee`,
    r.water ? `${r.water} ml water` : "",
    r.milk ? `${r.milk} ml milk` : "",
    r.sugar ? `${r.sugar} sugar` : "no sugar",
  ]
    .filter(Boolean)
    .join(" · ");

export default function TouchScreen(props: TouchScreenProps) {
  const { phase, order, levels, settings, onTap } = props;
  const busy = isBusy(phase);
  const [view, setView] = useState<View>("home");
  const [draft, setDraft] = useState<Order>(() => orderFor(DRINKS[0]));
  const [resultSeen, setResultSeen] = useState(true);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "warn" } | null>(null);

  const accounts = useStore(accountsStore).list;
  const session = useStore(sessionStore);
  const account = accounts.find((a) => a.id === session.accountId) ?? null;

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const showBrewing = busy || ((phase === "ready" || phase === "stopped") && !resultSeen);
  const notice = machineNotice(levels);
  const topMessage = busy || showBrewing ? statusText(phase, order, props.pourPct) : notice.message;
  const topTone = busy || showBrewing ? "ok" : notice.tone;

  const go = (v: View) => {
    onTap();
    setResultSeen(true);
    setDialog(null);
    setView(v);
  };

  const requestBrew = (o: Order) => {
    onTap();
    const { blocking, warnings } = checkOrder(levels, o.recipe);
    if (blocking.length) {
      props.onAlert();
      setDialog({ kind: "blocked", notices: blocking });
      return;
    }
    if (warnings.length) setToast({ text: warnings.map((w) => w.message).join(" "), tone: "warn" });
    setDialog(null);
    setResultSeen(false);
    props.onBrew(o);
  };

  /** The ▶❚❚ key next to the screen: starts the drink on the recipe screen, stops a running brew. */
  const onKey = () => {
    if (busy) {
      onTap();
      props.onStop();
    } else if (view === "custom" && !showBrewing) requestBrew(draft);
    else go("drinks");
  };

  const pickDrink = (o: Order) => {
    onTap();
    setDraft(o);
    setView("custom");
  };

  const saveFavorite = (name: string) => {
    if (!account) return;
    const fav: Favorite = { id: newId(), name: name.trim() || draft.name, drinkId: draft.drinkId, recipe: { ...draft.recipe } };
    accountsStore.set((s) => ({
      list: s.list.map((a) => (a.id === account.id ? { ...a, favorites: [...a.favorites, fav] } : a)),
    }));
    setDialog(null);
    setToast({ text: `Saved “${fav.name}” to ${account.name}'s coffees`, tone: "info" });
  };

  let content: ReactNode;
  if (showBrewing && order) {
    content = <BrewingView {...props} onDone={() => go("home")} />;
  } else {
    switch (view) {
      case "home":
        content = (
          <HomeView
            logoSrc={props.logoSrc}
            accountName={account?.name ?? null}
            last={order}
            favorites={account?.favorites ?? []}
            onStart={() => go("drinks")}
            onPick={pickDrink}
          />
        );
        break;
      case "drinks":
        content = <DrinksView onPick={(id) => pickDrink(orderFor(drinkById(id)))} />;
        break;
      case "custom":
        content = (
          <CustomView
            draft={draft}
            onChange={(r) => setDraft((d) => ({ ...d, recipe: r }))}
            onBack={() => go("drinks")}
            onBrew={() => requestBrew(draft)}
            onSave={() => {
              onTap();
              setDialog(account ? { kind: "save", name: draft.name } : { kind: "signin" });
            }}
            saved={!!account}
          />
        );
        break;
      case "profile":
        content = <ProfileView onTap={onTap} onBrew={requestBrew} onEdit={pickDrink} />;
        break;
      case "settings":
        content = <SettingsView settings={settings} onSettings={props.onSettings} />;
        break;
      case "status":
        content = <StatusView levels={levels} onRefill={props.onRefill} />;
        break;
    }
  }

  const nav: { v: View; label: string; Icon: (p: { className?: string }) => ReactNode }[] = [
    { v: "drinks", label: "Drinks", Icon: CupIcon },
    { v: "profile", label: "Profile", Icon: ProfileIcon },
    { v: "settings", label: "Settings", Icon: SettingsIcon },
    { v: "status", label: "Machine status", Icon: StatusIcon },
  ];

  return (
    <div className="w-full max-w-[660px] select-none">
      <style>{`@keyframes litha-buzz{0%{transform:translate(0,0)}25%{transform:translate(.8px,-.6px)}50%{transform:translate(-.7px,.5px)}75%{transform:translate(.5px,.7px)}100%{transform:translate(0,0)}}`}</style>
      <div
        className="flex flex-col items-center gap-3 rounded-[28px] bg-gradient-to-br from-[#2b2c30] via-[#121315] to-[#050506] p-3 shadow-[0_40px_70px_-25px_rgba(50,25,8,0.75)] ring-1 ring-white/10 sm:flex-row sm:p-4"
        style={props.shaking ? { animation: "litha-buzz 70ms linear infinite" } : undefined}
      >
        {/* screen */}
        <div className="relative h-[372px] w-full flex-1 overflow-hidden rounded-[14px] bg-[#4a4038] font-light text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 600 372" preserveAspectRatio="none" aria-hidden>
            <path d="M0 250C140 160 300 340 600 180V372H0z" fill="#56493f" />
            <path d="M0 250C140 160 300 340 600 180" stroke="rgba(255,255,255,0.07)" strokeWidth="2" fill="none" />
          </svg>

          {/* top bar */}
          <div className="relative flex h-9 items-center gap-2 px-4 text-[12px]">
            <Image src={props.logoSrc} alt="Litha Espresso" width={24} height={24} className="h-6 w-6 shrink-0 rounded-full ring-1 ring-white/40" />
            <WifiIcon className="h-3.5 w-3.5 shrink-0 text-white/60" />
            <p role="status" aria-live="polite" className={`min-w-0 flex-1 truncate tracking-wide ${TONE[topTone]}`}>
              {topTone !== "ok" && <AlertIcon className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />}
              {topMessage}
            </p>
            {RESOURCES.map((k) => {
              const st = levelState(k, levels[k]);
              if (st === "ok") return null;
              const Icon = RES_ICON[k];
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => !busy && go("status")}
                  title={`${RESOURCE_INFO[k].label} ${st}`}
                  aria-label={`${RESOURCE_INFO[k].label} ${st}`}
                  className={`rounded-full p-1 ${st === "empty" ? "bg-red-500/25 text-red-200" : "bg-amber-400/20 text-amber-200"}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                props.onSettings({ sound: !settings.sound });
              }}
              aria-label={settings.sound ? "Mute machine sounds" : "Turn machine sounds on"}
              aria-pressed={settings.sound}
              className="rounded-full p-1 text-white/80 hover:bg-white/10"
            >
              {settings.sound ? <SoundOnIcon className="h-4 w-4" /> : <SoundOffIcon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => go("profile")}
              aria-label={account ? `Profile: ${account.name}` : "Profile"}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15 text-[11px] font-medium hover:bg-white/25 disabled:opacity-50"
            >
              {account ? account.name.slice(0, 1).toUpperCase() : <ProfileIcon className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* content */}
          <div className="relative h-[calc(100%-36px-58px)] overflow-y-auto px-4 pb-2">{content}</div>

          {/* bottom navigation */}
          <nav className="absolute inset-x-0 bottom-0 flex h-[58px] items-stretch justify-around border-t border-white/10 px-2" aria-label="Machine menu">
            {nav.map(({ v, label, Icon }) => {
              const active = !showBrewing && (view === v || (v === "drinks" && view === "custom"));
              return (
                <button
                  key={v}
                  type="button"
                  disabled={busy}
                  onClick={() => go(v)}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] tracking-wide transition disabled:opacity-35 ${
                    active ? "text-white" : "text-white/55 hover:text-white/85"
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? "drop-shadow-[0_0_6px_rgba(255,255,255,0.5)]" : ""}`} />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* toast */}
          {toast && (
            <div
              role="alert"
              className={`absolute inset-x-4 top-10 z-20 flex items-start gap-2 rounded-lg px-3 py-2 text-[12px] shadow-lg ${
                toast.tone === "warn" ? "bg-amber-500/95 text-[#2b1a05]" : "bg-[#0f5c3a]/95 text-white"
              }`}
            >
              {toast.tone === "warn" ? <AlertIcon className="mt-px h-4 w-4 shrink-0" /> : <CheckIcon className="mt-px h-4 w-4 shrink-0" />}
              <span className="flex-1">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* dialogs */}
          {dialog && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-5" role="dialog" aria-modal="true">
              <div className="w-full max-w-sm rounded-xl bg-[#3a312b] p-4 shadow-2xl ring-1 ring-white/10">
                {dialog.kind === "blocked" && (
                  <>
                    <h3 className="mb-2 flex items-center gap-2 text-base font-normal text-red-200">
                      <AlertIcon className="h-5 w-5" /> Can&apos;t brew this coffee yet
                    </h3>
                    <ul className="mb-3 space-y-1.5 text-[13px] text-white/85">
                      {dialog.notices.map((n) => (
                        <li key={n.key} className="flex items-start gap-2">
                          {(() => {
                            const Icon = RES_ICON[n.key];
                            return <Icon className="mt-0.5 h-4 w-4 shrink-0" />;
                          })()}
                          {n.message}
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button type="button" onClick={() => setDialog(null)} className="rounded-full px-3 py-1.5 text-[13px] text-white/75 hover:bg-white/10">
                        Cancel
                      </button>
                      {dialog.notices.map((n) => (
                        <button
                          key={n.key}
                          type="button"
                          onClick={() => {
                            props.onRefill(n.key);
                            const left = dialog.notices.filter((x) => x.key !== n.key);
                            setDialog(left.length ? { kind: "blocked", notices: left } : null);
                            setToast({ text: `${RESOURCE_INFO[n.key].label} refilled`, tone: "info" });
                          }}
                          className="rounded-full bg-white px-3 py-1.5 text-[13px] font-medium text-[#3b1f14] hover:bg-white/90"
                        >
                          Refill {RESOURCE_INFO[n.key].noun}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {dialog.kind === "save" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveFavorite(dialog.name);
                    }}
                  >
                    <h3 className="mb-2 flex items-center gap-2 text-base font-normal">
                      <HeartIcon filled className="h-5 w-5 text-rose-300" /> Save to my coffees
                    </h3>
                    <p className="mb-2 text-[12px] text-white/70">{recipeSummary(draft.recipe)}</p>
                    <input
                      autoFocus
                      maxLength={24}
                      value={dialog.name}
                      onChange={(e) => setDialog({ kind: "save", name: e.target.value })}
                      aria-label="Name of your coffee"
                      className="mb-3 w-full rounded-lg bg-black/30 px-3 py-2 text-sm outline-none ring-1 ring-white/15 focus:ring-white/50"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setDialog(null)} className="rounded-full px-3 py-1.5 text-[13px] text-white/75 hover:bg-white/10">
                        Cancel
                      </button>
                      <button type="submit" className="rounded-full bg-white px-4 py-1.5 text-[13px] font-medium text-[#3b1f14]">
                        Save
                      </button>
                    </div>
                  </form>
                )}
                {dialog.kind === "signin" && (
                  <>
                    <h3 className="mb-2 flex items-center gap-2 text-base font-normal">
                      <LockIcon className="h-5 w-5" /> Sign in to save coffees
                    </h3>
                    <p className="mb-3 text-[13px] text-white/75">
                      Open your profile with your PIN (or create one) to keep this recipe in your account.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setDialog(null)} className="rounded-full px-3 py-1.5 text-[13px] text-white/75 hover:bg-white/10">
                        Not now
                      </button>
                      <button type="button" onClick={() => go("profile")} className="rounded-full bg-white px-4 py-1.5 text-[13px] font-medium text-[#3b1f14]">
                        Open profile
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* glass reflection */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.09)_0%,rgba(255,255,255,0.02)_35%,transparent_36%)]" />
        </div>

        {/* right edge of the black glass: close, start / stop key, logo */}
        <div className="flex shrink-0 flex-row items-center justify-between gap-4 self-stretch sm:flex-col sm:py-1">
        <button
          type="button"
          onClick={() => {
            onTap();
            props.onClose();
          }}
          aria-label="Close the screen"
          title="Close"
          className="rounded-full p-1.5 text-white/70 ring-1 ring-white/25 transition hover:bg-white/10 hover:text-white"
        >
          <CloseIcon className="h-5 w-5" />
        </button>
        {/* capacitive start / stop key */}
        <button
          type="button"
          onClick={onKey}
          aria-label={busy ? "Stop brewing" : view === "custom" ? `Start brewing ${draft.name}` : "Start a coffee"}
          title={busy ? "Stop" : "Start"}
          className={`shrink-0 rounded-full p-1 transition active:scale-95 ${busy ? "text-red-300 drop-shadow-[0_0_10px_rgba(255,120,100,0.6)]" : "text-white/85 hover:text-white hover:drop-shadow-[0_0_10px_rgba(255,255,255,0.5)]"}`}
        >
          <PlayPauseIcon className="h-14 w-14" />
        </button>
        <Image src={props.logoSrc} alt="" width={36} height={36} className="h-9 w-9 rounded-full opacity-90 ring-1 ring-white/30" />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */
function HomeView({
  logoSrc,
  accountName,
  last,
  favorites,
  onStart,
  onPick,
}: {
  logoSrc: string;
  accountName: string | null;
  last: Order | null;
  favorites: Favorite[];
  onStart: () => void;
  onPick: (o: Order) => void;
}) {
  const quick = favorites.slice(0, 3);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <Image src={logoSrc} alt="Litha Espresso" width={96} height={96} priority className="h-24 w-24 rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.35)] ring-2 ring-white/70" />
      <p className="text-sm text-white/80">{accountName ? `Hello ${accountName}, what are we brewing?` : "Freshly ground, made with respect."}</p>
      <button
        type="button"
        onClick={onStart}
        className="rounded-full bg-[#0c5a34] px-7 py-2.5 text-sm font-medium tracking-wide text-white shadow-lg ring-1 ring-white/25 transition hover:bg-[#0f6d40] active:scale-95"
      >
        Start a coffee
      </button>
      {(quick.length > 0 || last) && (
        <div className="flex flex-wrap justify-center gap-2 text-[11px]">
          {last && (
            <button type="button" onClick={() => onPick({ ...last, recipe: { ...last.recipe } })} className="flex items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1 pr-3 hover:bg-white/20">
              <DrinkIcon id={last.drinkId} className="h-6 w-6" /> Again: {last.name}
            </button>
          )}
          {quick.map((f) => (
            <button key={f.id} type="button" onClick={() => onPick({ drinkId: f.drinkId, name: f.name, recipe: { ...f.recipe } })} className="flex items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1 pr-3 hover:bg-white/20">
              <DrinkIcon id={f.drinkId} className="h-6 w-6" />
              <HeartIcon filled className="h-3 w-3 text-rose-300" /> {f.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DrinksView({ onPick }: { onPick: (id: Order["drinkId"]) => void }) {
  return (
    <div>
      <h2 className="mb-2 mt-1 text-[13px] tracking-wide text-white/80">Which coffee would you like?</h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {DRINKS.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onPick(d.id)}
            className="group flex flex-col items-center rounded-xl bg-white/[0.06] px-1 py-2 ring-1 ring-white/10 transition hover:bg-white/[0.14] active:scale-95"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full ring-1 ring-white/30 transition group-hover:ring-white/70">
              <DrinkIcon id={d.id} className="h-10 w-10" />
            </span>
            <span className="mt-1 text-[12px]">{d.name}</span>
            <span className="text-[10px] text-white/55">{totalMl(d.recipe)} ml</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CustomView({
  draft,
  onChange,
  onBack,
  onBrew,
  onSave,
  saved,
}: {
  draft: Order;
  onChange: (r: Recipe) => void;
  onBack: () => void;
  onBrew: () => void;
  onSave: () => void;
  saved: boolean;
}) {
  const r = draft.recipe;
  const set = (k: keyof Recipe, v: number) => onChange(fitRecipe({ ...r, [k]: v }, k));
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 py-1">
        <button type="button" onClick={onBack} aria-label="Back to drinks" className="rounded-full p-1 hover:bg-white/10">
          <BackIcon className="h-4 w-4" />
        </button>
        <h2 className="flex-1 truncate text-[14px] tracking-wide">{draft.name}</h2>
        <button
          type="button"
          onClick={onSave}
          className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-white/80 ring-1 ring-white/20 hover:bg-white/10"
          title={saved ? "Save to my coffees" : "Sign in to save"}
        >
          <HeartIcon className="h-3.5 w-3.5" /> Save
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-stretch gap-3">
        {/* drink picture + volume */}
        <div className="flex w-[36%] flex-col items-center justify-center border-r border-white/10 pr-2">
          <CupGauge drinkId={draft.drinkId} recipe={r} />
        </div>
        {/* sugar */}
        <div className="flex flex-col items-center justify-center gap-1 border-r border-white/10 pr-3">
          <span className="text-[11px] text-white/70">Sugar</span>
          <div className="flex flex-col-reverse gap-1" role="radiogroup" aria-label="Sugar portions">
            {[0, 1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={r.sugar === n}
                aria-label={n === 0 ? "No sugar" : `${n} sugar${n > 1 ? "s" : ""}`}
                onClick={() => set("sugar", n)}
                className={`flex h-7 w-12 items-center justify-center gap-px rounded-md text-[10px] ring-1 transition ${
                  r.sugar === n ? "bg-white text-[#3b1f14] ring-white" : "text-white/75 ring-white/20 hover:bg-white/10"
                }`}
              >
                {n === 0 ? "none" : Array.from({ length: n }, (_, i) => <SugarIcon key={i} className="h-2.5 w-2.5" />)}
              </button>
            ))}
          </div>
        </div>
        {/* sliders */}
        <div className="flex flex-1 items-stretch justify-around">
          <VSlider label="Strength" value={r.strength} k="strength" format={(v) => "●".repeat(v)} onChange={(v) => set("strength", v)} />
          <VSlider label="Coffee" value={r.coffee} k="coffee" format={(v) => `${v} ml`} onChange={(v) => set("coffee", v)} />
          <VSlider label="Water" value={r.water} k="water" format={(v) => `${v} ml`} onChange={(v) => set("water", v)} />
          <VSlider label="Milk" value={r.milk} k="milk" format={(v) => `${v} ml`} onChange={(v) => set("milk", v)} />
        </div>
      </div>
      <button
        type="button"
        onClick={onBrew}
        className="mt-2 flex items-center justify-center gap-2 rounded-full bg-[#0c5a34] py-2 text-[13px] font-medium tracking-wide text-white ring-1 ring-white/25 transition hover:bg-[#0f6d40] active:scale-[0.98]"
      >
        <PlayPauseIcon className="h-4 w-4" /> Start brewing
      </button>
    </div>
  );
}

function VSlider({
  label,
  value,
  k,
  format,
  onChange,
}: {
  label: string;
  value: number;
  k: keyof Recipe;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const { min, max, step } = LIMITS[k];
  const track = useRef<HTMLDivElement>(null);
  const frac = (value - min) / (max - min);
  const fromPointer = (y: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect) return;
    const f = Math.min(1, Math.max(0, (rect.bottom - y) / rect.height));
    const v = min + Math.round((f * (max - min)) / step) * step;
    if (v !== value) onChange(v);
  };
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? step : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -step : 0;
    if (!d) return;
    e.preventDefault();
    onChange(Math.min(max, Math.max(min, value + d)));
  };
  return (
    <div className="flex w-14 flex-col items-center gap-1">
      <span className="h-4 text-[10.5px] tabular-nums text-white/90">{format(value)}</span>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e.clientY);
        }}
        className="relative w-8 flex-1 cursor-pointer touch-none rounded outline-none focus-visible:ring-1 focus-visible:ring-white/60"
      >
        <div className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-white/30" />
        <div
          className="absolute bottom-1 left-1/2 w-[3px] -translate-x-1/2 rounded-full bg-gradient-to-t from-[#6b3a1c] via-[#b27a48] to-[#f1dcc0]"
          style={{ height: `calc((100% - 8px) * ${frac})` }}
        />
        <div
          className="absolute left-1/2 h-4 w-4 -translate-x-1/2 translate-y-1/2 rounded-full bg-white shadow-[0_0_0_3px_rgba(255,255,255,0.15)]"
          style={{ bottom: `calc(4px + (100% - 8px) * ${frac})` }}
        />
      </div>
      <span className="text-center text-[10px] leading-tight text-white/65">{label}</span>
    </div>
  );
}

function BrewingView({ phase, stepPct, pourPct, stoppedFrom, order, onStop, onDone }: TouchScreenProps & { onDone: () => void }) {
  if (!order) return null;
  const r = order.recipe;
  const steps: (Step | "emptying")[] = ["emptying", ...stepsFor(r)];
  // When stopped, steps before the interrupted one stay ticked; "finishing" means everything ran.
  const stopAt = phase === "stopped" ? (stoppedFrom === "finishing" ? steps.length : steps.indexOf(stoppedFrom as Step)) : -1;
  const cur = phase === "stopped" ? stopAt : steps.indexOf(phase as Step);
  const done = phase === "finishing" || phase === "ready";
  const pouring = phase === "coffee" || phase === "water" || phase === "milk" || phase === "finishing" || phase === "ready" || phase === "stopped";
  const busy = isBusy(phase);
  return (
    <div className="flex h-full gap-3 pt-1">
      <div className="flex w-[36%] flex-col items-center justify-center border-r border-white/10 pr-2 text-center">
        <p className="text-[13px]">{order.name}</p>
        <CupGauge
          drinkId={order.drinkId}
          recipe={r}
          poured={phase === "ready" ? totalMl(r) : (pourPct / 100) * totalMl(r)}
          pouring={phase === "coffee" || phase === "water" || phase === "milk" ? phase : null}
        />
        <div className="flex items-center gap-1 text-[10px] text-white/70" aria-label={`Strength ${r.strength} of 5`}>
          Strength
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className={`h-1.5 w-1.5 rounded-full bg-white ${i < r.strength ? "" : "opacity-25"}`} />
          ))}
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-center gap-3">
        <ol className="flex flex-wrap gap-1.5" aria-label="Brewing steps">
          {steps.map((s, i) => {
            const { label, Icon } = STEP_INFO[s];
            const state = done || (cur >= 0 && i < cur) ? "done" : i === cur ? (phase === "stopped" ? "stopped" : "active") : "todo";
            return (
              <li
                key={s}
                className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] ring-1 ${
                  state === "active"
                    ? "bg-white text-[#3b1f14] ring-white"
                    : state === "stopped"
                      ? "bg-red-400/25 text-red-100 ring-red-300/60"
                    : state === "done"
                      ? "text-[#9ff0bf] ring-[#9ff0bf]/40"
                      : "text-white/45 ring-white/15"
                }`}
              >
                {state === "done" ? <CheckIcon className="h-3 w-3" /> : state === "stopped" ? <CloseIcon className="h-3 w-3" /> : <Icon className={`h-3 w-3 ${state === "active" ? "animate-pulse" : ""}`} />}
                {label}
              </li>
            );
          })}
        </ol>
        <p className={`text-[17px] leading-snug ${phase === "ready" ? "text-[#9ff0bf]" : phase === "stopped" ? "text-red-200" : ""}`}>
          {statusText(phase, order, pourPct)}
        </p>
        <div>
          <div className="mb-1 flex justify-between text-[10.5px] uppercase tracking-[0.18em] text-white/65">
            <span>{pouring ? "Pouring progress" : `${STEP_INFO[(phase as Step) in STEP_INFO ? (phase as Step) : "emptying"].label} progress`}</span>
            <span className="tabular-nums">{pouring ? pourPct : stepPct}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={pouring ? "Pouring progress" : "Step progress"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pouring ? pourPct : stepPct}
            className="h-2 overflow-hidden rounded-full bg-white/15"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-150 ${phase === "stopped" ? "bg-red-300" : "bg-gradient-to-r from-[#8a4a1c] via-[#c9802e] to-[#f2c98d]"}`}
              style={{ width: `${pouring ? pourPct : stepPct}%` }}
            />
          </div>
        </div>
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            className="self-start rounded-full bg-red-500/90 px-6 py-2 text-[13px] font-medium tracking-wide text-white transition hover:bg-red-500 active:scale-95"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={onDone}
            className="self-start rounded-full bg-white px-6 py-2 text-[13px] font-medium tracking-wide text-[#3b1f14] transition hover:bg-white/90 active:scale-95"
          >
            {phase === "ready" ? "Enjoy ✓" : "Done"}
          </button>
        )}
      </div>
    </div>
  );
}

function Gauge({ k, value, onRefill, compact = false }: { k: ResourceKey; value: number; onRefill: (k: ResourceKey) => void; compact?: boolean }) {
  const st = levelState(k, value);
  const frac = Math.max(0, Math.min(1, value / CAPACITY[k]));
  const Icon = RES_ICON[k];
  const full = value >= CAPACITY[k] - 1e-6;
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <Icon className={`h-5 w-5 ${TONE[st]}`} />
      <div className={`relative ${compact ? "h-24 w-10" : "h-20 w-9"} overflow-hidden rounded-lg bg-black/25 ring-1 ring-white/15`}>
        <div
          className={`absolute inset-x-0 bottom-0 transition-[height] duration-300 ${
            st === "empty" ? "bg-red-400/80" : st === "low" ? "bg-amber-300/85" : k === "water" ? "bg-sky-300/70" : k === "beans" ? "bg-[#6b3a1c]" : "bg-[#f3ece0]/85"
          }`}
          style={{ height: `${frac * 100}%` }}
        />
        <div className="absolute inset-x-0 top-[80%] border-t border-dashed border-white/30" title="Low level" />
      </div>
      <span className="text-[10.5px] leading-tight">{RESOURCE_INFO[k].label}</span>
      <span className={`text-[10px] tabular-nums ${TONE[st]}`}>
        {Math.round(frac * 100)}% · {formatAmount(k, value)}
      </span>
      <span className={`text-[10px] ${TONE[st]}`}>{st === "empty" ? "Empty" : st === "low" ? "Running low" : "OK"}</span>
      <button
        type="button"
        disabled={full}
        onClick={() => onRefill(k)}
        className="rounded-full px-2.5 py-0.5 text-[10.5px] ring-1 ring-white/30 transition hover:bg-white/10 disabled:opacity-35"
      >
        Refill
      </button>
    </div>
  );
}

function StatusView({ levels, onRefill }: { levels: Levels; onRefill: (k: ResourceKey) => void }) {
  return (
    <div>
      <h2 className="mb-2 mt-1 text-[13px] tracking-wide text-white/80">Machine status</h2>
      <div className="grid grid-cols-4 gap-2">
        {RESOURCES.map((k) => (
          <Gauge key={k} k={k} value={levels[k]} onRefill={onRefill} />
        ))}
      </div>
    </div>
  );
}

function Toggle({ on, onChange, label, hint, Icon }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string; Icon: (p: { className?: string }) => ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-white/[0.06] px-3 py-2.5 ring-1 ring-white/10">
      <Icon className="h-5 w-5 shrink-0 text-white/80" />
      <span className="flex-1">
        <span className="block text-[13px]">{label}</span>
        <span className="block text-[11px] text-white/60">{hint}</span>
      </span>
      <input type="checkbox" className="peer sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-6 w-11 rounded-full bg-white/20 transition peer-checked:bg-[#2bd46f]/80 peer-focus-visible:ring-2 peer-focus-visible:ring-white/60 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
    </label>
  );
}

function SettingsView({ settings, onSettings }: { settings: Settings; onSettings: (s: Partial<Settings>) => void }) {
  return (
    <div className="space-y-2 pt-1">
      <h2 className="text-[13px] tracking-wide text-white/80">Settings</h2>
      <Toggle
        on={settings.sound}
        onChange={(v) => onSettings({ sound: v })}
        label="Machine sounds"
        hint="Grinder, pump, pouring and the ready chime"
        Icon={settings.sound ? SoundOnIcon : SoundOffIcon}
      />
      <Toggle
        on={settings.vibration}
        onChange={(v) => onSettings({ vibration: v })}
        label="Vibration"
        hint="Machine shakes while grinding (and phones vibrate)"
        Icon={VibrateIcon}
      />
    </div>
  );
}

/* ---------------- profile: PIN pad and saved coffees ---------------- */
function ProfileView({ onTap, onBrew, onEdit }: { onTap: () => void; onBrew: (o: Order) => void; onEdit: (o: Order) => void }) {
  const accounts = useStore(accountsStore).list;
  const session = useStore(sessionStore);
  const account = accounts.find((a) => a.id === session.accountId);
  if (!account) return <PinPad onTap={onTap} />;
  const remove = (id: string) =>
    accountsStore.set((s) => ({
      list: s.list.map((a) => (a.id === account.id ? { ...a, favorites: a.favorites.filter((f) => f.id !== id) } : a)),
    }));
  return (
    <div className="pt-1">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0f5c3a] text-sm">{account.name.slice(0, 1).toUpperCase()}</span>
        <div className="flex-1">
          <p className="text-[14px]">{account.name}</p>
          <p className="text-[10.5px] text-white/60">My coffees · {account.favorites.length}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            onTap();
            sessionStore.set({ accountId: null });
          }}
          className="rounded-full px-3 py-1 text-[11px] ring-1 ring-white/25 hover:bg-white/10"
        >
          Sign out
        </button>
      </div>
      {account.favorites.length === 0 ? (
        <p className="mt-6 text-center text-[12px] text-white/65">
          No saved coffees yet. Choose a drink, adjust it, then tap <HeartIcon className="inline h-3.5 w-3.5" /> Save.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {account.favorites.map((f) => {
            const o: Order = { drinkId: f.drinkId, name: f.name, recipe: { ...f.recipe } };
            return (
              <li key={f.id} className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-2 py-1.5 ring-1 ring-white/10">
                <DrinkIcon id={f.drinkId} className="h-9 w-9 shrink-0" />
                <button type="button" onClick={() => onEdit(o)} className="min-w-0 flex-1 text-left" title="Edit this coffee">
                  <span className="block truncate text-[12.5px]">{f.name}</span>
                  <span className="block truncate text-[10px] text-white/60">{recipeSummary(f.recipe)}</span>
                </button>
                <button type="button" onClick={() => onBrew(o)} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#3b1f14]">
                  Brew
                </button>
                <button type="button" onClick={() => remove(f.id)} aria-label={`Delete ${f.name}`} className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white">
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PinPad({ onTap }: { onTap: () => void }) {
  const [mode, setMode] = useState<"signin" | "create">("signin");
  const [pin, setPin] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  const submit = async (code: string) => {
    if (code.length !== 4 || working) return;
    setWorking(true);
    const hash = await hashPin(code);
    const list = accountsStore.get().list;
    const match = list.find((a) => a.pinHash === hash);
    if (mode === "signin") {
      if (match) sessionStore.set({ accountId: match.id });
      else {
        setError("No account with this PIN.");
        setPin("");
      }
    } else if (!name.trim()) {
      setError("Enter your name first.");
    } else if (match) {
      setError("This PIN is already used. Choose another.");
      setPin("");
    } else {
      const id = newId();
      accountsStore.set((s) => ({ list: [...s.list, { id, name: name.trim(), pinHash: hash, favorites: [] }] }));
      sessionStore.set({ accountId: id });
    }
    setWorking(false);
  };

  const press = (d: string) => {
    onTap();
    setError("");
    if (d === "del") return setPin((p) => p.slice(0, -1));
    if (d === "ok") return void submit(pin);
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4 && mode === "signin") void submit(next);
  };

  return (
    <div
      className="flex h-full items-center gap-4"
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).tagName === "INPUT") return;
        if (/^\d$/.test(e.key)) press(e.key);
        else if (e.key === "Backspace") press("del");
        else if (e.key === "Enter") press("ok");
      }}
    >
      <div className="flex flex-1 flex-col items-center gap-2 text-center">
        <LockIcon className="h-6 w-6 text-white/80" />
        <p className="text-[14px]">{mode === "signin" ? "Enter your PIN" : "Create your account"}</p>
        {mode === "create" && (
          <input
            value={name}
            maxLength={20}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            aria-label="Your name"
            className="w-40 rounded-lg bg-black/30 px-3 py-1.5 text-center text-[13px] outline-none ring-1 ring-white/15 placeholder:text-white/40 focus:ring-white/50"
          />
        )}
        <div className="flex gap-2.5" aria-label={`${pin.length} of 4 digits entered`}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`h-3 w-3 rounded-full ring-1 ring-white/70 ${i < pin.length ? "bg-white" : ""}`} />
          ))}
        </div>
        <p className="h-4 text-[11px] text-red-200" role="alert">
          {error}
        </p>
        <button
          type="button"
          onClick={() => {
            onTap();
            setMode(mode === "signin" ? "create" : "signin");
            setPin("");
            setError("");
          }}
          className="text-[11px] text-white/70 underline underline-offset-2 hover:text-white"
        >
          {mode === "signin" ? "New here? Create an account" : "I already have a PIN"}
        </button>
        <p className="text-[9.5px] text-white/40">Profiles are stored on this device only.</p>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => press(d)}
            disabled={working || (d === "ok" && pin.length !== 4)}
            aria-label={d === "del" ? "Delete digit" : d === "ok" ? "Confirm PIN" : d}
            className={`flex h-10 w-12 items-center justify-center rounded-lg text-[15px] ring-1 ring-white/15 transition active:scale-95 disabled:opacity-35 ${
              d === "ok" ? "bg-white text-[#3b1f14]" : "bg-white/[0.07] hover:bg-white/15"
            }`}
          >
            {d === "del" ? <BackIcon className="h-4 w-4" /> : d === "ok" ? <CheckIcon className="h-4 w-4" /> : d}
          </button>
        ))}
      </div>
    </div>
  );
}
