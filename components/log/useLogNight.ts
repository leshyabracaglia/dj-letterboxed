import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useApi, unwrap } from "@/lib/api/client";
import { useUploadTrackClip } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { CreateDjInput, CreateReviewInput, Dj, Paginated, Review } from "@/lib/api/types";
import { track } from "@/lib/analytics";
import { success } from "@/lib/haptics";
import { noteNightLogged } from "@/lib/ratePrompt";
import { useCurrentUser } from "@/lib/auth";
import { showAlert } from "@/lib/dialog";
import { parseDateInputValue } from "@/lib/format";
import {
  type DraftLineupEntry,
  type EventPick,
  loggedTracks,
  type LogSource,
  nightLoggedProps,
  type ReviewDraft,
  type VenuePick,
} from "./draft";

type WhereAndWhen = Omit<CreateReviewInput, "reviewText" | "lineup" | "tracks" | "tags" | "taggedUserIds">;

// The event part of the POST /reviews body: an existing event, one to
// create by name, or none.
function eventFields(pick: EventPick | undefined): Pick<CreateReviewInput, "eventId" | "eventName"> {
  if (pick?.type === "existing") return { eventId: pick.event.id };
  if (pick?.type === "new") return { eventName: pick.name };
  return {};
}

// The venue part: a saved venue, a Google place to save, or a typed name.
function venueFields(
  pick: VenuePick,
): Pick<CreateReviewInput, "venueId" | "placeId" | "placeSessionToken" | "venue" | "city"> {
  if (pick.type === "existing") return { venueId: pick.venue.id };
  if (pick.type === "place") return { placeId: pick.place.placeId, placeSessionToken: pick.sessionToken };
  return { venue: pick.name, city: pick.city || undefined };
}

// The POST /reviews body's where and when, from a draft draftProblem passed.
function whereAndWhen(draft: ReviewDraft): WhereAndWhen {
  const seenAt = parseDateInputValue(draft.seenAt)!;
  // Midday local time, so the stored instant reads back as the same
  // calendar day in any time zone (UTC midnight shows as the day before
  // across the Americas).
  seenAt.setHours(12);
  return {
    ...eventFields(draft.eventPick),
    ...venueFields(draft.venuePick!),
    seenAt: seenAt.toISOString(),
    isDay: draft.isDay,
    isNight: draft.isNight,
    raEventId: draft.raEventId,
  };
}

/** Saves a checked draft (see draftProblem) as a review: new artists first,
 * then the night, its lineup and DJ reviews in one POST /reviews, then seeds
 * and refreshes every cache it shows up in. Resolves to the review's id. */
export function useLogNight() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { me } = useCurrentUser();

  const createDj = useMutation({
    mutationFn: (input: CreateDjInput) => unwrap(api.POST("/api/djs", { body: input })),
  });
  const uploadClip = useUploadTrackClip();
  const createReview = useMutation({
    mutationFn: (input: CreateReviewInput) => unwrap(api.POST("/api/reviews", { body: input })),
  });

  const logNight = async (
    draft: ReviewDraft,
    caught: DraftLineupEntry[],
    {
      sourceReviewId,
      source,
      onDjSaved,
    }: {
      // The night it was filled in from, which stops prompting you to log it.
      sourceReviewId?: string;
      // Where this log started, for analytics.
      source?: LogSource;
      // A new artist was saved: swap it into the lineup, so a retry after a
      // failed log doesn't create it twice.
      onDjSaved: (key: string, dj: Dj) => void;
    },
  ) => {
    if (!me) throw new Error("Must be logged in to create a review");

    const djsByKey = new Map<string, Dj>();
    for (const entry of caught) {
      if (entry.pick.type === "existing") {
        djsByKey.set(entry.key, entry.pick.dj);
        continue;
      }
      const dj = await createDj.mutateAsync(entry.pick.input);
      djsByKey.set(entry.key, dj);
      onDjSaved(entry.key, dj);
    }
    const djFor = (entry: DraftLineupEntry) => djsByKey.get(entry.key)!;

    const tracks = loggedTracks(draft.tracks, caught, (e) => djFor(e).id);
    // The response is the whole post, as the feed and profiles show it.
    let post = await createReview.mutateAsync({
      ...whereAndWhen(draft),
      reviewText: draft.reviewText.trim() || undefined,
      lineup: caught.map((e) => ({
        djId: djFor(e).id,
        reviewText: e.reviewText.trim() || undefined,
      })),
      tracks: tracks.map(({ input }) => input),
      tags: draft.tags,
      taggedUserIds: draft.taggedUsers.map((u) => u.id),
    });

    // Recordings of IDs go up once their tracks exist (the saved tracks come
    // back in the order they were sent). A failed one doesn't undo the
    // night: it can be recorded again from the night's page.
    let clipFailed = false;
    for (const [i, { track }] of tracks.entries()) {
      const saved = post.tracks[i];
      if (!track.clip || !saved || saved.title) continue;
      try {
        post = await uploadClip(saved.id, track.clip.uri, track.clip.durationMs);
      } catch {
        clipFailed = true;
      }
    }
    track("night_logged", {
      ...nightLoggedProps(draft, caught, source),
      djs: post.lineup.length,
      tracks: post.tracks.length,
      fromTag: !!sourceReviewId,
      verified: !!post.verified,
    });
    void noteNightLogged();
    success();
    if (clipFailed) {
      showAlert("A clip didn't upload", "Your night's logged. You can record the clip again from its page.");
    }

    const reviewsKey = queryKeys.reviews.byUser(me.username);
    // Profiles list newest-seen first, so slot it in by seenAt rather than
    // at the top (a night seen last month belongs below last week's).
    queryClient.setQueryData<Paginated<Review>>(reviewsKey, (old) => ({
      items: [post, ...(old?.items ?? [])].sort((a, b) => new Date(b.seenAt).getTime() - new Date(a.seenAt).getTime()),
      nextCursor: old?.nextCursor ?? null,
    }));
    queryClient.setQueryData<Review>(queryKeys.reviews.byId(post.id), post);

    const stale = [
      reviewsKey,
      queryKeys.users.stats(me.username),
      queryKeys.users.seenDjs(me.username),
      // How many more nights their sound needs.
      queryKeys.users.sound(me.username),
      ...post.lineup.map(({ dj }) => queryKeys.djs.bySlug(dj.slug)),
      ...(post.event ? [queryKeys.events.bySlug(post.event.slug)] : []),
      ...(post.venueId ? [queryKeys.venues.byId(post.venueId)] : []),
      ["venues", "search"],
      ["events", "list"],
      queryKeys.feed.activity(),
      queryKeys.feed.popular(),
      ["tags"],
      ...(sourceReviewId ? [queryKeys.reviews.byId(sourceReviewId)] : []),
      queryKeys.notifications.list(),
    ];
    for (const queryKey of stale) queryClient.invalidateQueries({ queryKey });

    return post.id;
  };

  return { logNight, pending: createDj.isPending || createReview.isPending };
}
