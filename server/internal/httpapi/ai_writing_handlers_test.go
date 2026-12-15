package httpapi

import (
	"testing"
	"time"

	"beatboxd/server/internal/db/queries"
)

func TestDjSummaryStale(t *testing.T) {
	now := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)
	cases := []struct {
		name     string
		age      time.Duration
		setsRead int
		sets     int
		want     bool
	}{
		{"made today, lots new", time.Hour, 3, 30, false},
		{"old, nothing new", 48 * time.Hour, 10, 10, false},
		{"old, two new", 48 * time.Hour, 4, 6, false},
		{"old, three new", 48 * time.Hour, 4, 7, true},
		{"old and big: needs a quarter more", 48 * time.Hour, 40, 49, false},
		{"old and big: a quarter more", 48 * time.Hour, 40, 50, true},
	}
	for _, tc := range cases {
		saved := &queries.DjSummary{Summary: "x", SetsRead: tc.setsRead, CreatedAt: now.Add(-tc.age)}
		if got := djSummaryStale(saved, tc.sets, now); got != tc.want {
			t.Errorf("%s: stale = %v, want %v", tc.name, got, tc.want)
		}
	}
}
