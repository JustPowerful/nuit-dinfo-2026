/* Line icons for the touchscreen, drawn in the thin white style of the reference machine UI. */

import type { ReactNode } from "react";
import type { DrinkId } from "./machine-model";

type IconProps = { className?: string };
const base = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/* ---------------- drinks (48×48) ---------------- */
const COFFEE = "#5a2d14";
const CREMA = "#c9802e";
const MILK = "#f3ece0";
const LATTE = "#b88a5e";

export function DrinkIcon({ id, className = "h-12 w-12" }: IconProps & { id: DrinkId }) {
  const saucer = <path d="M8 40h32" />;
  switch (id) {
    case "espresso":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M14 26h18v4a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z" fill={COFFEE} />
          <ellipse cx="23" cy="26" rx="9" ry="1.6" fill={CREMA} stroke="none" />
          <path d="M32 28h2a3 3 0 0 1 0 6h-2.5" />
          {saucer}
          <path d="M20 14c-1.5 2 1.5 3 0 5M25 12c-1.5 2 1.5 3 0 5" opacity=".7" />
        </svg>
      );
    case "ristretto":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M16 30h14v2a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6z" fill={COFFEE} />
          <ellipse cx="23" cy="30" rx="7" ry="1.3" fill={CREMA} stroke="none" />
          <path d="M30 31h2a2.5 2.5 0 0 1 0 5h-2.3" />
          {saucer}
          <path d="M23 15c2.5 3.5 3.5 5.2 3.5 6.6a3.5 3.5 0 0 1-7 0c0-1.4 1-3.1 3.5-6.6z" fill={CREMA} stroke="none" />
        </svg>
      );
    case "lungo":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M14 16h18v14a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z" />
          <path d="M14.4 20h17.2v10a7.6 7.6 0 0 1-7.6 7.6h-2a7.6 7.6 0 0 1-7.6-7.6z" fill={COFFEE} stroke="none" />
          <ellipse cx="23" cy="20" rx="8.6" ry="1.5" fill={CREMA} stroke="none" />
          <path d="M32 21h2.5a3.5 3.5 0 0 1 0 7H32" />
          {saucer}
        </svg>
      );
    case "americano":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M12 12h20l-2 24a3 3 0 0 1-3 2.7H17a3 3 0 0 1-3-2.7z" />
          <path d="M13.3 18h17.4l-1.5 18a2.4 2.4 0 0 1-2.4 2.1h-9.6a2.4 2.4 0 0 1-2.4-2.1z" fill={COFFEE} stroke="none" />
          <path d="M32 18h3a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-4" />
          <path d="M17 6c-1 1.6 1 2.4 0 4M22 5c-1 1.6 1 2.4 0 4M27 6c-1 1.6 1 2.4 0 4" opacity=".7" />
        </svg>
      );
    case "cappuccino":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M11 22h24v6a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10z" fill={LATTE} />
          <path d="M11 22c1-6 6-8 12-8s11 2 12 8z" fill={MILK} />
          <path d="M35 24h2a3.5 3.5 0 0 1 0 7h-2.6" />
          {saucer}
        </svg>
      );
    case "latte":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M15 6h18l-2 34H17z" />
          <path d="M15.9 20h16.2l-.5 8H16.4z" fill={COFFEE} stroke="none" />
          <path d="M16.4 28h15.2l-.7 11.4H17.1z" fill={MILK} stroke="none" opacity=".9" />
          <path d="M15.5 12h17l-.5 8H16z" fill={MILK} stroke="none" />
          <path d="M15 6h18l-2 34H17z" />
        </svg>
      );
    case "flatwhite":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M10 24h26v3a10 10 0 0 1-10 10h-6a10 10 0 0 1-10-10z" fill={LATTE} />
          <ellipse cx="23" cy="24" rx="13" ry="3.2" fill={LATTE} />
          <path d="M23 21.6c-2.6.6-3.8 1.6-3.8 2.4s1.2 1.8 3.8 2.4c2.6-.6 3.8-1.6 3.8-2.4s-1.2-1.8-3.8-2.4zM23 21.6v4.8" stroke={MILK} />
          <path d="M36 25h2a3.5 3.5 0 0 1 0 7h-3" />
          {saucer}
        </svg>
      );
    case "macchiato":
      return (
        <svg viewBox="0 0 48 48" className={className} {...base}>
          <path d="M15 18h16l-1.5 20h-13z" />
          <path d="M15.6 25h14.8l-1 12.4H16.6z" fill={COFFEE} stroke="none" />
          <path d="M15.3 21h15.4l-.3 4H15.6z" fill={CREMA} stroke="none" />
          <path d="M18 21c.4-3.4 2.4-5 5-5s4.6 1.6 5 5z" fill={MILK} />
          {saucer}
        </svg>
      );
  }
}

/* ---------------- interface (24×24) ---------------- */
const I = ({ className = "h-6 w-6", children }: IconProps & { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" className={className} {...base}>
    {children}
  </svg>
);

export const CupIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M5 9h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M4 21h14M9 3c-.8 1.2.8 1.8 0 3M12.5 3c-.8 1.2.8 1.8 0 3" />
  </I>
);
export const ProfileIcon = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6" />
  </I>
);
export const BeanIcon = (p: IconProps) => (
  <I {...p}>
    <ellipse cx="12" cy="12" rx="6" ry="9" transform="rotate(30 12 12)" />
    <path d="M8.5 18.5c1.5-3 .5-5 2-7.5s4-3 4.5-5.5" />
  </I>
);
export const SettingsIcon = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
    <circle cx="12" cy="12" r="6.5" />
  </I>
);
export const StatusIcon = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M5 12h3l2-4 3 8 2-4h4" />
  </I>
);
export const DropIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" />
  </I>
);
export const MilkIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M8 3h8v3l2 3v12H6V9l2-3zM8 6h8M6 13h12" />
  </I>
);
export const SugarIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
    <path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
  </I>
);
export const SoundOnIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
  </I>
);
export const SoundOffIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M4 9h4l5-4v14l-5-4H4zM17 9.5l5 5M22 9.5l-5 5" />
  </I>
);
export const VibrateIcon = (p: IconProps) => (
  <I {...p}>
    <rect x="8" y="4" width="8" height="16" rx="1.5" />
    <path d="M4.5 8v8M2 10v4M19.5 8v8M22 10v4" />
  </I>
);
export const HeartIcon = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <I {...p}>
    <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill={filled ? "currentColor" : "none"} />
  </I>
);
export const BackIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M15 5l-7 7 7 7" />
  </I>
);
export const WifiIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M3 9.5a13 13 0 0 1 18 0M6 13a8.5 8.5 0 0 1 12 0M9 16.5a4 4 0 0 1 6 0" />
    <circle cx="12" cy="19.5" r=".8" fill="currentColor" />
  </I>
);
export const CheckIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </I>
);
export const CloseIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </I>
);
export const FlameIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.6 1 2.5 2 3 .5-3-1-5.5.5-8z" />
  </I>
);
export const AlertIcon = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3l9.5 17h-19zM12 10v4.5" />
    <circle cx="12" cy="17.3" r=".7" fill="currentColor" />
  </I>
);
export const LockIcon = (p: IconProps) => (
  <I {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </I>
);
/** The capacitive start / stop key of the reference machine: ▶❚❚ in a ring. */
export const PlayPauseIcon = (p: IconProps) => (
  <svg viewBox="0 0 48 48" className={p.className} aria-hidden fill="none" stroke="currentColor" strokeWidth={2.4}>
    <circle cx="24" cy="24" r="21" />
    <path d="M15 17l9 7-9 7z" fill="currentColor" stroke="none" />
    <path d="M28 17v14M33 17v14" strokeWidth={3} />
  </svg>
);
