"use client";

import { useEffect, useRef, useState } from "react";
import CoffeeLoader from "./coffee-loader";

/** Rotating while the museum loads. Keep them short: they share one line with the progress bar. */
const QUIPS = [
  "Let's drink a coffee while the museum loads.",
  "Brewing a whole museum takes longer than an espresso.",
  "The future is still warming up. So is the milk.",
  "Our interns are dusting off the year 2046.",
  "Chachou is ironing his chachia. Grab a cup.",
  "Teaching the Mars helicopter to land politely…",
  "Time travel is easy. Shader compiling is hard.",
  "Polishing 24 glass cases. Sugar is self-service.",
  "Plugging in the fusion reactor. Please don't touch.",
  "Decaf? In this economy? Order something strong.",
];

/**
 * The museum's loading screen: the interactive coffee machine, with a progress card for the museum
 * on top. It never skips itself: once the museum is ready the visitor presses "Enter the museum".
 * It then fades out and unmounts (freeing its WebGL context).
 */
export default function MuseumLoader({ progress, label, onEnter }: {
  progress: number;
  label: string;
  onEnter: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const [quip, setQuip] = useState(0);
  const enterButton = useRef<HTMLButtonElement>(null);
  const ready = progress >= 1;

  const enter = () => {
    if (leaving) return;
    setLeaving(true);
    onEnter();
  };

  useEffect(() => {
    if (!ready) return;
    enterButton.current?.focus({ preventScroll: true });
  }, [ready]);

  useEffect(() => {
    if (ready) return;
    const timer = window.setInterval(() => setQuip((n) => (n + 1) % QUIPS.length), 3800);
    return () => window.clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setGone(true), 900);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  if (gone) return null;
  const percent = Math.round(progress * 100);
  return <div className={leaving ? "museum-loader is-leaving" : "museum-loader"}>
    <CoffeeLoader fullScreen={false} />
    <div className="loader-card" role="status" aria-live="polite">
      <span className="loader-brand"><i /><i /><i /></span>
      <div className="loader-copy">
        <small>THE TOMORROW ARCHIVE · {ready ? "READY" : `${percent}% · ${label.toUpperCase()}`}</small>
        <b key={ready ? "ready" : quip} className="loader-quip">{ready ? "The museum is open. Bring your cup!" : QUIPS[quip]}</b>
        <div className="loader-bar" aria-hidden="true"><i style={{ width: `${percent}%` }} /></div>
      </div>
      <button ref={enterButton} className="loader-enter" onClick={enter} disabled={!ready} aria-label="Enter the museum">
        {ready ? "Enter the museum →" : `${percent}%`}
      </button>
    </div>
  </div>;
}
