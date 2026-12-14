package queries

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"beatboxd/server/internal/db"
)

// A venue is either linked to a Google Places place (google_place_id set,
// unique) or was typed in by hand (no place id, unique by lower(name)).
// Reviews point at one via reviews.venue_id.

const venueCols = "id, name, city, address, google_place_id, latitude, longitude, created_by_user_id, created_at"

func scanVenue(row pgx.Row) (*db.Venue, error) {
	var v db.Venue
	err := row.Scan(&v.ID, &v.Name, &v.City, &v.Address, &v.GooglePlaceID, &v.Latitude, &v.Longitude, &v.CreatedByUserID, &v.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &v, nil
}

type VenueSummary struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	City          *string `json:"city" extensions:"x-nullable"`
	Address       *string `json:"address" extensions:"x-nullable"`
	GooglePlaceID *string `json:"googlePlaceId" extensions:"x-nullable"`
	// ReviewCount is how many nights out people have logged there.
	ReviewCount int64 `json:"reviewCount"`
	// YourVisits is how many times the signed-in caller has been: nights
	// they logged there, plus check-ins with no night logged for them (so
	// checking in and logging the same night counts once). Over 0 means
	// it's in their passport. Only set by the endpoints that personalize
	// (venue search and a venue's page) when someone is signed in.
	YourVisits *int `json:"yourVisits,omitempty"`
}

const venueSummarySelect = `
	SELECT v.id, v.name, v.city, v.address, v.google_place_id, COUNT(r.id) AS review_count
	FROM venues v
	LEFT JOIN reviews r ON r.venue_id = v.id`

func scanVenueSummary(row pgx.Row) (*VenueSummary, error) {
	var v VenueSummary
	if err := row.Scan(&v.ID, &v.Name, &v.City, &v.Address, &v.GooglePlaceID, &v.ReviewCount); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return &v, nil
}

// SearchVenues matches saved venues by name, busiest first; an empty query
// returns the busiest venues overall.
func SearchVenues(ctx context.Context, q DBTX, query string, limit int) ([]VenueSummary, error) {
	rows, err := q.Query(ctx, venueSummarySelect+`
		WHERE $1 = '' OR v.name ILIKE '%' || $1 || '%'
		GROUP BY v.id
		ORDER BY review_count DESC, v.name
		LIMIT $2`, query, limit)
	return collect(rows, err, rowsOf(scanVenueSummary))
}

// VenueVisits returns how many times userID has been to each of venueIDs
// (see VenueSummary.YourVisits), leaving out venues they haven't been to.
func VenueVisits(ctx context.Context, q DBTX, userID string, venueIDs []string) (map[string]int, error) {
	rows, err := q.Query(ctx, `
		WITH visits AS (
			SELECT venue_id FROM reviews WHERE user_id = $1 AND venue_id = ANY($2)
			UNION ALL
			SELECT c.venue_id FROM check_ins c WHERE c.user_id = $1 AND c.venue_id = ANY($2) AND `+unloggedCheckInCond+`
		)
		SELECT venue_id, COUNT(*)::int FROM visits GROUP BY venue_id`, userID, venueIDs)
	counts, err := collect(rows, err, func(row pgx.CollectableRow) (struct {
		id string
		n  int
	}, error) {
		var v struct {
			id string
			n  int
		}
		err := row.Scan(&v.id, &v.n)
		return v, err
	})
	if err != nil {
		return nil, err
	}
	out := make(map[string]int, len(counts))
	for _, c := range counts {
		out[c.id] = c.n
	}
	return out, nil
}

func GetVenueSummary(ctx context.Context, q DBTX, id string) (*VenueSummary, error) {
	return scanVenueSummary(q.QueryRow(ctx, venueSummarySelect+`
		WHERE v.id = $1
		GROUP BY v.id`, id))
}

func GetVenueByID(ctx context.Context, q DBTX, id string) (*db.Venue, error) {
	return scanVenue(q.QueryRow(ctx, "SELECT "+venueCols+" FROM venues WHERE id = $1", id))
}

func GetVenueByPlaceID(ctx context.Context, q DBTX, placeID string) (*db.Venue, error) {
	return scanVenue(q.QueryRow(ctx, "SELECT "+venueCols+" FROM venues WHERE google_place_id = $1", placeID))
}

type CreatePlaceVenueParams struct {
	GooglePlaceID   string
	Name            string
	City            *string
	Address         *string
	Latitude        *float64
	Longitude       *float64
	CreatedByUserID string
}

// UpsertPlaceVenue creates the venue for a Google place, or returns the
// existing one if another request linked the same place first.
func UpsertPlaceVenue(ctx context.Context, q DBTX, p CreatePlaceVenueParams) (*db.Venue, error) {
	return scanVenue(q.QueryRow(ctx, `
		INSERT INTO venues (name, city, address, google_place_id, latitude, longitude, created_by_user_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (google_place_id) WHERE google_place_id IS NOT NULL
		DO UPDATE SET google_place_id = venues.google_place_id
		RETURNING `+venueCols,
		p.Name, p.City, p.Address, p.GooglePlaceID, p.Latitude, p.Longitude, p.CreatedByUserID))
}

// UpsertUnlinkedVenue finds or creates a hand-typed venue (no Google place),
// matched case-insensitively by name.
func UpsertUnlinkedVenue(ctx context.Context, q DBTX, name string, city *string, createdByUserID string) (*db.Venue, error) {
	return scanVenue(q.QueryRow(ctx, `
		INSERT INTO venues (name, city, created_by_user_id)
		VALUES ($1, $2, $3)
		ON CONFLICT (lower(name)) WHERE google_place_id IS NULL
		DO UPDATE SET city = COALESCE(venues.city, EXCLUDED.city)
		RETURNING `+venueCols, name, city, createdByUserID))
}

// VenueEvent is a named event logged at a venue, with how many nights there.
type VenueEvent struct {
	Event       db.Event `json:"event"`
	ReviewCount int64    `json:"reviewCount"`
}

// ListVenueEvents returns the events people have logged at a venue, most
// logged first.
func ListVenueEvents(ctx context.Context, q DBTX, venueID string) ([]VenueEvent, error) {
	rows, err := q.Query(ctx, `
		SELECT e.id, e.name, e.slug, e.image_url, e.created_by_user_id, e.created_at, COUNT(r.id) AS review_count
		FROM reviews r
		JOIN events e ON e.id = r.event_id
		WHERE r.venue_id = $1
		GROUP BY e.id
		ORDER BY review_count DESC, MAX(r.seen_at) DESC`, venueID)
	return collect(rows, err, func(row pgx.CollectableRow) (VenueEvent, error) {
		var v VenueEvent
		e := &v.Event
		err := row.Scan(&e.ID, &e.Name, &e.Slug, &e.ImageURL, &e.CreatedByUserID, &e.CreatedAt, &v.ReviewCount)
		return v, err
	})
}

// GetVenueSummaryByName finds a saved venue by exact (case-insensitive)
// name, the busiest one if several share it.
func GetVenueSummaryByName(ctx context.Context, q DBTX, name string) (*VenueSummary, error) {
	return scanVenueSummary(q.QueryRow(ctx, venueSummarySelect+`
		WHERE lower(v.name) = lower($1)
		GROUP BY v.id
		ORDER BY review_count DESC
		LIMIT 1`, name))
}

// GetVenueSummaryByPlaceID is the saved venue linked to a Google place.
func GetVenueSummaryByPlaceID(ctx context.Context, q DBTX, placeID string) (*VenueSummary, error) {
	return scanVenueSummary(q.QueryRow(ctx, venueSummarySelect+`
		WHERE v.google_place_id = $1
		GROUP BY v.id`, placeID))
}
