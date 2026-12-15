package queries

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"beatboxd/server/internal/domain"
)

// DjWritingCount is how much people have written about a DJ's sets: the
// write-ups, and how many different people wrote them.
type DjWritingCount struct {
	Sets    int
	Writers int
}

// CountDjWriting counts the set write-ups on djID's nights.
func CountDjWriting(ctx context.Context, q DBTX, djID string) (DjWritingCount, error) {
	var c DjWritingCount
	err := q.QueryRow(ctx, `
		SELECT COUNT(*), COUNT(DISTINCT r.user_id)
		FROM review_lineup rl JOIN reviews r ON r.id = rl.review_id
		WHERE rl.dj_id = $1 AND rl.review_text IS NOT NULL`, djID).Scan(&c.Sets, &c.Writers)
	return c, err
}

// GetDjWritingForAI returns what people wrote about djID's sets, newest
// first (the night's own text too when the DJ was its whole lineup), and
// the identified tracks people highlighted from their sets.
func GetDjWritingForAI(ctx context.Context, q DBTX, djID string, limit int) ([]domain.AIDjSet, []string, error) {
	rows, err := q.Query(ctx, `
		SELECT r.seen_at, COALESCE(r.venue, ''), rl.review_text,
			CASE WHEN (SELECT COUNT(*) FROM review_lineup o WHERE o.review_id = r.id) = 1
				THEN COALESCE(r.review_text, '') ELSE '' END,
			COALESCE((
				SELECT json_agg(t.name ORDER BY t.name)
				FROM review_tag_links l JOIN tags t ON t.id = l.tag_id
				WHERE l.review_id = r.id
			), '[]')
		FROM review_lineup rl JOIN reviews r ON r.id = rl.review_id
		WHERE rl.dj_id = $1 AND rl.review_text IS NOT NULL
		ORDER BY r.seen_at DESC, r.created_at DESC
		LIMIT $2`, djID, limit)
	sets, err := collect(rows, err, func(row pgx.CollectableRow) (domain.AIDjSet, error) {
		var s domain.AIDjSet
		var seenAt time.Time
		var tags []byte
		if err := row.Scan(&seenAt, &s.Venue, &s.SetText, &s.NightText, &tags); err != nil {
			return s, err
		}
		s.Date = seenAt.Format(time.DateOnly)
		return s, json.Unmarshal(tags, &s.Tags)
	})
	if err != nil {
		return nil, nil, err
	}
	rows, err = q.Query(ctx, `
		SELECT concat_ws(' - ', t.artist, t.title)
		FROM review_tracks t
		WHERE t.dj_id = $1 AND t.title IS NOT NULL
		GROUP BY lower(concat_ws(' - ', t.artist, t.title)), concat_ws(' - ', t.artist, t.title)
		ORDER BY COUNT(*) DESC, MAX(t.created_at) DESC
		LIMIT 12`, djID)
	tracks, err := collect(rows, err, pgx.RowTo[string])
	return sets, tracks, err
}

// DjSummary is a DJ's saved "how people describe" summary.
type DjSummary struct {
	Summary   string
	SetsRead  int
	CreatedAt time.Time
}

// GetDjSummary returns djID's saved summary, or nil.
func GetDjSummary(ctx context.Context, q DBTX, djID string) (*DjSummary, error) {
	var s DjSummary
	err := q.QueryRow(ctx, `SELECT summary, sets_read, created_at FROM ai_dj_summaries WHERE dj_id = $1`, djID).
		Scan(&s.Summary, &s.SetsRead, &s.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

// SaveDjSummary keeps djID's summary, made from setsRead write-ups. An
// empty summary is kept too (there wasn't enough to say), so it isn't asked
// for again until more writing comes in.
func SaveDjSummary(ctx context.Context, q DBTX, djID, summary string, setsRead int) error {
	_, err := q.Exec(ctx, `
		INSERT INTO ai_dj_summaries (dj_id, summary, sets_read) VALUES ($1, $2, $3)
		ON CONFLICT (dj_id) DO UPDATE SET summary = EXCLUDED.summary, sets_read = EXCLUDED.sets_read, created_at = now()`,
		djID, summary, setsRead)
	return err
}

// Sound is someone's saved sound.
type Sound struct {
	Headline  string    `json:"headline"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"createdAt"`
}

// GetSound returns userID's sound, or nil.
func GetSound(ctx context.Context, q DBTX, userID string) (*Sound, error) {
	var s Sound
	err := q.QueryRow(ctx, `SELECT headline, body, created_at FROM ai_sounds WHERE user_id = $1`, userID).
		Scan(&s.Headline, &s.Body, &s.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

func SaveSound(ctx context.Context, q DBTX, userID string, s domain.AISound) error {
	_, err := q.Exec(ctx, `
		INSERT INTO ai_sounds (user_id, headline, body) VALUES ($1, $2, $3)
		ON CONFLICT (user_id) DO UPDATE SET headline = EXCLUDED.headline, body = EXCLUDED.body, created_at = now()`,
		userID, s.Headline, s.Body)
	return err
}

func DeleteSound(ctx context.Context, q DBTX, userID string) error {
	_, err := q.Exec(ctx, `DELETE FROM ai_sounds WHERE user_id = $1`, userID)
	return err
}

// CountLoggedNights counts the nights userID has logged.
func CountLoggedNights(ctx context.Context, q DBTX, userID string) (int, error) {
	var n int
	err := q.QueryRow(ctx, `SELECT COUNT(*) FROM reviews WHERE user_id = $1`, userID).Scan(&n)
	return n, err
}

// GetTrackPostsForAI returns userID's latest track posts, as the sound reads
// them.
func GetTrackPostsForAI(ctx context.Context, q DBTX, userID string, limit int) ([]domain.AITrack, error) {
	rows, err := q.Query(ctx, `
		SELECT concat_ws(' - ', artist, title), COALESCE(note, '')
		FROM track_posts WHERE user_id = $1
		ORDER BY created_at DESC LIMIT $2`, userID, limit)
	return collect(rows, err, pgx.RowToStructByPos[domain.AITrack])
}
