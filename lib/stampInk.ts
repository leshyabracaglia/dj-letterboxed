// The hand-stamped look of a passport stamp: outlines that wobble and ink
// that didn't quite take. All of it is worked out from a seed, so a stamp
// looks the same every time it's drawn.

type Point = readonly [number, number];

/** Random-looking numbers from 0 to 1, always the same ones for a seed. */
export function seededRandom(seed: number): () => number {
  let state = (seed + 1) * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The corners of a regular shape round a center: an octagon, or with many
 * sides a circle. */
export function ringPoints(center: number, radius: number, sides: number): Point[] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = ((i + 0.5) / sides) * 2 * Math.PI;
    return [center + radius * Math.cos(angle), center + radius * Math.sin(angle)] as const;
  });
}

/** An SVG path through `points` and back to the start, each side broken into
 * short steps of about `step` nudged up to `wobble` out of line. */
export function roughOutline(points: readonly Point[], step: number, wobble: number, random: () => number): string {
  const nudge = () => (random() - 0.5) * 2 * wobble;
  const path: string[] = [];
  points.forEach(([x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    const steps = Math.max(1, Math.round(Math.hypot(nextX - x, nextY - y) / step));
    for (let s = 0; s < steps; s++) {
      const px = x + ((nextX - x) * s) / steps + nudge();
      const py = y + ((nextY - y) * s) / steps + nudge();
      path.push(`${path.length ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`);
    }
  });
  return `${path.join("")}Z`;
}

/** An SVG path of `count` little flecks scattered over a width and height:
 * where the ink missed the page. */
export function inkFlecks(width: number, height: number, count: number, size: number, random: () => number): string {
  return Array.from({ length: count }, () => {
    const x = random() * width;
    const y = random() * height;
    const w = size * (0.4 + random());
    const h = size * (0.3 + random() * 0.7);
    return `M${x.toFixed(1)} ${y.toFixed(1)}l${w.toFixed(1)} ${(h * 0.3).toFixed(1)}l${(-w * 0.4).toFixed(1)} ${h.toFixed(1)}Z`;
  }).join("");
}

/** A name broken into lines at the biggest type size that fits a box, given
 * how wide text runs in ems and how tall a line is. */
export function fitLines(
  name: string,
  box: { width: number; height: number },
  widthOf: (text: string) => number,
  lineHeight: number,
  maxSize: number,
): { lines: string[]; size: number } {
  const words = name.trim().split(/\s+/);
  const wrap = (size: number) => {
    const lines: string[] = [];
    for (const word of words) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && widthOf(joined) * size <= box.width) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    return lines;
  };
  const MIN_SIZE = 5;
  for (let size = maxSize; size > MIN_SIZE; size -= 0.5) {
    const lines = wrap(size);
    const fits = lines.length * lineHeight * size <= box.height && lines.every((l) => widthOf(l) * size <= box.width);
    if (fits) return { lines, size };
  }
  return { lines: wrap(MIN_SIZE), size: MIN_SIZE };
}
