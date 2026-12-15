package queries

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"beatboxd/server/internal/db"
)

// TrackPost is a track someone posted on its own (not on a night): one they
// love or have had on repeat, with a note on why.
type TrackPost struct {
	ID         string    `json:"id"`
	CreatedAt  time.Time `json:"createdAt"`
	User       db.User   `json:"user"`
	Source     string    `json:"source"`
	ExternalID *string   `json:"externalId" extensions:"x-nullable"`
	URL        *string   `json:"url" extensions:"x-nullable"`
	Title      string    `json:"title"`
	Artist     *string   `json:"artist" extensions:"x-nullable"`
	ArtworkURL *string   `json:"artworkUrl" extensions:"x-nullable"`
	Note       *string   `json:"note" extensions:"x-nullable"`
}

// TrackPostInput is a track to post; see TrackPost.
type TrackPostInput struct {
	Source     string
	ExternalID *string
	URL        *string
	Title      string
	Artist     *string
	ArtworkURL *string
	Note       *string
}

const trackPostCols = `p.id, p.created_at, ` + qualifiedUserCols + `, p.source, p.external_id, p.url, p.title, p.artist, p.artwork_url, p.note`

func scanTrackPost(row pgx.Row) (TrackPost, error) {
	var p TrackPost
	u := &p.User
	err := row.Scan(&p.ID, &p.CreatedAt, &u.ID, &u.ClerkID, &u.Username, &u.DisplayName, &u.Bio, &u.AvatarURL,
		&u.CreatedAt, &u.UpdatedAt, &u.City, &p.Source, &p.ExternalID, &p.URL, &p.Title, &p.Artist, &p.ArtworkURL, &p.Note)
	return p, err
}

// CreateTrackPost saves userID's track post and returns it.
func CreateTrackPost(ctx context.Context, q DBTX, userID string, in TrackPostInput) (*TrackPost, error) {
	var id string
	if err := q.QueryRow(ctx, `
		INSERT INTO track_posts (user_id, source, external_id, url, title, artist, artwork_url, note)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id`,
		userID, in.Source, in.ExternalID, in.URL, in.Title, in.Artist, in.ArtworkURL, in.Note).Scan(&id); err != nil {
		return nil, err
	}
	return GetTrackPost(ctx, q, id)
}

// GetTrackPost returns one track post, or ErrNotFound.
func GetTrackPost(ctx context.Context, q DBTX, id string) (*TrackPost, error) {
	p, err := scanTrackPost(q.QueryRow(ctx, `
		SELECT `+trackPostCols+`
		FROM track_posts p JOIN users u ON u.id = p.user_id
		WHERE p.id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &p, nil
}

// DeleteTrackPost deletes userID's track post, or returns ErrNotFound if
// they have none by that id.
func DeleteTrackPost(ctx context.Context, q DBTX, id, userID string) error {
	tag, err := q.Exec(ctx, "DELETE FROM track_posts WHERE id = $1 AND user_id = $2", id, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ListTrackPosts returns the track posts by userIDs, newest first: those
// since `since` when it's set, else the latest `limit`.
func ListTrackPosts(ctx context.Context, q DBTX, userIDs []string, since *time.Time, limit int) ([]TrackPost, error) {
	rows, err := q.Query(ctx, `
		SELECT `+trackPostCols+`
		FROM track_posts p JOIN users u ON u.id = p.user_id
		WHERE p.user_id = ANY($1) AND ($2::timestamptz IS NULL OR p.created_at >= $2)
		ORDER BY p.created_at DESC
		LIMIT $3`, userIDs, since, limit)
	return collect(rows, err, func(row pgx.CollectableRow) (TrackPost, error) { return scanTrackPost(row) })
}
