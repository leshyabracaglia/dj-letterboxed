package queries

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// ReviewDraft is a night someone started logging and hasn't posted: the
// log form as they left it. Data is the app's own form state, stored whole:
// a JSON object, as text.
type ReviewDraft struct {
	ID        string    `json:"id"`
	Data      string    `json:"data"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

const reviewDraftColumns = "id, data::text, created_at, updated_at"

func scanReviewDraft(row pgx.Row) (*ReviewDraft, error) {
	var d ReviewDraft
	if err := row.Scan(&d.ID, &d.Data, &d.CreatedAt, &d.UpdatedAt); err != nil {
		return nil, err
	}
	return &d, nil
}

// ListReviewDrafts returns userID's drafts, the last worked on first.
func ListReviewDrafts(ctx context.Context, q DBTX, userID string) ([]ReviewDraft, error) {
	rows, err := q.Query(ctx, `
		SELECT `+reviewDraftColumns+` FROM review_drafts
		WHERE user_id = $1
		ORDER BY updated_at DESC`, userID)
	return collect(rows, err, rowsOf(scanReviewDraft))
}

// CountReviewDrafts is how many drafts userID has.
func CountReviewDrafts(ctx context.Context, q DBTX, userID string) (int, error) {
	var n int
	err := q.QueryRow(ctx, "SELECT count(*) FROM review_drafts WHERE user_id = $1", userID).Scan(&n)
	return n, err
}

// ReviewDraftExists reports whether userID has a draft with this id.
func ReviewDraftExists(ctx context.Context, q DBTX, userID, id string) (bool, error) {
	var exists bool
	err := q.QueryRow(ctx,
		"SELECT EXISTS (SELECT 1 FROM review_drafts WHERE id = $1 AND user_id = $2)", id, userID).Scan(&exists)
	return exists, err
}

// SaveReviewDraft creates the draft or replaces its data. An id that's
// someone else's draft is ErrNotFound, and left alone.
func SaveReviewDraft(ctx context.Context, q DBTX, userID, id, data string) (*ReviewDraft, error) {
	d, err := scanReviewDraft(q.QueryRow(ctx, `
		INSERT INTO review_drafts (id, user_id, data) VALUES ($1, $2, $3::jsonb)
		ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
		WHERE review_drafts.user_id = EXCLUDED.user_id
		RETURNING `+reviewDraftColumns, id, userID, data))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return d, err
}

// DeleteReviewDraft removes userID's draft; one that's already gone (or
// someone else's) is a no-op.
func DeleteReviewDraft(ctx context.Context, q DBTX, userID, id string) error {
	_, err := q.Exec(ctx, "DELETE FROM review_drafts WHERE id = $1 AND user_id = $2", id, userID)
	return err
}
