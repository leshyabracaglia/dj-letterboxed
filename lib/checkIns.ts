import type { CheckInPost, Review, TrackPost } from "@/lib/api/types";

/** A list of nights with check-ins and track posts slotted in by date: a
 * review keeps its `index` among the reviews (it picks the card's paper). */
export type NightListItem =
  | { kind: "review"; review: Review; index: number }
  | { kind: "checkIn"; checkIn: CheckInPost }
  | { kind: "trackPost"; trackPost: TrackPost };

type Extra = Exclude<NightListItem, { kind: "review" }>;

function extraDate(item: Extra): number {
  return new Date(item.kind === "checkIn" ? item.checkIn.createdAt : item.trackPost.createdAt).getTime();
}

/** Slots `checkIns` and `trackPosts` (each newest first) into `reviews`
 * (newest first by `dateOf`). */
export function withCheckIns(
  reviews: Review[],
  checkIns: CheckInPost[],
  dateOf: (review: Review) => string,
  trackPosts: TrackPost[] = [],
): NightListItem[] {
  const extras: Extra[] = [
    ...checkIns.map((checkIn) => ({ kind: "checkIn" as const, checkIn })),
    ...trackPosts.map((trackPost) => ({ kind: "trackPost" as const, trackPost })),
  ].sort((a, b) => extraDate(b) - extraDate(a));
  const items: NightListItem[] = [];
  let c = 0;
  reviews.forEach((review, index) => {
    const at = new Date(dateOf(review)).getTime();
    while (c < extras.length && extraDate(extras[c]) > at) items.push(extras[c++]);
    items.push({ kind: "review", review, index });
  });
  while (c < extras.length) items.push(extras[c++]);
  return items;
}

// The profile loads one page of nights (by night, newest first): while
// there could be more, only check-ins and track posts since its oldest
// night slot in.
const PROFILE_PAGE = 20;
export function checkInsSince(page: { items: Review[] } | undefined): string | null {
  if (!page || page.items.length < PROFILE_PAGE) return null;
  return page.items.at(-1)?.seenAt ?? null;
}

export function nightListKey(item: NightListItem): string {
  switch (item.kind) {
    case "review":
      return item.review.id;
    case "checkIn":
      return `check-in-${item.checkIn.id}`;
    case "trackPost":
      return `track-post-${item.trackPost.id}`;
  }
}
