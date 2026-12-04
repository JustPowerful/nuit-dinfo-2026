// Shared, framework-free description of the collection. Safe to import from
// server and client components alike.

export type Exhibit = {
  id: string;
  title: string;
  description: string;
  category: string;
  makingYear: number;
  model3D: string | null;
  image: string | null;
};

export type Collection = { exhibits: Exhibit[] };

/** Objects made up to this year are archived (real); later ones are projected (speculative). */
export const PRESENT_YEAR = 2026;
export const FIRST_YEAR = 2006;
export const LAST_YEAR = 2046;

export type Gallery = { name: string; from: number; to: number; accent: string; floor: string; wall: string };

export const GALLERIES: Gallery[] = [
  { name: "The Connected Age", from: 2006, to: 2015, accent: "#c9a46a", floor: "#3a342c", wall: "#2a2824" },
  { name: "The Intelligent Age", from: 2016, to: 2029, accent: "#6fb3a0", floor: "#2c3634", wall: "#232b29" },
  { name: "The Living Age", from: 2030, to: 2046, accent: "#a3c58a", floor: "#2f362b", wall: "#252b23" },
];

export const galleryFor = (year: number) => {
  const index = GALLERIES.findIndex((gallery) => year <= gallery.to);
  return index === -1 ? GALLERIES.length - 1 : index;
};

export type Era = "all" | "archived" | "projected";
export const isProjected = (exhibit: Exhibit) => exhibit.makingYear > PRESENT_YEAR;

export const ALL_CATEGORIES = "All collections";

/** Passes the category and era selectors (the year slider is handled separately). */
export const matchesFilters = (exhibit: Exhibit, category: string, era: Era) =>
  (category === ALL_CATEGORIES || exhibit.category === category) &&
  (era === "all" || (era === "projected") === isProjected(exhibit));
