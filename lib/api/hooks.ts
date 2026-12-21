import {
  keepPreviousData,
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";

import { useCurrentUser } from "@/lib/auth";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

import { apiUrl, toApiError, useApi, unwrap } from "./client";
import { queryKeys } from "./queryKeys";
import type { Notification, UpdateSettingsInput, Review } from "./types";
import { track } from "@/lib/analytics";

// The review tab writes a freshly created review into this same cache entry
// (queryKeys.reviews.byUser), so keep the key and page size in one place.
export function useUserReviews(username: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.reviews.byUser(username ?? ""),
    queryFn: username
      ? () => unwrap(api.GET("/api/users/{username}/reviews", { params: { path: { username }, query: { limit: 20 } } }))
      : skipToken,
  });
}

// A user's check-ins with no night logged for them (empty unless you're
// them or their friend), from `since` (the oldest night loaded) when the
// profile has more nights than it loaded.
export function useUserCheckIns(username: string | undefined, since: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.checkIns(username ?? "", since),
    queryFn: username
      ? () =>
          unwrap(
            api.GET("/api/users/{username}/check-ins", {
              params: { path: { username }, query: since ? { since } : {} },
            }),
          )
      : skipToken,
    placeholderData: keepPreviousData,
  });
}

// A user's track posts (the tracks they love or have on repeat, posted on
// their own), from `since` (the oldest night loaded) when the profile has
// more nights than it loaded.
export function useUserTrackPosts(username: string | undefined, since: string | null) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.trackPosts(username ?? "", since),
    queryFn: username
      ? () =>
          unwrap(
            api.GET("/api/users/{username}/track-posts", {
              params: { path: { username }, query: since ? { since } : {} },
            }),
          )
      : skipToken,
    placeholderData: keepPreviousData,
  });
}

// Who the signed-in user has blocked (for the block/unblock toggles).
export function useBlockedUsers() {
  const { isSignedIn } = useCurrentUser();
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.blocks(),
    queryFn: () => unwrap(api.GET("/api/users/me/blocks")),
    enabled: !!isSignedIn,
  });
}

// Block or unblock a user. Blocking hides each of you from the other's feed,
// lists and comments and drops follows both ways, so everything refetches.
export function useSetBlocked(userId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (blocked: boolean) =>
      blocked
        ? unwrap(api.POST("/api/users/{userId}/block", { params: { path: { userId } } }))
        : unwrap(api.DELETE("/api/users/{userId}/block", { params: { path: { userId } } })),
    onSuccess: (_, blocked) => {
      // Blocking is tracked where it's done, with what led to it.
      if (!blocked) track("user_unblocked");
      return queryClient.invalidateQueries();
    },
  });
}

// How many popular rows a browse search shows before anything is typed.
const SUGGESTION_COUNT = 5;

interface SearchOptions {
  enabled?: boolean;
  // With an empty query, fetch the top few (most-reviewed / busiest /
  // most-followed) instead of staying idle.
  suggest?: boolean;
}

// Searches local DJs. Idle until `query` is non-empty (and `enabled`) unless
// `suggest`; keeps showing the previous results while the next keystroke's
// search loads.
export function useDjSearch(query: string, { enabled = true, suggest = false }: SearchOptions = {}) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.djs.search(query),
    queryFn: () =>
      unwrap(api.GET("/api/djs/search", { params: { query: query ? { q: query } : { limit: SUGGESTION_COUNT } } })),
    enabled: enabled && (suggest || !!query.length),
    placeholderData: keepPreviousData,
  });
}

/** Spotify's artists matching `query` (two letters or more): the log form's
 * lineup and Browse's DJ search. [] when Spotify's down. */
export function useSpotifyArtistSearch(query: string, enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.djs.spotifySearch(query),
    queryFn: () => unwrap(api.GET("/api/djs/spotify-search", { params: { query: { q: query } } })),
    enabled: enabled && query.length > 1,
  });
}

/** Opens a Spotify artist as a DJ: the one on Front Left, or one made from
 * Spotify's own data the first time anyone opens them. Resolves to the DJ. */
export function useDjFromSpotify() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (spotifyId: string) =>
      unwrap(api.POST("/api/djs/spotify/{spotifyId}", { params: { path: { spotifyId } } })),
    // They're in Front Left's own search from now on.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["djs", "search"] }),
  });
}

export function useVenueSearch(query: string, { enabled = true, suggest = false }: SearchOptions = {}) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.venues.search(query),
    queryFn: () =>
      unwrap(api.GET("/api/venues/search", { params: { query: query ? { q: query } : { limit: SUGGESTION_COUNT } } })),
    enabled: enabled && (suggest || !!query.length),
    placeholderData: keepPreviousData,
  });
}

// Events by name, most-reviewed first; an empty query lists them all (the
// browse index). Keeps the previous results while typing.
export function useEventSearch(query: string, enabled: boolean = true) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.events.list(query),
    queryFn: () => unwrap(api.GET("/api/events", { params: { query: query ? { q: query } : undefined } })),
    enabled,
    placeholderData: keepPreviousData,
  });
}

// Searches users by username/display name. Idle until `query` reaches
// `minLength` (and `enabled`) unless `suggest` and the query is empty; keeps
// the previous results while typing.
export function useUserSearch(
  query: string,
  { enabled = true, suggest = false, minLength = 1 }: SearchOptions & { minLength?: number } = {},
) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.search(query),
    queryFn: () =>
      unwrap(api.GET("/api/users/search", { params: { query: query ? { q: query } : { limit: SUGGESTION_COUNT } } })),
    enabled: enabled && (query.length >= minLength || (suggest && !query.length)),
    placeholderData: keepPreviousData,
  });
}

// A review's comments: the list under it, and the count beside its like
// button (the same query, so no extra fetch).
export function useReviewComments(reviewId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.reviews.comments(reviewId),
    queryFn: () => unwrap(api.GET("/api/reviews/{id}/comments", { params: { path: { id: reviewId } } })),
  });
}

export function useUserProfile(username: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.byUsername(username ?? ""),
    queryFn: username ? () => unwrap(api.GET("/api/users/{username}", { params: { path: { username } } })) : skipToken,
  });
}

export function useDjDetail(slug: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.djs.bySlug(slug ?? ""),
    queryFn: slug ? () => unwrap(api.GET("/api/djs/{slug}", { params: { path: { slug } } })) : skipToken,
  });
}

export function useEventDetail(slug: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.events.bySlug(slug ?? ""),
    queryFn: slug ? () => unwrap(api.GET("/api/events/{slug}", { params: { path: { slug } } })) : skipToken,
  });
}

export function useVenueDetail(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.venues.byId(id ?? ""),
    queryFn: id ? () => unwrap(api.GET("/api/venues/{id}", { params: { path: { id } } })) : skipToken,
  });
}

// Shared by the profile header's counts row (DJ count) and StatsSummary.
export function useUserStats(username: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.stats(username ?? ""),
    queryFn: username
      ? () => unwrap(api.GET("/api/users/{username}/stats", { params: { path: { username } } }))
      : skipToken,
  });
}

export function useFavoriteReviews(username: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.favorites(username ?? ""),
    queryFn: username
      ? () => unwrap(api.GET("/api/users/{username}/favorites", { params: { path: { username } } }))
      : skipToken,
  });
}

export function useFeed(enabled: boolean = true) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: queryKeys.feed.activity(),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      unwrap(api.GET("/api/feed", { params: { query: { cursor: pageParam, limit: 20 } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

export function usePopularFeed(enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.feed.popular(),
    queryFn: () => unwrap(api.GET("/api/feed/popular", { params: { query: { limit: 20 } } })),
    enabled,
  });
}

// Every notification type this build can show, sent with the list and the
// unread count so the server leaves out any it can't: builds up to 1.2.2
// crashed on a type they didn't know. A Record, so a type added to the API
// fails to compile here until the notifications screen shows it.
const SHOWN_NOTIFICATION_TYPES: Record<Notification["type"], true> = {
  follow: true,
  like: true,
  comment: true,
  comment_like: true,
  tag: true,
  id_suggested: true,
  id_accepted: true,
  here_too: true,
};
export const NOTIFICATION_TYPES = Object.keys(SHOWN_NOTIFICATION_TYPES).join(",");

// The unread badge on the notifications bell (feed header on phones, the
// web navbar on desktop). Polled, and refreshed when a push arrives
// (lib/push.ts) or the list is opened.
export function useUnreadNotificationCount() {
  const api = useApi();
  const { isSignedIn } = useCurrentUser();
  const { data } = useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: () =>
      unwrap(api.GET("/api/notifications/unread-count", { params: { query: { types: NOTIFICATION_TYPES } } })),
    enabled: !!isSignedIn,
    refetchInterval: 60_000,
  });
  return isSignedIn ? (data?.count ?? 0) : 0;
}

// A user's lists: on their profile, and (with `reviewId`, marking which have
// that night) the review page's add-to-list sheet.
export function useUserLists(username: string | undefined, reviewId?: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.lists.byUser(username ?? "", reviewId),
    queryFn: username
      ? () =>
          unwrap(
            api.GET("/api/users/{username}/lists", {
              params: { path: { username }, query: reviewId ? { reviewId } : {} },
            }),
          )
      : skipToken,
  });
}

/** Uploads a recording (a local file `uri`, M4A) as the clip of an
 * unidentified track on the caller's own night, resolving to the night as
 * it now is. A raw upload, which openapi-fetch's JSON bodies don't cover. */
export function useUploadTrackClip() {
  const { getToken } = useAuth();
  return async (trackId: string, uri: string, durationMs: number): Promise<Review> => {
    const audio = await (await fetch(uri)).blob();
    const token = await getToken();
    const response = await fetch(apiUrl(`/api/tracks/${trackId}/clip`), {
      method: "PUT",
      headers: {
        "Content-Type": "audio/mp4",
        "X-Clip-Duration-Ms": String(Math.round(durationMs)),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: audio,
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) throw toApiError(response, body);
    // The spec types this response (PUT /api/tracks/{id}/clip), but not
    // through openapi-fetch, so it's read as what that path returns.
    return body as Review;
  };
}

// The caller's own settings (Settings screen, and the root layout's "What's
// new" check). Pass false to wait until someone is signed in and set up.
export function useSettings(ready = true) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.users.settings(),
    queryFn: ready ? () => unwrap(api.GET("/api/users/me/settings")) : skipToken,
  });
}

export function useUpdateSettings() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) => unwrap(api.PATCH("/api/users/me/settings", { body: input })),
    onSuccess: (saved, input) => {
      // Which switches moved, and to what; never anything typed.
      for (const [setting, on] of Object.entries(input)) {
        if (typeof on === "boolean") track("settings_changed", { setting, on });
      }
      queryClient.setQueryData(queryKeys.users.settings(), saved);
    },
  });
}

// Whether a username is free for you to take (your own counts as free),
// checked once typing pauses. Pass "" to skip the check (an invalid or
// unchanged username). `result` is only ever about `username` as it is now,
// never a check of what was typed before.
export function useUsernameCheck(username: string) {
  const api = useApi();
  const checking = useDebouncedValue(username, 400);
  const check = useQuery({
    queryKey: queryKeys.users.usernameCheck(checking),
    queryFn: checking
      ? () => unwrap(api.GET("/api/users/username-check", { params: { query: { username: checking } } }))
      : skipToken,
    staleTime: 30_000,
  });
  const result = username && check.data?.username === username ? check.data : undefined;
  return { result, free: !!result?.valid && result.available };
}
