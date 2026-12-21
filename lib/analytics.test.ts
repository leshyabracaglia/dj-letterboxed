import { isRouteChunkProbe } from "./analytics";

const exception = (...values: string[]) => ({
  event: "$exception",
  properties: { $exception_list: values.map((value) => ({ type: "Error", value })) },
});

describe("isRouteChunkProbe", () => {
  it("matches Metro's miss while Expo Router checks for a route chunk", () => {
    expect(isRouteChunkProbe(exception('Requiring unknown module "783".'))).toBe(true);
  });

  it("keeps real errors, including a chunk that failed to load", () => {
    expect(isRouteChunkProbe(exception("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isRouteChunkProbe(exception("Loading module /_expo/static/js/web/feed-1.js failed."))).toBe(false);
    expect(isRouteChunkProbe(exception('Requiring unknown module "783".', "Something else"))).toBe(false);
  });

  it("ignores other events and exceptions with nothing in them", () => {
    expect(isRouteChunkProbe({ event: "night_logged", properties: {} })).toBe(false);
    expect(isRouteChunkProbe({ event: "$exception", properties: { $exception_list: [] } })).toBe(false);
    expect(isRouteChunkProbe({ event: "$exception" })).toBe(false);
  });
});
