import { expect, test, type Locator, type Page } from "@playwright/test";

// Fixture data from server/cmd/seed/main.go — Dixon has three reviews: alice's
// and bob's from their nights at Innervisions New York (Knockdown Center),
// and bob's from Dixon All Night Long at Nowadays. bob also logged the
// Innervisions day party - same event, same day, during the day.
const DIXON_REVIEWS = {
  aliceKnockdown: "Absolutely electric set, the buildup into the last hour in the Main Hall was insane.",
  bobKnockdown: "Dixon closing the Main Hall was pure tension and release, if a bit long.",
  bobNowadays: "Seven hours of Dixon at Nowadays, never once lost the room.",
};

// The web stack keeps earlier screens mounted (just hidden), so text from a
// previous page can still match; only look at what's on screen.
const shown = (locator: Locator) => locator.filter({ visible: true }).first();
const text = (page: Page, value: string) => shown(page.getByText(value, { exact: true }));
const link = (page: Page, name: string) => shown(page.getByRole("link", { name, exact: true }));
// A "Recent logs" row on a DJ page: a link naming the night and who logged it.
const logRow = (page: Page, night: string, username: string) =>
  shown(
    page
      .getByRole("link")
      .filter({ hasText: night })
      .filter({ hasText: `@${username}` }),
  );

test("DJ page lists every log of that DJ", async ({ page }) => {
  await page.goto("/dj/dixon");

  await expect(text(page, "Dixon")).toBeVisible();
  await expect(page.getByRole("img", { name: "Seen 3 times" })).toBeVisible();
  await expect(logRow(page, "Innervisions New York", "alice")).toBeVisible();
  await expect(logRow(page, "Innervisions New York", "bob")).toBeVisible();
  await expect(logRow(page, "Dixon All Night Long", "bob")).toBeVisible();
  await expect(shown(page.getByText("No logs yet for this DJ."))).toHaveCount(0);
});

test("a review shows on its DJ, event and venue pages", async ({ page }) => {
  await page.goto("/dj/dixon");

  // DJ page -> the review
  await logRow(page, "Dixon All Night Long", "bob").click();
  await expect(page).toHaveURL(/\/review\//);
  await expect(text(page, DIXON_REVIEWS.bobNowadays)).toBeVisible();

  // review -> its event, which lists the review
  await link(page, "Dixon All Night Long").click();
  await expect(page).toHaveURL(/\/event\/dixon-all-night-long$/);
  await expect(text(page, DIXON_REVIEWS.bobNowadays)).toBeVisible();
  const eventUrl = page.url();

  // event -> a venue it's been at, which lists the night among its recent ones
  await shown(page.getByRole("link", { name: /^Nowadays · / })).click();
  await expect(page).toHaveURL(/\/venue\//);
  await expect(text(page, DIXON_REVIEWS.bobNowadays)).toBeVisible();

  // back to the event
  await page.goto(eventUrl);
  await expect(text(page, DIXON_REVIEWS.bobNowadays)).toBeVisible();

  // the DJs people saw there -> DJ page, with the review on it
  await text(page, "Dixon").click();
  await expect(page).toHaveURL(/\/dj\/dixon$/);
  await expect(text(page, DIXON_REVIEWS.bobNowadays)).toBeVisible();
});

test("an event page collects every night of it", async ({ page }) => {
  await page.goto("/dj/dixon");

  await logRow(page, "Innervisions New York", "bob").click();
  await expect(page).toHaveURL(/\/review\//);
  await expect(text(page, DIXON_REVIEWS.bobKnockdown)).toBeVisible();

  await link(page, "Innervisions New York").click();
  await expect(page).toHaveURL(/\/event\/innervisions-new-york$/);
  // Both Dixon reviews and alice's whole-night review from the night, plus
  // bob's from the day party - all one event.
  await expect(text(page, DIXON_REVIEWS.aliceKnockdown)).toBeVisible();
  await expect(text(page, DIXON_REVIEWS.bobKnockdown)).toBeVisible();
  await expect(
    text(page, "Day into night at Knockdown is the best format in the city. Sound in the Main Hall was dialed."),
  ).toBeVisible();
  await expect(
    text(page, "The Ruins in the sun with this lineup back to back. Lines were long but worth it."),
  ).toBeVisible();
  await expect(text(page, DIXON_REVIEWS.bobNowadays)).toHaveCount(0);
});

test("a log is verified only when its reviewer checked in at the venue", async ({ page }) => {
  await page.goto("/event/rush-kettama");

  // carla checked in at Good Room that night; dev went too but didn't.
  const card = (body: string) => shown(page.getByRole("link").filter({ hasText: body }));
  const checkedIn = card("Two hours of breaks and big piano house. Good Room's back room was a sauna.");
  const notCheckedIn = card("Too many edits of the same three tracks.");
  await expect(checkedIn).toBeVisible();
  await expect(notCheckedIn).toBeVisible();
  await expect(checkedIn.getByTestId("verified-mark")).toBeVisible();
  await expect(notCheckedIn.getByTestId("verified-mark")).toHaveCount(0);
});

test("a profile's passport stamps every club they've logged a night at", async ({ page }) => {
  await page.goto("/user/carla");

  // (Her pinned favorite clubs aren't shown: SHOW_FAVORITE_VENUES is off.)
  // The passport shows her newest two clubs; See all has the rest.
  await expect(shown(page.getByRole("link", { name: "Good Room: 1 night" }))).toBeVisible();
  await shown(page.getByRole("button", { name: "See all", exact: true })).click();
  await expect(shown(page.getByRole("link", { name: "Nowadays: 1 night" }))).toBeVisible();
  await expect(shown(page.getByRole("link", { name: "fabric: checked in" }))).toBeVisible();
  // By city: a page of stamps for each.
  await shown(page.getByRole("tab", { name: "By city" })).click();
  await expect(text(page, "London")).toBeVisible();
  await expect(shown(page.getByRole("link", { name: "fabric: checked in" }))).toBeVisible();
});

test("a profile's See all lists every DJ they've seen", async ({ page }) => {
  await page.goto("/user/carla");

  // Six DJs: the profile shows the four most recent, the sheet all of them.
  const seeAll = shown(page.getByRole("button", { name: "See all DJs" }));
  await expect(seeAll).toBeVisible();
  await expect(shown(page.getByRole("link", { name: /^Peggy Gou/ }))).toHaveCount(0);
  await seeAll.click();
  await expect(text(page, "6 DJs")).toBeVisible();
  await shown(page.getByRole("link", { name: /^Peggy Gou/ })).click();
  await expect(page).toHaveURL(/\/dj\/peggy-gou$/);
});

test("a DJ page collects the tracks people loved from their sets", async ({ page }) => {
  await page.goto("/dj/dixon");

  // Rej was picked on three nights (from Spotify, Apple Music and Shazam):
  // it counts once, at the top.
  await expect(text(page, "Tracks people loved")).toBeVisible();
  await expect(shown(page.getByLabel("Picked on 3 nights"))).toBeVisible();
  await expect(text(page, "Rej")).toBeVisible();
  // The portrait: where he's seen most, from everyone's logs.
  await expect(text(page, "Seen most at")).toBeVisible();
  await expect(text(page, "How people describe their nights")).toBeVisible();
  // An unidentified track isn't a top track.
  await expect(shown(page.getByText("Anyone?", { exact: false }))).toHaveCount(0);
});

test("a night shows who liked it, and its comment button asks you to sign in", async ({ page }) => {
  await page.goto("/event/floating-points-all-night-long-twelve-hour-marathon-edition");
  await shown(page.getByRole("link").filter({ hasText: "Got there at two in the afternoon" })).click();

  await shown(page.getByRole("button", { name: /^Write a comment/ })).click();
  await expect(text(page, "The passport")).toBeVisible();
  await page.goto(page.url());

  await shown(page.getByRole("link", { name: /^Liked by \d+ people$/ })).click();
  await expect(page).toHaveURL(/\/review\/[^/]+\/likes$/);
  for (const username of ["alice", "carla", "deep_house_dev_420"]) {
    await expect(shown(page.getByRole("link").filter({ hasText: `@${username}` }))).toBeVisible();
  }
});

test("an ID on a night shows who named it, and what people think an open one is", async ({ page }) => {
  // bob's marathon night: dev named the acid track he closed on.
  await page.goto("/event/floating-points-all-night-long-twelve-hour-marathon-edition");
  await shown(page.getByRole("link").filter({ hasText: "Got there at two in the afternoon" })).click();
  await expect(shown(page.getByText("ID'd by @deep_house_dev_420", { exact: false }))).toBeVisible();

  // bob's Innervisions night: an open ID with two suggestions.
  await page.goto("/dj/dixon");
  await logRow(page, "Innervisions New York", "bob").click();
  await expect(text(page, "@alice thinks it's")).toBeVisible();
  await expect(text(page, "@carla thinks it's")).toBeVisible();
  await expect(text(page, "Sueño Latino")).toBeVisible();
  // bob recorded it: anyone can play the clip, and report it.
  await expect(shown(page.getByRole("button", { name: "Play the clip" }))).toBeVisible();
  await expect(text(page, "Report clip")).toBeVisible();
});

test("a profile's lists open to their nights and sets, with notes", async ({ page }) => {
  await page.goto("/user/bob");
  await shown(page.getByRole("link").filter({ hasText: "Best closing sets of 2026" })).click();

  await expect(text(page, "by @bob")).toBeVisible();
  await expect(text(page, "1. Floating Points's set")).toBeVisible();
  await expect(text(page, "3. The whole night")).toBeVisible();
  await expect(shown(page.getByText("Acid techno at sunrise after twelve hours", { exact: false }))).toBeVisible();
});

test("a profile shows the tracks they've posted on their own, between nights", async ({ page }) => {
  await page.goto("/user/alice");

  await expect(text(page, "@alice has had this on repeat")).toBeVisible();
  await expect(text(page, "Show Me Love")).toBeVisible();
  await expect(shown(page.getByText("Found it digging after the Honey Dijon night", { exact: false }))).toBeVisible();
});

test("a DJ page sums up how people describe their sets, and a profile shows its sound", async ({ page }) => {
  // Both written by AI (in the seed, saved as if they had been).
  await page.goto("/dj/dixon");
  await expect(text(page, "How people describe their sets")).toBeVisible();
  await expect(
    shown(page.getByText("long, patient builds that pay off in the last hour", { exact: false })),
  ).toBeVisible();

  await page.goto("/user/bob");
  await expect(text(page, "@bob's sound")).toBeVisible();
  await expect(text(page, "Long nights, big rooms")).toBeVisible();
});
