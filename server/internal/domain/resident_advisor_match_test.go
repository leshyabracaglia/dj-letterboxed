package domain

import "testing"

func TestRAEventMatches(t *testing.T) {
	e := RAEvent{
		Title:   "All Night Long",
		Venue:   RAVenue{Name: "Nowadays"},
		Artists: []RAArtist{{Name: "Ben UFO"}, {Name: "DIXÔN"}},
	}
	cases := []struct {
		q    string
		want bool
	}{
		{"ben ufo", true},
		{"ben ufo nowadays", true},
		{"NOWADAYS all night", true},
		{"dixon", true},
		{"dixôn", true},
		{"ben ufo panorama", false},
		{"   ", false},
		{"", false},
	}
	for _, c := range cases {
		if got := RAEventMatches(e, c.q); got != c.want {
			t.Errorf("RAEventMatches(%q) = %v, want %v", c.q, got, c.want)
		}
	}
}
