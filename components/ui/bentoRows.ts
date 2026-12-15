export type BentoKind = "hero" | "pair" | "wide";
// `start` is the first item's position in the whole list.
export type BentoRow<T> = { kind: BentoKind; items: T[]; start: number };

/** Splits a list into bento rows, following `pattern` and starting it over
 * when it runs out: a hero (one big flyer), a pair (two halves side by side)
 * or a wide strip. A pair with one item left over becomes a wide strip. */
export function bentoRows<T>(items: T[], pattern: BentoKind[] = ["hero", "pair", "wide", "wide"]): BentoRow<T>[] {
  const rows: BentoRow<T>[] = [];
  let i = 0;
  for (let step = 0; i < items.length; step++) {
    const kind = pattern[step % pattern.length];
    if (kind === "pair" && i + 1 < items.length) {
      rows.push({ kind, items: items.slice(i, i + 2), start: i });
      i += 2;
    } else {
      rows.push({ kind: kind === "pair" ? "wide" : kind, items: [items[i]], start: i });
      i += 1;
    }
  }
  return rows;
}
