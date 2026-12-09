import { aDj } from "@/test/fixtures";

import { emptyDraft, type DraftLineupEntry } from "./draft";
import { parseSavedDraft, serializeDraft } from "./savedDrafts";

const saved = (data: string) => ({ id: "d1", data, createdAt: "", updatedAt: "2026-12-07T10:00:00Z" });

describe("saved drafts", () => {
  it("reads back what was saved", () => {
    const lineup: DraftLineupEntry[] = [
      {
        key: "k",
        pick: { type: "existing", dj: aDj({ name: "Dixon" }) },
        reviewText: "",
        reviewing: false,
        caught: true,
      },
    ];
    const draft = {
      ...emptyDraft(),
      reviewText: "Lights up at 6am",
      venuePick: { type: "typed", name: "Fold", city: "" },
    } as const;
    const parsed = parseSavedDraft(
      saved(serializeDraft({ draft, lineup, source: "ra", filledFrom: "Resident Advisor" })),
    );
    expect(parsed).toEqual({
      id: "d1",
      updatedAt: "2026-12-07T10:00:00Z",
      draft,
      lineup,
      source: "ra",
      filledFrom: "Resident Advisor",
    });
  });

  it("fills in fields an older draft lacks", () => {
    const parsed = parseSavedDraft(saved(JSON.stringify({ version: 1, draft: { reviewText: "hi" }, lineup: [] })));
    expect(parsed?.draft).toMatchObject({ reviewText: "hi", tracks: [], tags: [], taggedUsers: [] });
  });

  it("skips what it can't open", () => {
    expect(parseSavedDraft(saved("not json"))).toBeUndefined();
    expect(parseSavedDraft(saved(JSON.stringify({ version: 2, draft: {}, lineup: [] })))).toBeUndefined();
    expect(parseSavedDraft(saved(JSON.stringify({ version: 1, draft: [], lineup: [] })))).toBeUndefined();
    expect(parseSavedDraft(saved("[]"))).toBeUndefined();
  });
});
