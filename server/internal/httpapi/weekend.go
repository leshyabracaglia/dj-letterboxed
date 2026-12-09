package httpapi

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// The weekend push: Sunday around 1pm, the person's local time, a reminder
// to log the weekend's nights, for anyone with reminders on (the same
// Settings switch as reengage.go) who hasn't logged one dated this Friday to
// Sunday yet. At most once a weekend. Like the re-engagement push it isn't
// recorded in the in-app list; tapping it opens the log tab.

const (
	weekendNudgeEvery = 15 * time.Minute
	weekendNudgeText  = "How was your weekend? Log the nights while they're fresh."
)

// RunWeekendNudge sends weekend pushes every weekendNudgeEvery until ctx is
// done.
func RunWeekendNudge(ctx context.Context, pool *pgxpool.Pool, push *domain.PushClient) {
	h := &Handlers{Pool: pool, Push: push}
	ticker := time.NewTicker(weekendNudgeEvery)
	defer ticker.Stop()
	for {
		if err := h.sendWeekendNudges(ctx); err != nil {
			slog.Warn("weekend push run failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (h *Handlers) sendWeekendNudges(ctx context.Context) error {
	userIDs, err := queries.ListWeekendNudgeCandidates(ctx, h.Pool)
	if err != nil {
		return err
	}
	for _, id := range userIDs {
		claimed, err := queries.ClaimWeekendNudge(ctx, h.Pool, id)
		if err != nil {
			return err
		}
		if !claimed {
			continue
		}
		sendCtx, cancel := context.WithTimeout(ctx, notifyTimeout)
		err = h.sendToUser(sendCtx, id, weekendNudgeText, map[string]string{"type": "weekend_log"})
		cancel()
		if err != nil {
			slog.Warn("weekend push failed", "user", id, "error", err)
		}
	}
	return nil
}
