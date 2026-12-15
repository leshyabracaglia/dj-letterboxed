package domain

import (
	"reflect"
	"testing"
)

func raNight(id, venue string, attending int, artists ...string) RAEvent {
	e := RAEvent{ID: id, Venue: RAVenue{Name: venue}, Attending: attending}
	for _, a := range artists {
		e.Artists = append(e.Artists, RAArtist{Name: a})
	}
	return e
}

func TestRankForYou(t *testing.T) {
	taste := Taste{
		Djs:    []TasteDj{{Name: "Ben UFO", Nights: 4, Wrote: 2}, {Name: "Call Super", Nights: 1}},
		Venues: []TasteVenue{{Name: "Nowadays", Visits: 9}},
		FriendDjs: []FriendDj{
			{Name: "Batu", Username: "jane"},
			{Name: "Batu", Username: "jane"}, // the same friend twice counts once
			{Name: "Batu", Username: "sam"},
			{Name: "Ben UFO", Username: "sam"}, // you've seen him yourself: your reason wins
		},
	}
	events := []RAEvent{
		raNight("popular", "Elsewhere", 900, "Someone Else"),
		raNight("venue", "nowadays", 10, "Someone Else"),
		raNight("ben", "Basement", 50, "Ben UFO (extended)", "Batu"),
		raNight("call", "Basement", 20, "Call Super"),
		raNight("friends", "Basement", 5, "BATU"),
	}
	got := RankForYou(events, taste)

	var order []string
	for _, n := range got {
		order = append(order, n.Event.ID)
	}
	// ben: 3×min(4+2, 5)=15 + Batu 2; venue: min(9, 3)=3; call: 3; friends: 2;
	// popular: 0. Ties go to the most attended.
	if want := []string{"ben", "call", "venue", "friends", "popular"}; !reflect.DeepEqual(order, want) {
		t.Fatalf("order = %v, want %v", order, want)
	}
	if got[0].Score != 17 {
		t.Errorf("ben score = %d, want 17", got[0].Score)
	}
	wantReasons := map[string][]string{
		"ben":     {"You've seen Ben UFO 4 times", "@jane and @sam saw Batu"},
		"venue":   {},
		"call":    {"You've seen Call Super"},
		"friends": {"@jane and @sam saw BATU"},
		"popular": {},
	}
	for _, n := range got {
		if !reflect.DeepEqual(n.Reasons, wantReasons[n.Event.ID]) {
			t.Errorf("%s reasons = %q, want %q", n.Event.ID, n.Reasons, wantReasons[n.Event.ID])
		}
	}
	// The artists you've seen, as RA names them (so the card can match its
	// own lineup), and how often you've been to the venue.
	wantSeen := map[string][]string{
		"ben": {"Ben UFO (extended)"}, "venue": {}, "call": {"Call Super"}, "friends": {}, "popular": {},
	}
	wantVisits := map[string]int{"venue": 9}
	for _, n := range got {
		if !reflect.DeepEqual(n.SeenArtists, wantSeen[n.Event.ID]) {
			t.Errorf("%s seenArtists = %q, want %q", n.Event.ID, n.SeenArtists, wantSeen[n.Event.ID])
		}
		if n.VenueVisits != wantVisits[n.Event.ID] {
			t.Errorf("%s venueVisits = %d, want %d", n.Event.ID, n.VenueVisits, wantVisits[n.Event.ID])
		}
	}
}

func TestRankForYouAtMostTwoReasons(t *testing.T) {
	taste := Taste{
		Djs:    []TasteDj{{Name: "A", Nights: 1}, {Name: "B", Nights: 2}},
		Venues: []TasteVenue{{Name: "Club", Visits: 1}},
	}
	got := RankForYou([]RAEvent{raNight("x", "Club", 0, "A", "B")}, taste)
	want := []string{"You've seen B 2 times", "You've seen A"}
	if !reflect.DeepEqual(got[0].Reasons, want) {
		t.Errorf("reasons = %q, want %q", got[0].Reasons, want)
	}
	if got[0].Score != 3*2+3*1+1 {
		t.Errorf("score = %d, want 10", got[0].Score)
	}
}

func TestRankForYouNoTaste(t *testing.T) {
	got := RankForYou([]RAEvent{raNight("a", "X", 1), raNight("b", "Y", 5)}, Taste{})
	if got[0].Event.ID != "b" || got[0].Score != 0 || len(got[0].Reasons) != 0 {
		t.Errorf("got %+v, want b first with no score", got[0])
	}
}

// The venue scores but isn't a reason (the card marks it), so it never
// takes one of the two reason slots from a DJ or a friend.
func TestRankForYouVenueLeavesReasonsToDjs(t *testing.T) {
	taste := Taste{
		Venues:    []TasteVenue{{Name: "Good Room", Visits: 5}},
		Djs:       []TasteDj{{Name: "A", Nights: 1}},
		FriendDjs: []FriendDj{{Name: "B", Username: "kaia"}},
	}
	got := RankForYou([]RAEvent{raNight("x", "Good Room", 0, "A", "B")}, taste)[0]
	if want := []string{"You've seen A", "@kaia saw B"}; !reflect.DeepEqual(got.Reasons, want) {
		t.Errorf("reasons = %q, want %q", got.Reasons, want)
	}
	if got.Score != 3+3+1 || got.VenueVisits != 5 {
		t.Errorf("score = %d, venueVisits = %d; want 7, 5", got.Score, got.VenueVisits)
	}
}

func TestRankForYouSimilarDjs(t *testing.T) {
	taste := Taste{
		Djs: []TasteDj{{Name: "Ciel", Nights: 5}, {Name: "DJ Python", Nights: 1}},
		Similar: []SimilarDj{
			// Played with Ciel twice and with DJ Python once: Ciel's the link.
			{ViaKey: "ciel", Key: "courtesy", Lineups: 2},
			{ViaKey: "djpython", Key: "courtesy", Lineups: 1},
			// Only other people's logs, and enough of them.
			{ViaKey: "djpython", Key: "anz", Crowd: 3},
			// One person's taste isn't a link.
			{ViaKey: "ciel", Key: "loner", Crowd: 1},
			// Through a DJ this user hasn't logged: ignored.
			{ViaKey: "someoneelse", Key: "batu", Lineups: 4},
			// Linked to Ciel, but Ciel's on the same night.
			{ViaKey: "ciel", Key: "opener", Lineups: 3},
		},
	}
	events := []RAEvent{
		raNight("courtesy", "Basement", 10, "Courtesy"),
		raNight("anz", "Basement", 10, "Anz"),
		raNight("loner", "Basement", 10, "Loner"),
		raNight("batu", "Basement", 10, "Batu"),
		raNight("ciel", "Basement", 1, "Ciel", "Opener"),
	}
	got := map[string]ForYouNight{}
	for _, n := range RankForYou(events, taste) {
		got[n.Event.ID] = n
	}
	want := map[string]struct {
		score   int
		reasons []string
	}{
		"courtesy": {2, []string{"Courtesy plays the same nights as Ciel"}},
		"anz":      {1, []string{"People who see DJ Python see Anz"}},
		"loner":    {0, []string{}},
		"batu":     {0, []string{}},
		"ciel":     {15, []string{"You've seen Ciel 5 times"}},
	}
	for id, w := range want {
		if got[id].Score != w.score || !reflect.DeepEqual(got[id].Reasons, w.reasons) {
			t.Errorf("%s = %d %q, want %d %q", id, got[id].Score, got[id].Reasons, w.score, w.reasons)
		}
	}
}
