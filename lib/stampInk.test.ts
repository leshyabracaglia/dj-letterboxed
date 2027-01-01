import { fitLines, roughOutline, seededRandom } from "./stampInk";

// Every character one em wide, and lines one em tall.
const fit = (name: string, width: number, height: number, max = 20) =>
  fitLines(name, { width, height }, (text) => text.length, 1, max);

describe("fitLines", () => {
  it("keeps a short name on one line at full size", () => {
    expect(fit("fabric", 200, 40)).toEqual({ lines: ["fabric"], size: 20 });
  });

  it("wraps rather than shrinking when there's height for it", () => {
    expect(fit("Good Room", 100, 40)).toEqual({ lines: ["Good", "Room"], size: 20 });
  });

  it("shrinks until the longest word fits", () => {
    expect(fit("Visionaere", 100, 40)).toEqual({ lines: ["Visionaere"], size: 10 });
  });

  it("stops shrinking at a readable size", () => {
    expect(fit("Donaudampfschifffahrt", 20, 40).size).toBe(5);
  });
});

describe("seeded ink", () => {
  it("draws the same outline for the same stamp, and another for the next", () => {
    const square = [
      [0, 0],
      [50, 0],
      [50, 50],
      [0, 50],
    ] as const;
    const draw = (seed: number) => roughOutline(square, 5, 1, seededRandom(seed));
    expect(draw(3)).toBe(draw(3));
    expect(draw(3)).not.toBe(draw(4));
  });
});
