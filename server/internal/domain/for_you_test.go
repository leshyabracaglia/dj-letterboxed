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
		"venue":   {"You've been to nowadays 9 times"},
		"call":    {"You've seen Call Super"},
		"friends": {"@jane and @sam saw BATU"},
		"popular": {},
	}
	for _, n := range got {
		if !reflect.DeepEqual(n.Reasons, wantReasons[n.Event.ID]) {
			t.Errorf("%s reasons = %q, want %q", n.Event.ID, n.Reasons, wantReasons[n.Event.ID])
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
