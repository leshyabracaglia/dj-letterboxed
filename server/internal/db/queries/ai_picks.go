package queries

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"beatboxd/server/internal/domain"
)

// GetAIPicks returns someone's saved weekend picks for an area, and whether
// there were any saved (an empty list saved means the picks were made and
// nothing fit).
func GetAIPicks(ctx context.Context, q DBTX, userID string, weekend time.Time, areaID string) ([]domain.AIPickNight, bool, error) {
	var raw []byte
	err := q.QueryRow(ctx, `SELECT picks FROM ai_picks WHERE user_id = $1 AND weekend = $2 AND area_id = $3`,
		userID, weekend, areaID).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	var picks []domain.AIPickNight
	if err := json.Unmarshal(raw, &picks); err != nil {
		return nil, false, err
	}
	return picks, true, nil
}

func SaveAIPicks(ctx context.Context, q DBTX, userID string, weekend time.Time, areaID string, picks []domain.AIPickNight) error {
	raw, err := json.Marshal(picks)
	if err != nil {
		return err
	}
	_, err = q.Exec(ctx, `
		INSERT INTO ai_picks (user_id, weekend, area_id, picks) VALUES ($1, $2, $3, $4)
		ON CONFLICT (user_id, weekend, area_id) DO UPDATE SET picks = EXCLUDED.picks, created_at = now()`,
		userID, weekend, areaID, raw)
	return err
}

// GetNightsForAI returns someone's latest logged nights with everything they
// wrote about them, newest first, for the weekend picks.
func GetNightsForAI(ctx context.Context, q DBTX, userID string, limit int) ([]domain.AINight, error) {
	rows, err := q.Query(ctx, `
		SELECT r.seen_at, COALESCE(e.name, ''), COALESCE(r.venue, ''), r.is_day, r.is_night,
			COALESCE(r.review_text, ''),
			COALESCE((
				SELECT json_agg(json_build_object('dj', d.name, 'text', COALESCE(rl.review_text, '')) ORDER BY d.name)
				FROM review_lineup rl JOIN djs d ON d.id = rl.dj_id
				WHERE rl.review_id = r.id
			), '[]'),
			COALESCE((
				SELECT json_agg(t.name ORDER BY t.name)
				FROM review_tag_links l JOIN tags t ON t.id = l.tag_id
				WHERE l.review_id = r.id
			), '[]'),
			COALESCE((
				SELECT json_agg(concat_ws(' - ', rt.artist, rt.title) ORDER BY rt.position)
				FROM review_tracks rt
				WHERE rt.review_id = r.id AND rt.title IS NOT NULL
			), '[]')
		FROM reviews r
		LEFT JOIN events e ON e.id = r.event_id
		WHERE r.user_id = $1
		ORDER BY r.seen_at DESC
		LIMIT $2`, userID, limit)
	return collect(rows, err, func(row pgx.CollectableRow) (domain.AINight, error) {
		var n domain.AINight
		var seenAt time.Time
		var isDay, isNight bool
		var sets, tags, tracks []byte
		if err := row.Scan(&seenAt, &n.Event, &n.Venue, &isDay, &isNight, &n.Text, &sets, &tags, &tracks); err != nil {
			return n, err
		}
		n.Date = seenAt.Format(time.DateOnly)
		n.When = domain.DayNight(isDay, isNight)
		if err := json.Unmarshal(sets, &n.Sets); err != nil {
			return n, err
		}
		if err := json.Unmarshal(tags, &n.Tags); err != nil {
			return n, err
		}
		return n, json.Unmarshal(tracks, &n.Tracks)
	})
}

// HasLoggedNight says whether someone has logged any night at all.
func HasLoggedNight(ctx context.Context, q DBTX, userID string) (bool, error) {
	var has bool
	err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reviews WHERE user_id = $1)`, userID).Scan(&has)
	return has, err
}
