package httpapi

import (
	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
)

// ReviewDTO is a night out as the app shows it: the review, who posted it,
// its event (nil for a night with no event name), its lineup - the DJs seen,
// alphabetically, with any DJ reviews - the tracks they highlighted, its tags
// and tagged friends, and its likes and comments.
type ReviewDTO struct {
	db.Review
	User   *db.User         `json:"user,omitempty"`
	Event  *db.Event        `json:"event" extensions:"x-nullable"`
	Lineup []db.LineupEntry `json:"lineup"`
	// Tracks they highlighted, in order: each from a DJ on the lineup
	// (djId) or from the night as a whole (djId null).
	Tracks       []db.ReviewTrack `json:"tracks"`
	TaggedUsers  []db.User        `json:"taggedUsers"`
	Tags         []string         `json:"tags"`
	LikeCount    int64            `json:"likeCount"`
	CommentCount int64            `json:"commentCount"`
	IsLikedByMe  bool             `json:"isLikedByMe"`
	IsPopular    *bool            `json:"isPopular,omitempty"`
	// On a review's own page, when the caller is tagged in it: whether
	// they've logged the night themselves (the page prompts them to if not).
	ViewerLoggedNight *bool `json:"viewerLoggedNight,omitempty"`
}

// nextSeenAtCursor builds the opaque cursor for a seenAt-ordered,
// limit-sized page: present only when the page came back full, since
// that's the only case where there might be more rows.
func nextSeenAtCursor(reviews []db.Review, limit int) *string {
	if len(reviews) != limit {
		return nil
	}
	s := reviews[len(reviews)-1].SeenAt.Format(rfc3339)
	return &s
}

// Named response types: every handler returns a named struct, never a
// map[string]any, so swag/openapi-typescript can introspect field names and
// types instead of emitting an opaque {}.

type PaginatedReviews struct {
	Items      []ReviewDTO `json:"items"`
	NextCursor *string     `json:"nextCursor" extensions:"x-nullable"`
}

type DjDetailResponse struct {
	Dj db.Dj `json:"dj"`
	// TimesSeen is how many nights logged have them on the lineup.
	TimesSeen int64 `json:"timesSeen"`
	// ReviewCount is how many of those say something about their set.
	ReviewCount int64 `json:"reviewCount"`
	// TopTracks are the tracks people highlighted from their sets, most
	// picked first.
	TopTracks []queries.TopTrack `json:"topTracks"`
	// Portrait is how people describe them, from what they've logged.
	Portrait      queries.DjPortrait `json:"portrait"`
	RecentReviews []ReviewDTO        `json:"recentReviews"`
}

type EventDetailResponse struct {
	Event         queries.EventSummary `json:"event"`
	Djs           []queries.EventDj    `json:"djs"`
	Venues        []queries.EventVenue `json:"venues"`
	RecentReviews []ReviewDTO          `json:"recentReviews"`
}

type VenueDetailResponse struct {
	Venue         queries.VenueSummary `json:"venue"`
	Events        []queries.VenueEvent `json:"events"`
	RecentReviews []ReviewDTO          `json:"recentReviews"`
	// Who's been here by checking in: everyone counted, the caller's
	// friends named.
	CheckIns queries.VenueCheckIns `json:"checkIns"`
}

type UserProfileResponse struct {
	User db.User `json:"user"`
	// ReviewCount is how many nights out they've logged.
	ReviewCount    int64 `json:"reviewCount"`
	FollowerCount  int64 `json:"followerCount"`
	FollowingCount int64 `json:"followingCount"`
}

type UserStatsResponse struct {
	// TotalReviews is how many nights out they've logged.
	TotalReviews int64              `json:"totalReviews"`
	UniqueDjs    int64              `json:"uniqueDjs"`
	TopDjs       []queries.TopDj    `json:"topDjs"`
	RecentDjs    []queries.RecentDj `json:"recentDjs"`
	// Passport is every venue they've been to (logged a night at or checked
	// in at), first visit first.
	Passport []queries.PassportStamp `json:"passport"`
	// FavoriteVenues are the ones they pinned, #1 first (at most 3).
	FavoriteVenues []queries.PassportStamp `json:"favoriteVenues"`
}

type SeenDjsResponse struct {
	// Items is every DJ they've seen, most recently seen first.
	Items []queries.SeenDj `json:"items"`
}

type FavoriteVenuesResponse struct {
	Items []queries.PassportStamp `json:"items"`
}

type FeedResponse struct {
	Items          []ReviewDTO `json:"items"`
	NextCursor     *string     `json:"nextCursor" extensions:"x-nullable"`
	FollowingCount int         `json:"followingCount"`
}

type PopularResponse struct {
	Items []ReviewDTO `json:"items"`
}

type SuccessResponse struct {
	Success bool `json:"success"`
}

type FollowingStatusResponse struct {
	Following bool `json:"following"`
}

type FavoriteReviewsResponse struct {
	Items []ReviewDTO `json:"items"`
}
