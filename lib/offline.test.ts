import type { PersistedClient } from "@tanstack/react-query-persist-client";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("@react-native-community/netinfo", () => ({ addEventListener: jest.fn(() => jest.fn()) }));

import { MAX_KEPT_CHARS, MAX_KEPT_QUERIES, serializeClient, shouldKeep } from "./offline";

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

  const persisted = (queries: { queryKey: unknown[]; data: unknown; at: number }[]) =>
    ({
      timestamp: 1,
      buster: "b",
      clientState: {
        mutations: [],
        queries: queries.map(({ queryKey, data, at }) => ({
          queryKey,
          queryHash: JSON.stringify(queryKey),
          state: { data, dataUpdatedAt: at },
        })),
      },
    }) as unknown as PersistedClient;
  const keptKeys = (client: PersistedClient) =>
    (JSON.parse(serializeClient(client) as string) as PersistedClient).clientState.queries.map((q) => q.queryKey);

  it("keeps the most recent queries, with what the app opens on first", () => {
    const old = Array.from({ length: MAX_KEPT_QUERIES + 10 }, (_, i) => ({
      queryKey: ["reviews", `r${i}`],
      data: { i },
      at: 1000 + i,
    }));
    const kept = keptKeys(
      persisted([
        { queryKey: ["feed"], data: { pages: [], pageParams: [] }, at: 1 },
        ...old,
        { queryKey: ["users", "me"], data: {}, at: 2 },
      ]),
    );
    expect(kept).toHaveLength(MAX_KEPT_QUERIES);
    expect(kept.slice(0, 2)).toEqual([["users", "me"], ["feed"]]);
    expect(kept[2]).toEqual(["reviews", `r${MAX_KEPT_QUERIES + 9}`]);
    expect(kept).not.toContainEqual(["reviews", "r0"]);
  });

  it("stays under the size cap, skipping what doesn't fit", () => {
    const big = "x".repeat(MAX_KEPT_CHARS / 2);
    const kept = keptKeys(
      persisted([
        { queryKey: ["djs", "a"], data: big, at: 3 },
        { queryKey: ["djs", "b"], data: big, at: 2 },
        { queryKey: ["djs", "c"], data: "small $& text", at: 1 },
      ]),
    );
    expect(kept).toEqual([
      ["djs", "a"],
      ["djs", "c"],
    ]);
  });
});
