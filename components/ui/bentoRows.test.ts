import { bentoRows } from "./bentoRows";

describe("bentoRows", () => {
  it("follows the pattern and starts it over", () => {
    const rows = bentoRows([1, 2, 3, 4, 5, 6, 7]);
    expect(rows.map((r) => [r.kind, r.items, r.start])).toEqual([
      ["hero", [1], 0],
      ["pair", [2, 3], 1],
      ["wide", [4], 3],
      ["wide", [5], 4],
      ["hero", [6], 5],
      ["wide", [7], 6],
    ]);
  });

  it("is empty for no items", () => {
    expect(bentoRows([])).toEqual([]);
  });
});
