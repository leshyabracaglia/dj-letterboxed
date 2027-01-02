// Stable react-query key factories, so every query and cache write on the
// same data agrees on its key. Infinite queries use the base (no-cursor) key; react-query tracks pages
// internally via pageParam.
export const queryKeys = {
  appVersion: () => ["app-version"] as const,
  // The device's current place (lib/location), not an API call.
  location: () => ["location"] as const,
  djs: {
    search: (q: string) => ["djs", "search", q] as const,
    popular: () => ["djs", "popular"] as const,
    bySlug: (slug: string) => ["djs", "slug", slug] as const,
    summary: (slug: string) => ["djs", "slug", slug, "summary"] as const,
    gigs: (slug: string) => ["djs", "slug", slug, "gigs"] as const,
    spotifySearch: (q: string) => ["djs", "spotify-search", q] as const,
  },
  events: {
    list: (q: string) => ["events", "list", q] as const,
    bySlug: (slug: string) => ["events", "slug", slug] as const,
  },
  venues: {
    search: (q: string) => ["venues", "search", q] as const,
    byId: (id: string) => ["venues", id] as const,
    photos: (id: string) => ["venues", id, "photos"] as const,
    placesSearch: (q: string) => ["venues", "places-search", q] as const,
  },
  ra: {
    areas: (q: string) => ["ra", "areas", q] as const,
    // `where` is the query's area params: an areaId, or where the caller is
    // (none = the area of their latest log).
    events: (where: Record<string, string | number | undefined>, from: string, to: string) =>
      ["ra", "events", where, from, to] as const,
    // The same, searched for `q` over every night listed (not just the busiest).
    search: (where: Record<string, string | number | undefined>, from: string, to: string, q: string) =>
      ["ra", "search", where, from, to, q] as const,
    match: (eventId: string) => ["ra", "match", eventId] as const,
    // Upcoming nights from `from` (the caller's today), ranked for them.
    discover: (where: Record<string, string | number | undefined>, from: string) =>
      ["ra", "discover", where, from] as const,
    // This weekend's AI picks for the caller, from `from` (their today).
    aiPicksAll: () => ["ra", "ai-picks"] as const,
    aiPicks: (where: Record<string, string | number | undefined>, from: string) =>
      ["ra", "ai-picks", where, from] as const,
  },
  tags: {
    list: (q: string) => ["tags", q] as const,
  },
  lists: {
    // `reviewId` asks whether that night is on each (the add-to-list sheet).
    byUser: (username: string, reviewId?: string) => ["lists", "user", username, reviewId ?? null] as const,
    byId: (id: string) => ["lists", id] as const,
  },
  tracks: {
    search: (q: string) => ["tracks", "search", q] as const,
    resolve: (url: string) => ["tracks", "resolve", url] as const,
  },
  users: {
    me: () => ["users", "me"] as const,
    blocks: () => ["users", "me", "blocks"] as const,
    settings: () => ["users", "me", "settings"] as const,
    search: (q: string) => ["users", "search", q] as const,
    suggested: () => ["users", "me", "suggested"] as const,
    byUsername: (username: string) => ["users", username] as const,
    stats: (username: string) => ["users", username, "stats"] as const,
    seenDjs: (username: string) => ["users", username, "djs"] as const,
    followers: (userId: string) => ["users", userId, "followers"] as const,
    following: (userId: string) => ["users", userId, "following"] as const,
    favorites: (username: string) => ["users", username, "favorites"] as const,
    checkIns: (username: string, since: string | null) => ["users", username, "check-ins", since] as const,
    trackPosts: (username: string, since: string | null) => ["users", username, "track-posts", since] as const,
    sound: (username: string) => ["users", username, "sound"] as const,
    usernameCheck: (username: string) => ["users", "username-check", username] as const,
  },
  follows: {
    isFollowing: (userId: string) => ["follows", "is-following", userId] as const,
  },
  // The caller's unfinished nights (components/log/savedDrafts).
  reviewDrafts: {
    list: () => ["reviewDrafts"] as const,
  },
  reviews: {
    byId: (id: string) => ["reviews", id] as const,
    byUser: (username: string) => ["reviews", "user", username] as const,
    comments: (reviewId: string) => ["reviews", reviewId, "comments"] as const,
    likes: (reviewId: string) => ["reviews", reviewId, "likes"] as const,
  },
  feed: {
    activity: () => ["feed"] as const,
    popular: () => ["feed", "popular"] as const,
    checkIns: (since: string | null) => ["feed", "check-ins", since] as const,
    trackPosts: (since: string | null) => ["feed", "track-posts", since] as const,
  },
  notifications: {
    all: () => ["notifications"] as const,
    list: () => ["notifications", "list"] as const,
    unreadCount: () => ["notifications", "unread-count"] as const,
  },
};
