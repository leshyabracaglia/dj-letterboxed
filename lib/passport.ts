import type { UserStats } from "@/lib/api/types";
import { plural } from "@/lib/format";

export type Visit = UserStats["passport"][number];

/** The city a club is in, without its region: "Brooklyn" from "Brooklyn, NY";
 * null when it isn't known. */
export function visitCity(stamp: Visit): string | null {
  return stamp.city?.split(",")[0].trim() || null;
}

/** A passport's clubs by city, the city with the most clubs first (then A to
 * Z), and the clubs with no city last. Clubs keep the order they came in. */
export function groupByCity(stamps: Visit[]): { city: string | null; stamps: Visit[] }[] {
  const groups = new Map<string, { city: string | null; stamps: Visit[] }>();
  for (const stamp of stamps) {
    const city = visitCity(stamp);
    const key = city?.toLowerCase() ?? "";
    const group = groups.get(key);
    if (group) group.stamps.push(stamp);
    else groups.set(key, { city, stamps: [stamp] });
  }
  return [...groups.values()].sort((a, b) => {
    if (!a.city || !b.city) return a.city ? -1 : 1;
    return b.stamps.length - a.stamps.length || a.city.localeCompare(b.city);
  });
}

/** A passport stamp's accessible description: the venue and how they've been. */
export function visitLabel(stamp: Visit): string {
  return `${stamp.name}: ${stamp.nights ? plural(stamp.nights, "night") : "checked in"}`;
}

/** "08 NOV 26", the date inked on a passport stamp. */
export function stampDate(iso: string) {
  const date = new Date(iso);
  const month = date.toLocaleDateString(undefined, { month: "short" });
  const year = String(date.getFullYear() % 100).padStart(2, "0");
  return `${String(date.getDate()).padStart(2, "0")} ${month} ${year}`.toUpperCase();
}
