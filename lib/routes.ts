import type { Href } from "expo-router";

/**
 * Central source of truth for in-app routes. Use this instead of hardcoding
 * path strings in `Link`/`router.push`/`router.replace`/`Redirect` calls, so
 * a renamed or restructured route only needs to change here.
 */
export const ROUTES = {
  HOME: "/" as Href,
  SIGN_IN: "/(auth)/sign-in" as Href,
  SIGN_UP: "/(auth)/sign-up" as Href,
  // `email` prefills the form (e.g. coming from settings' "forgot your
  // current password?").
  FORGOT_PASSWORD: (opts?: { email?: string }): Href =>
    `/(auth)/forgot-password${opts?.email ? `?email=${encodeURIComponent(opts.email)}` : ""}` as Href,
  ONBOARDING: "/(auth)/onboarding" as Href,
  FEED: "/(tabs)/feed" as Href,
  BROWSE: "/(tabs)/browse" as Href,
  REVIEW: "/(tabs)/review" as Href,
  // The log tab, filled in from the night out a review belongs to (when
  // you were tagged in someone else's): its event, venue, date and lineup.
  REVIEW_FROM: (reviewId: string): Href => `/(tabs)/review?fromReview=${reviewId}` as Href,
  // The log tab with a blank night that has this DJ on the lineup.
  REVIEW_WITH_DJ: (djSlug: string): Href => `/(tabs)/review?withDj=${encodeURIComponent(djSlug)}` as Href,
  // The log tab, filled in from a check-in you haven't logged: its club and
  // the night's date.
  REVIEW_FROM_CHECK_IN: (venueId: string, checkedInAt: string): Href =>
    `/(tabs)/review?fromCheckInVenue=${venueId}&fromCheckInAt=${encodeURIComponent(checkedInAt)}` as Href,
  DISCOVER: "/(tabs)/discover" as Href,
  PROFILE: "/(tabs)/profile" as Href,
  SETTINGS: "/settings" as Href,
  PRIVACY: "/privacy" as Href,
  TERMS: "/terms" as Href,
  SUPPORT: "/support" as Href,
  NOTIFICATIONS: "/notifications" as Href,
  DJ: (slug: string): Href => `/dj/${slug}` as Href,
  // A named event ("Innervisions NY"), by slug.
  EVENT: (slug: string): Href => `/event/${slug}` as Href,
  VENUE: (id: string): Href => `/venue/${id}` as Href,
  // `justLogged` marks the landing right after creating the review, so the
  // page can prompt the author to share it. `tint` is the paper color of the
  // card it was opened from, so the detail card matches it.
  REVIEW_DETAIL: (id: string, opts?: { justLogged?: boolean; tint?: "light" | "outline" }): Href => {
    const params = [opts?.justLogged && "justLogged=1", opts?.tint && `tint=${opts.tint}`].filter(Boolean);
    return `/review/${id}${params.length ? `?${params.join("&")}` : ""}` as Href;
  },
  // Editing your own night: what you said, day or night, tracks, tags, friends.
  REVIEW_EDIT: (id: string): Href => `/review/${id}/edit` as Href,
  // Who liked a night.
  REVIEW_LIKES: (id: string): Href => `/review/${id}/likes` as Href,
  USER: (username: string): Href => `/user/${username}` as Href,
  // A curated list of nights and sets.
  LIST: (id: string): Href => `/list/${id}` as Href,
  USER_FOLLOWERS: (username: string): Href => `/user/${username}/followers` as Href,
  USER_FOLLOWING: (username: string): Href => `/user/${username}/following` as Href,
} as const;
