"use client";

/* Small localStorage-backed stores (levels, settings, accounts) read with useSyncExternalStore. */

import { useSyncExternalStore } from "react";
import { CAPACITY, type DrinkId, type Levels, type Recipe } from "./machine-model";

type Store<T> = {
  get: () => T;
  server: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (fn: () => void) => () => void;
};

function createStore<T extends object>(key: string, defaults: T, persist = true): Store<T> {
  let value: T | null = null;
  const listeners = new Set<() => void>();
  const load = (): T => {
    if (value === null) {
      value = defaults;
      if (persist && typeof window !== "undefined") {
        try {
          const raw = window.localStorage.getItem(key);
          if (raw) value = { ...defaults, ...(JSON.parse(raw) as Partial<T>) };
        } catch {
          /* corrupted or blocked storage: keep defaults */
        }
      }
    }
    return value;
  };
  return {
    get: load,
    server: () => defaults,
    set(next) {
      value = typeof next === "function" ? (next as (p: T) => T)(load()) : next;
      if (persist) {
        try {
          window.localStorage.setItem(key, JSON.stringify(value));
        } catch {
          /* storage full or blocked */
        }
      }
      listeners.forEach((l) => l());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const useStore = <T,>(s: Store<T>) => useSyncExternalStore(s.subscribe, s.get, s.server);

export type Settings = { sound: boolean; vibration: boolean };
export type Favorite = { id: string; name: string; drinkId: DrinkId; recipe: Recipe };
export type Account = { id: string; name: string; pinHash: string; favorites: Favorite[] };

export const levelsStore = createStore<Levels>("litha.levels.v1", { ...CAPACITY });
export const settingsStore = createStore<Settings>("litha.settings.v1", { sound: true, vibration: true });
export const accountsStore = createStore<{ list: Account[] }>("litha.accounts.v1", { list: [] });
/** Signed-in account; kept in memory only, so a reload signs out. */
export const sessionStore = createStore<{ accountId: string | null }>("litha.session", { accountId: null }, false);

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** SHA-256 of the PIN, so the PIN itself is never written to storage. */
export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`litha-espresso:${pin}`);
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Non-secure contexts have no SubtleCrypto: fall back to FNV-1a.
  let h = 0x811c9dc5;
  for (const b of data) h = Math.imul(h ^ b, 0x01000193);
  return `fnv-${(h >>> 0).toString(16)}`;
}
