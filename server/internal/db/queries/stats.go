package queries

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/domain"
)

// ProfileCounts are the numbers on a user's profile header.
type ProfileCounts struct {
	// Nights is how many nights out (reviews) they've logged.
	Nights    int64
	Followers int64
	Following int64
}

func GetProfileCounts(ctx context.Context, q DBTX, userID string) (*ProfileCounts, error) {
	var c ProfileCounts
	err := q.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM reviews WHERE user_id = $1),
			(SELECT COUNT(*) FROM follows WHERE following_id = $1),
			(SELECT COUNT(*) FROM follows WHERE follower_id = $1)`, userID).
		Scan(&c.Nights, &c.Followers, &c.Following)
	if err != nil {
		return nil, err
	}
	return &c, nil
}

type UserTotals struct {
	Nights    int64
	UniqueDjs int64
}

func GetUserTotals(ctx context.Context, q DBTX, userID string) (*UserTotals, error) {
	var t UserTotals
	// DJs seen are everyone on their nights' lineups, written about or not.
	err := q.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM reviews WHERE user_id = $1),
			(SELECT COUNT(DISTINCT rl.dj_id) FROM reviews r JOIN review_lineup rl ON rl.review_id = r.id WHERE r.user_id = $1)`,
		userID).Scan(&t.Nights, &t.UniqueDjs)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

type TopDj struct {
	Dj        db.Dj `json:"dj"`
	TimesSeen int64 `json:"timesSeen"`
}

// GetTopDjsForUser returns the 4 DJs userID has seen the most (on the lineup
// of their nights), like GetRecentDjsForUser.
func GetTopDjsForUser(ctx context.Context, q DBTX, userID string) ([]TopDj, error) {
	rows, err := q.Query(ctx, `
		SELECT d.id, d.name, d.slug, d.bio, d.genres, d.image_url, d.spotify_id, d.created_by_user_id, d.created_at, d.updated_at, COUNT(*) AS times_seen
		FROM reviews r
		JOIN review_lineup rl ON rl.review_id = r.id
		JOIN djs d ON d.id = rl.dj_id
		WHERE r.user_id = $1
		GROUP BY d.id
		ORDER BY times_seen DESC, MAX(r.seen_at) DESC, MAX(r.created_at) DESC, d.name
		LIMIT 4`, userID)
	return collect(rows, err, func(row pgx.CollectableRow) (TopDj, error) {
		var t TopDj
		err := row.Scan(&t.Dj.ID, &t.Dj.Name, &t.Dj.Slug, &t.Dj.Bio, &t.Dj.Genres, &t.Dj.ImageURL, &t.Dj.SpotifyID, &t.Dj.CreatedByUserID, &t.Dj.CreatedAt, &t.Dj.UpdatedAt, &t.TimesSeen)
		return t, err
	})
}

type RecentDj struct {
	Dj         db.Dj     `json:"dj"`
	LastSeenAt time.Time `json:"lastSeenAt"`
}

// GetRecentDjsForUser returns the last 4 DJs userID saw (on the lineup of
// any of their nights), most recent night first.
func GetRecentDjsForUser(ctx context.Context, q DBTX, userID string) ([]RecentDj, error) {
	rows, err := q.Query(ctx, `
		SELECT d.id, d.name, d.slug, d.bio, d.genres, d.image_url, d.spotify_id, d.created_by_user_id, d.created_at, d.updated_at, MAX(r.seen_at) AS last_seen_at
		FROM reviews r
		JOIN review_lineup rl ON rl.review_id = r.id
		JOIN djs d ON d.id = rl.dj_id
		WHERE r.user_id = $1
		GROUP BY d.id
		ORDER BY last_seen_at DESC, MAX(r.created_at) DESC, d.name
		LIMIT 4`, userID)
	return collect(rows, err, func(row pgx.CollectableRow) (RecentDj, error) {
		var t RecentDj
		err := row.Scan(&t.Dj.ID, &t.Dj.Name, &t.Dj.Slug, &t.Dj.Bio, &t.Dj.Genres, &t.Dj.ImageURL, &t.Dj.SpotifyID, &t.Dj.CreatedByUserID, &t.Dj.CreatedAt, &t.Dj.UpdatedAt, &t.LastSeenAt)
		return t, err
	})
}

// SeenDj is a DJ someone has seen: on how many of their nights, and when last.
type SeenDj struct {
	Dj         db.Dj     `json:"dj"`
	TimesSeen  int64     `json:"timesSeen"`
	LastSeenAt time.Time `json:"lastSeenAt"`
}

// GetSeenDjsForUser returns every DJ on the lineup of any of userID's
// nights, in GetRecentDjsForUser's order.
func GetSeenDjsForUser(ctx context.Context, q DBTX, userID string) ([]SeenDj, error) {
	rows, err := q.Query(ctx, `
		SELECT d.id, d.name, d.slug, d.bio, d.genres, d.image_url, d.spotify_id, d.created_by_user_id, d.created_at, d.updated_at,
			COUNT(*) AS times_seen, MAX(r.seen_at) AS last_seen_at
		FROM reviews r
		JOIN review_lineup rl ON rl.review_id = r.id
		JOIN djs d ON d.id = rl.dj_id
		WHERE r.user_id = $1
		GROUP BY d.id
		ORDER BY last_seen_at DESC, MAX(r.created_at) DESC, d.name`, userID)
	return collect(rows, err, func(row pgx.CollectableRow) (SeenDj, error) {
		var t SeenDj
		err := row.Scan(&t.Dj.ID, &t.Dj.Name, &t.Dj.Slug, &t.Dj.Bio, &t.Dj.Genres, &t.Dj.ImageURL, &t.Dj.SpotifyID, &t.Dj.CreatedByUserID, &t.Dj.CreatedAt, &t.Dj.UpdatedAt, &t.TimesSeen, &t.LastSeenAt)
		return t, err
	})
}

// PassportStamp is a venue someone has been to, for the passport on their
// profile: one they logged a night at (Nights counts them) or only checked
// in at (Nights 0).
type PassportStamp struct {
	VenueID      string    `json:"venueId"`
	Name         string    `json:"name"`
	City         *string   `json:"city" extensions:"x-nullable"`
	Nights       int64     `json:"nights"`
	FirstVisitAt time.Time `json:"firstVisitAt"`
}

// GetPassportForUser returns every venue userID has logged a night at or
// checked in at, in the order they first went.
func GetPassportForUser(ctx context.Context, q DBTX, userID string) ([]PassportStamp, error) {
	rows, err := q.Query(ctx, `
		WITH visits AS (
			SELECT venue_id, seen_at AS at, 1 AS night FROM reviews WHERE user_id = $1 AND venue_id IS NOT NULL
			UNION ALL
			SELECT venue_id, created_at, 0 FROM check_ins WHERE user_id = $1
		)
		SELECT v.id, v.name, v.city, SUM(visits.night)::bigint, MIN(visits.at)
		FROM visits
		JOIN venues v ON v.id = visits.venue_id
		GROUP BY v.id
		ORDER BY MIN(visits.at), v.name`, userID)
	return collect(rows, err, pgx.RowToStructByPos[PassportStamp])
}

// SetFavoriteVenues replaces userID's favorite venues with venueIDs, #1
// first. Callers check there are at most 3, with no duplicates, all places
// userID has been to.
func SetFavoriteVenues(ctx context.Context, q DBTX, userID string, venueIDs []string) error {
	if _, err := q.Exec(ctx, "DELETE FROM favorite_venues WHERE user_id = $1", userID); err != nil {
		return err
	}
	_, err := q.Exec(ctx, `
		INSERT INTO favorite_venues (user_id, venue_id, position)
		SELECT $1, venue_id, position FROM unnest($2::uuid[]) WITH ORDINALITY AS f(venue_id, position)`,
		userID, venueIDs)
	return err
}

// GetFavoriteVenueIDs returns userID's favorite venues' ids, #1 first.
func GetFavoriteVenueIDs(ctx context.Context, q DBTX, userID string) ([]string, error) {
	rows, err := q.Query(ctx, "SELECT venue_id FROM favorite_venues WHERE user_id = $1 ORDER BY position", userID)
	return collect(rows, err, pgx.RowTo[string])
}

// GetTasteForUser is what Discover ranks upcoming nights by: the DJs
// userID has seen (how many nights, and on how many they wrote about the
// set or highlighted its tracks), the venues they've been to (nights
// logged plus check-ins), and the DJs their friends saw in the last year.
func GetTasteForUser(ctx context.Context, q DBTX, userID string) (domain.Taste, error) {
	var taste domain.Taste
	rows, err := q.Query(ctx, `
		SELECT d.name, COUNT(*)::int,
			COUNT(*) FILTER (WHERE NULLIF(btrim(rl.review_text), '') IS NOT NULL
				OR EXISTS (SELECT 1 FROM review_tracks rt WHERE rt.review_id = rl.review_id AND rt.dj_id = rl.dj_id))::int
		FROM reviews r
		JOIN review_lineup rl ON rl.review_id = r.id
		JOIN djs d ON d.id = rl.dj_id
		WHERE r.user_id = $1
		GROUP BY d.id`, userID)
	taste.Djs, err = collect(rows, err, func(row pgx.CollectableRow) (domain.TasteDj, error) {
		var d domain.TasteDj
		err := row.Scan(&d.Name, &d.Nights, &d.Wrote)
		return d, err
	})
	if err != nil {
		return taste, err
	}

	// A visit is a night: one logged there, or a check-in with no logged
	// night covering it. Checking in and then logging the same night is one
	// visit, not two.
	rows, err = q.Query(ctx, `
		WITH visits AS (
			SELECT venue_id FROM reviews WHERE user_id = $1 AND venue_id IS NOT NULL
			UNION ALL
			SELECT c.venue_id FROM check_ins c WHERE c.user_id = $1 AND `+unloggedCheckInCond+`
		)
		SELECT v.name, COUNT(*)::int
		FROM visits JOIN venues v ON v.id = visits.venue_id
		GROUP BY v.id`, userID)
	taste.Venues, err = collect(rows, err, func(row pgx.CollectableRow) (domain.TasteVenue, error) {
		var v domain.TasteVenue
		err := row.Scan(&v.Name, &v.Visits)
		return v, err
	})
	if err != nil {
		return taste, err
	}

	rows, err = q.Query(ctx, `
		SELECT DISTINCT d.name, u.username
		FROM users u
		JOIN reviews r ON r.user_id = u.id AND r.seen_at >= now() - interval '1 year'
		JOIN review_lineup rl ON rl.review_id = r.id
		JOIN djs d ON d.id = rl.dj_id
		WHERE u.id <> $1 AND `+mutualFollowCond("$1::uuid", "u.id")+`
		ORDER BY u.username`, userID)
	taste.FriendDjs, err = collect(rows, err, func(row pgx.CollectableRow) (domain.FriendDj, error) {
		var f domain.FriendDj
		err := row.Scan(&f.Name, &f.Username)
		return f, err
	})
	return taste, err
}
