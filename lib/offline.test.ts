import type { PersistedClient } from "@tanstack/react-query-persist-client";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@react-native-community/netinfo", () => ({ addEventListener: jest.fn(() => jest.fn()) }));

import { serializeClient, shouldKeep } from "./offline";

const query = (queryKey: unknown[], status: "success" | "error" | "pending" = "success") =>
  ({ queryKey, state: { status } }) as unknown as Parameters<typeof shouldKeep>[0];

describe("shouldKeep", () => {
  it("keeps what someone reads", () => {
    expect(shouldKeep(query(["feed"]))).toBe(true);
    expect(shouldKeep(query(["reviews", "abc"]))).toBe(true);
    expect(shouldKeep(query(["reviews", "abc", "comments"]))).toBe(true);
    expect(shouldKeep(query(["users", "me"]))).toBe(true);
    expect(shouldKeep(query(["djs", "slug", "ben-ufo"]))).toBe(true);
    expect(shouldKeep(query(["venues", "v1"]))).toBe(true);
    expect(shouldKeep(query(["notifications", "list"]))).toBe(true);
  });

  it("skips searches, lookups and Google's photos and maps", () => {
    expect(shouldKeep(query(["djs", "search", "ben"]))).toBe(false);
    expect(shouldKeep(query(["users", "username-check", "x"]))).toBe(false);
    expect(shouldKeep(query(["events", "list", "inner"]))).toBe(false);
    expect(shouldKeep(query(["venues", "v1", "photos"]))).toBe(false);
    expect(shouldKeep(query(["venues", "v1", "map"]))).toBe(false);
    expect(shouldKeep(query(["location"]))).toBe(false);
    expect(shouldKeep(query(["tracks", "search", "x"]))).toBe(false);
  });

  it("skips anything that hasn't loaded", () => {
    expect(shouldKeep(query(["feed"], "error"))).toBe(false);
    expect(shouldKeep(query(["feed"], "pending"))).toBe(false);
  });
});

describe("serializeClient", () => {
  it("keeps only an infinite query's first page", () => {
    const client = {
      timestamp: 1,
      buster: "b",
      clientState: {
        mutations: [],
        queries: [
          { queryKey: ["feed"], queryHash: "f", state: { data: { pages: [1, 2, 3], pageParams: [null, "a", "b"] } } },
          { queryKey: ["users", "me"], queryHash: "m", state: { data: { id: "u" } } },
        ],
      },
    } as unknown as PersistedClient;
    const saved = JSON.parse(serializeClient(client) as string) as PersistedClient;
    expect(saved.clientState.queries[0].state.data).toEqual({ pages: [1], pageParams: [null] });
    expect(saved.clientState.queries[1].state.data).toEqual({ id: "u" });
  });
});
