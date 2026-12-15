package httpapi

import (
	"testing"
	"time"
)

func TestWeekendOf(t *testing.T) {
	for day, want := range map[string]string{
		"2026-12-14": "2026-12-18", // Monday
		"2026-12-17": "2026-12-18", // Thursday
		"2026-12-18": "2026-12-18", // Friday
		"2026-12-19": "2026-12-18", // Saturday
		"2026-12-20": "2026-12-18", // Sunday
	} {
		d, _ := time.Parse(time.DateOnly, day)
		if got := weekendOf(d).Format(time.DateOnly); got != want {
			t.Errorf("weekendOf(%s) = %s, want %s", day, got, want)
		}
	}
}
