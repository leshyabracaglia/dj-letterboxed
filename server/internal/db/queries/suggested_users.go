package queries

import (
	"context"

	"beatboxd/server/internal/db"
)

// SuggestedUser is someone followed by people the caller follows: friends
// of friends, to grow the caller's network.
type SuggestedUser struct {
	User db.User `json:"user"`
	// How many people the caller follows also follow them.
	FollowedByCount int `json:"followedByCount"`
	// Up to two of those people, most-followed first, to name on the card
	// ("Followed by @a and @b").
	FollowedBy []string `json:"followedBy"`
}

// SuggestedUsers lists people followed by people userID follows, most shared
// connections first (ties go to whoever has more followers). It leaves out
// userID, anyone they already follow, and anyone blocked either way.
func SuggestedUsers(ctx context.Context, q DBTX, userID string, limit int) ([]SuggestedUser, error) {
	rows, err := q.Query(ctx, `
		WITH hidden AS (
			SELECT blocked_id AS id FROM blocks WHERE blocker_id = $1
			UNION SELECT blocker_id FROM blocks WHERE blocked_id = $1
		),
		via AS (
			SELECT f2.following_id AS id, f1.following_id AS through
			FROM follows f1
			JOIN follows f2 ON f2.follower_id = f1.following_id
			WHERE f1.follower_id = $1
				AND f2.following_id <> $1
				AND f1.following_id NOT IN (SELECT id FROM hidden)
				AND f2.following_id NOT IN (SELECT id FROM hidden)
				AND NOT EXISTS (SELECT 1 FROM follows mine WHERE mine.follower_id = $1 AND mine.following_id = f2.following_id)
		),
		ranked AS (
			SELECT v.id, v.through, t.username,
				(SELECT COUNT(*) FROM follows f WHERE f.following_id = v.through) AS through_followers
			FROM via v JOIN users t ON t.id = v.through
		),
		grouped AS (
			SELECT id, COUNT(*) AS n,
				(ARRAY_AGG(username ORDER BY through_followers DESC, lower(username)))[1:2] AS names
			FROM ranked GROUP BY id
		)
		SELECT u.id, u.clerk_id, u.username, u.display_name, u.bio, u.avatar_url, u.created_at, u.updated_at, u.city, g.n, g.names
		FROM grouped g JOIN users u ON u.id = g.id
		ORDER BY g.n DESC, (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) DESC, lower(u.username)
		LIMIT $2`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []SuggestedUser
	for rows.Next() {
		var s SuggestedUser
		u := &s.User
		if err := rows.Scan(&u.ID, &u.ClerkID, &u.Username, &u.DisplayName, &u.Bio, &u.AvatarURL, &u.CreatedAt, &u.UpdatedAt, &u.City,
			&s.FollowedByCount, &s.FollowedBy); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
