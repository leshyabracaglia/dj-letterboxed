import { groupByCity, type Visit } from "./passport";

const visit = (name: string, city: string | null): Visit => ({
  venueId: name,
  name,
  city,
  nights: 1,
  firstVisitAt: "2026-09-12T23:00:00Z",
});

describe("groupByCity", () => {
  it("puts the city with the most clubs first, ties A to Z, and no city last", () => {
    const groups = groupByCity([
      visit("Warehouse", null),
      visit("fabric", "London"),
      visit("Good Room", "Brooklyn, NY"),
      visit("Berghain", "Berlin"),
      visit("Elsewhere", "brooklyn"),
    ]);
    expect(groups.map((group) => [group.city, group.stamps.map((stamp) => stamp.name)])).toEqual([
      ["Brooklyn", ["Good Room", "Elsewhere"]],
      ["Berlin", ["Berghain"]],
      ["London", ["fabric"]],
      [null, ["Warehouse"]],
    ]);
  });

  it("is empty for an empty passport", () => {
    expect(groupByCity([])).toEqual([]);
  });
});
