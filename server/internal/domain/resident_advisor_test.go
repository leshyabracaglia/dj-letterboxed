package domain

import "testing"

func TestRAEventName(t *testing.T) {
	venue := RAVenue{Name: "Nowadays"}
	cases := []struct {
		title   string
		artists []string
		want    string
	}{
		{"Serum: Dixon", []string{"Dixon"}, "Serum"},
		{"Wata Igarashi all night long / ISAbella", []string{"Wata Igarashi", "ISAbella"}, ""},
		{"Innervisions NY", []string{"Dixon", "Âme"}, "Innervisions NY"},
		{"Nowadays: Mister Saturday Night", nil, ""},
		{"Dixon: All Night Long", []string{"Dixon"}, ""},
		{"Ben UFO: Extended Set", []string{"Ben UFO (extended)"}, ""},
		{"Ben UFO b2b Joy Orbison: Hessle Audio", []string{"Ben UFO", "Joy Orbison"}, ""},
		{"Gamechanger: Âme", []string{"Ame"}, "Gamechanger"},
		{"Mister Saturday Night with Honey Dijon", []string{"Honey Dijon"}, "Mister Saturday Night"},
		{"Dekmantel presents Job Jobse", []string{"Job Jobse"}, "Dekmantel"},
		{"Sustain-Release - Winter Edition", nil, "Sustain-Release"},
		{"Honey Dijon w/ Eli Escobar", []string{"Honey Dijon", "Eli Escobar"}, ""},
		{"Planetarium | Loner, Batu", []string{"Loner", "Batu"}, "Planetarium"},
	}
	for _, tc := range cases {
		e := RAEvent{Title: tc.title, Venue: venue}
		for _, a := range tc.artists {
			e.Artists = append(e.Artists, RAArtist{Name: a})
		}
		if got := RAEventName(e); got != tc.want {
			t.Errorf("RAEventName(%q) = %q, want %q", tc.title, got, tc.want)
		}
	}
}

func TestRADayNight(t *testing.T) {
	cases := []struct {
		start, end     string
		wantDay, night bool
	}{
		{"2026-10-09T22:30:00", "2026-10-10T07:00:00", false, true},
		{"2026-10-10T14:00:00", "2026-10-10T20:00:00", true, false},
		{"2026-10-10T14:00:00", "2026-10-11T04:00:00", true, true},
		{"", "", false, true},
	}
	for _, tc := range cases {
		day, night := RADayNight(RAEvent{StartTime: tc.start, EndTime: tc.end})
		if day != tc.wantDay || night != tc.night {
			t.Errorf("RADayNight(%s, %s) = %v, %v; want %v, %v", tc.start, tc.end, day, night, tc.wantDay, tc.night)
		}
	}
}

func TestArtistNames(t *testing.T) {
	if got := RAArtistName("Louis Marlo (live)"); got != "Louis Marlo" {
		t.Errorf("RAArtistName = %q", got)
	}
	if !SameNameLoosely("DjRUM", "Djrum") || !SameNameLoosely("DJ Tool", "dj-tool") || SameNameLoosely("Dixon", "Dixons") {
		t.Error("SameNameLoosely mismatch")
	}
	if RAAreaQuery("Brooklyn") != "New York City" || RAAreaQuery("Berlin") != "Berlin" {
		t.Error("RAAreaQuery mismatch")
	}
}

// TestRAEventImage: an event takes an RA night's flyer only from RA's own
// hosts, and only when the night is that party.
func TestRAEventImage(t *testing.T) {
	flyer := func(u string) *string { return &u }
	serum := RAEvent{Title: "Serum: Dixon", Artists: []RAArtist{{Name: "Dixon"}}, FlyerURL: flyer("https://images.ra.co/abc.jpg")}
	for _, tc := range []struct {
		name  string
		event RAEvent
		named string
		want  string
	}{
		{"its own party", serum, "Serum", "https://images.ra.co/abc.jpg"},
		{"named loosely", serum, "SERUM", "https://images.ra.co/abc.jpg"},
		{"another event", serum, "Innervisions", ""},
		{"no flyer", RAEvent{Title: "Serum: Dixon"}, "Serum", ""},
		{"lineup-only title", RAEvent{Title: "Dixon", Artists: []RAArtist{{Name: "Dixon"}}, FlyerURL: flyer("https://images.ra.co/abc.jpg")}, "Dixon", ""},
		{"not RA's host", RAEvent{Title: "Serum", FlyerURL: flyer("https://images.ra.co.evil.example/a.jpg")}, "Serum", ""},
		{"plain http", RAEvent{Title: "Serum", FlyerURL: flyer("http://images.ra.co/a.jpg")}, "Serum", ""},
	} {
		if got := RAEventImage(tc.event, tc.named); got != tc.want {
			t.Errorf("%s: RAEventImage = %q, want %q", tc.name, got, tc.want)
		}
	}
}
