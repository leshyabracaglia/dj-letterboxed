import type { TrackMatch } from "@/lib/api/types";
import { aDj } from "@/test/fixtures";

import {
  draftFromCheckIn,
  draftProblem,
  type DraftLineupEntry,
  type DraftTrack,
  emptyDraft,
  startOfTonight,
  loggedTracks,
  nightLoggedProps,
  type ReviewDraft,
  trackInputCount,
  trackInputs,
} from "./draft";

function aDraft(overrides: Partial<ReviewDraft> = {}): ReviewDraft {
  return {
    ...emptyDraft(),
    seenAt: "2026-09-14",
    venuePick: { type: "typed", name: "Basement", city: "New York" },
    ...overrides,
  };
}

describe("draftProblem", () => {
  it("passes a complete draft, with nothing written", () => expect(draftProblem(aDraft())).toBeUndefined());

  it("flags a missing venue on the poster rather than with a message", () => {
    expect(draftProblem(aDraft({ venuePick: undefined }))).toEqual({ code: "venue", field: "venue" });
  });

  it("refuses a night that hasn't happened yet", () => {
    expect(draftProblem(aDraft({ seenAt: "2999-01-01" }))?.message).toMatch(/hasn't happened/);
  });

  it("needs day, night or both", () => {
    expect(draftProblem(aDraft({ isDay: false, isNight: false }))?.message).toBe("Pick day, night, or both");
  });
});

describe("trackInputs", () => {
  const dixon: DraftLineupEntry = {
    key: "dj-dixon",
    pick: { type: "existing", dj: aDj({ name: "Dixon" }) },
    reviewText: "",
    reviewing: false,
    caught: true,
  };
  const djIdFor = (entry: DraftLineupEntry) => (entry.pick.type === "existing" ? entry.pick.dj.id : "");
  const blank: DraftTrack = { key: "t", title: "", artist: "", note: "" };
  const rej: TrackMatch = {
    source: "spotify",
    externalId: "3rYAvF4f1aTbQ5hrIpcCPk",
    url: "https://open.spotify.com/track/3rYAvF4f1aTbQ5hrIpcCPk",
    title: "Rej",
    artist: "Âme",
    artworkUrl: null,
  };

  it("sends a found track with its DJ's id and the note", () => {
    const [input] = trackInputs([{ ...blank, djKey: dixon.key, match: rej, note: " Huge " }], [dixon], djIdFor);
    expect(input).toMatchObject({ djId: "dj-dixon", source: "spotify", externalId: rej.externalId, note: "Huge" });
    expect(input.artworkUrl).toBeUndefined();
  });

  it("sends a typed-in track, or an ID with just a note, from the night", () => {
    expect(trackInputs([{ ...blank, title: "Edit", artist: "Someone" }], [], djIdFor)).toEqual([
      { djId: undefined, source: "manual", title: "Edit", artist: "Someone", note: undefined },
    ]);
    expect(trackInputs([{ ...blank, artist: "Ignored", note: "Sax at 3am" }], [], djIdFor)).toEqual([
      { djId: undefined, source: "manual", title: undefined, artist: undefined, note: "Sax at 3am" },
    ]);
  });

  it("leaves out empty tracks and those of a DJ no longer caught", () => {
    expect(trackInputs([blank, { ...blank, djKey: "dj-gone", match: rej }], [dixon], djIdFor)).toEqual([]);
    expect(trackInputCount([blank, { ...blank, djKey: "dj-gone" }, { ...blank, djKey: dixon.key }], [dixon])).toBe(2);
  });

  it("keeps each logged track with the draft it came from, in order, recording and all", () => {
    const clip = { uri: "file:///clip.m4a", durationMs: 6000 };
    const id = { ...blank, key: "id", djKey: dixon.key, note: "Strings at 4am", clip };
    const logged = loggedTracks(
      [{ ...blank, key: "empty" }, { ...blank, key: "rej", match: rej }, id],
      [dixon],
      djIdFor,
    );
    expect(logged.map(({ track }) => track.key)).toEqual(["rej", "id"]);
    expect(logged[1].track.clip).toBe(clip);
    expect(logged[1].input).toEqual({
      djId: "dj-dixon",
      source: "manual",
      title: undefined,
      artist: undefined,
      note: "Strings at 4am",
    });
  });
});

describe("draftFromCheckIn", () => {
  const venue = {
    id: "v1",
    name: "Good Room",
    city: "Brooklyn, NY",
    address: null,
    googlePlaceId: null,
    reviewCount: 0,
  };

  it("is the same night for an evening check-in", () => {
    const draft = draftFromCheckIn(venue, new Date(2026, 9, 3, 23, 30));
    expect(draft.seenAt).toBe("2026-10-03");
    expect(draft.venuePick).toEqual({ type: "existing", venue });
  });

  it("is the night before for a check-in in the small hours", () => {
    expect(draftFromCheckIn(venue, new Date(2026, 9, 4, 2, 30)).seenAt).toBe("2026-10-03");
  });
});

describe("startOfTonight", () => {
  it("is still the night before until 6am", () => {
    expect(startOfTonight(new Date(2026, 10, 28, 1, 55))).toEqual(new Date(2026, 10, 27));
    expect(startOfTonight(new Date(2026, 10, 28, 5, 59))).toEqual(new Date(2026, 10, 27));
  });

  it("is today from 6am", () => {
    expect(startOfTonight(new Date(2026, 10, 28, 6, 0))).toEqual(new Date(2026, 10, 28));
    expect(startOfTonight(new Date(2026, 10, 28, 23, 30))).toEqual(new Date(2026, 10, 28));
  });

  it("rolls back across a month", () => {
    expect(startOfTonight(new Date(2026, 11, 1, 3, 0))).toEqual(new Date(2026, 10, 30));
  });
});

describe("nightLoggedProps", () => {
  const entry = (reviewText: string): DraftLineupEntry => ({
    key: reviewText || "quiet",
    pick: { type: "existing", dj: aDj() },
    reviewText,
    reviewing: false,
    caught: true,
  });

  it("counts what was filled in, never the text itself", () => {
    const props = nightLoggedProps(
      aDraft({ reviewText: "  so good  ", tags: ["packed", "groovy"], isDay: true, isNight: true }),
      [entry("great closing set"), entry("   ")],
      "ra",
    );
    expect(props).toEqual({
      source: "ra",
      wroteNight: true,
      setsWritten: 1,
      tags: 2,
      friendsTagged: 0,
      dayNight: "both",
    });
  });

  it("says when nothing was written and the source isn't known", () => {
    const props = nightLoggedProps(aDraft({ reviewText: " ", isDay: true, isNight: false }), [], undefined);
    expect(props).toMatchObject({ source: "unknown", wroteNight: false, setsWritten: 0, dayNight: "day" });
  });
});
