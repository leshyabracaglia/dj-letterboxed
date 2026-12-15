package domain

import (
	"strings"
	"testing"
)

func TestKeepPicks(t *testing.T) {
	ranked := []ForYouNight{
		{Event: RAEvent{ID: "a"}, SeenArtists: []string{"Ciel"}, VenueVisits: 2},
		{Event: RAEvent{ID: "b"}},
		{Event: RAEvent{ID: "c"}},
		{Event: RAEvent{ID: "d"}},
	}
	got := keepPicks([]aiRawPick{
		{EventID: "made-up", Reason: "Not offered"},
		{EventID: "b", Reason: "  You keep writing about long closing sets.  "},
		{EventID: "b", Reason: "Twice"},
		{EventID: "c", Reason: " "},
		{EventID: "a", Reason: strings.Repeat("x", 400)},
		{EventID: "d", Reason: "Fine"},
		{EventID: "c", Reason: "One too many"},
	}, ranked)
	if len(got) != 3 {
		t.Fatalf("got %d picks, want 3", len(got))
	}
	if got[0].Event.ID != "b" || got[0].Reason != "You keep writing about long closing sets." {
		t.Errorf("first = %q %q", got[0].Event.ID, got[0].Reason)
	}
	if got[1].Event.ID != "a" || len([]rune(got[1].Reason)) != aiReasonMaxRunes || got[1].VenueVisits != 2 {
		t.Errorf("second = %q, %d runes, %d visits", got[1].Event.ID, len([]rune(got[1].Reason)), got[1].VenueVisits)
	}
	if got[2].Event.ID != "d" {
		t.Errorf("third = %q", got[2].Event.ID)
	}
}

func TestAIPicksPrompt(t *testing.T) {
	prompt := aiPicksPrompt(
		[]AINight{{
			Date: "2026-11-08", When: "night", Event: "", Venue: "Nowadays",
			Text: "Hypnotic\n\nall night", Sets: []AISet{{DJ: "Ciel", Text: "that closing hour"}},
			Tracks: []string{"Ciel - Fuzzy"}, Tags: []string{"sweaty"},
		}},
		[]ForYouNight{{
			Event:       RAEvent{ID: "123", Date: "2026-12-19", Title: "Courtesy", Venue: RAVenue{Name: "Basement"}, Attending: 40, Artists: []RAArtist{{Name: "Courtesy"}}},
			Reasons:     []string{"Courtesy plays the same nights as Ciel", "@jane and @sam saw Courtesy"},
			VenueVisits: 3,
		}},
	)
	for _, want := range []string{
		"2026-11-08, night: (no event name) at Nowadays",
		`They wrote: "Hypnotic all night"`,
		`On Ciel's set: "that closing hour"`,
		"Tracks they highlighted: Ciel - Fuzzy",
		"id 123, 2026-12-19: Courtesy at Basement (40 going on RA)",
		"Signals: Courtesy plays the same nights as Ciel; A friend saw Courtesy; They've been to this club 3 times",
	} {
		if !strings.Contains(prompt, want) {
			t.Errorf("prompt is missing %q:\n%s", want, prompt)
		}
	}
	if strings.Contains(prompt, "@") {
		t.Errorf("prompt names someone:\n%s", prompt)
	}
}
