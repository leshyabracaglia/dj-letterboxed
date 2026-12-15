package domain

import (
	"strings"
	"testing"
)

func TestAISoundPrompt(t *testing.T) {
	nights := []AINight{{Date: "2026-10-20", When: "night", Event: "Innervisions", Venue: "Knockdown Center",
		Text: "The last hour was everything", Sets: []AISet{{DJ: "Dixon", Text: "Patient, then huge"}}}}
	got := aiSoundPrompt(nights, []AITrack{{Track: "Bonobo - Kerala", Note: "on every commute"}})
	for _, want := range []string{"Their logged nights", "Dixon", "Patient, then huge", "Bonobo - Kerala", "on every commute"} {
		if !strings.Contains(got, want) {
			t.Errorf("prompt is missing %q:\n%s", want, got)
		}
	}
	// No dates: the sound is their taste as a whole, not their latest weekend.
	if strings.Contains(got, "2026-10-20") {
		t.Errorf("prompt has a night's date in it:\n%s", got)
	}
	// Only their nights: none of the weekend picks' part.
	if strings.Contains(got, "This weekend") {
		t.Errorf("prompt has the weekend's nights in it:\n%s", got)
	}
}

func TestAIDjSummaryPrompt(t *testing.T) {
	got := aiDjSummaryPrompt("Dixon", []AIDjSet{
		{Date: "2026-10-20", Venue: "Knockdown Center", SetText: "Pure tension and release", Tags: []string{"hypnotic"}},
		{Date: "2026-09-01", Venue: "Nowadays", SetText: "Never lost the room", NightText: "Seven hours"},
	}, []string{"Âme - Rej"})
	for _, want := range []string{"The DJ: Dixon", "Pure tension and release", "hypnotic", "Never lost the room", "Seven hours", "Âme - Rej"} {
		if !strings.Contains(got, want) {
			t.Errorf("prompt is missing %q:\n%s", want, got)
		}
	}
}

func TestKeepWriting(t *testing.T) {
	if got := keepWriting("  Sets   build slowly.\n", 100); got != "Sets build slowly." {
		t.Errorf("keepWriting tidies spaces: got %q", got)
	}
	if got := keepWriting("   ", 100); got != "" {
		t.Errorf("keepWriting of blank: got %q", got)
	}
	if got := keepWriting(strings.Repeat("a", 50), 10); len([]rune(got)) != 10 {
		t.Errorf("keepWriting truncates to 10 runes: got %q", got)
	}
}
