package domain

import (
	"fmt"
	"slices"
	"sort"
	"strings"
	"unicode"
)

// Discover ranks upcoming RA nights by what someone has logged: the DJs
// they've seen, the venues they go to, and the DJs their friends have seen.
// Nothing here rates anyone; a night just scores higher the more of your
// own history is on it.

// TasteDj is a DJ someone has seen: Nights counts the nights they logged
// with them on the lineup, Wrote how many of those they wrote about the set
// or highlighted tracks from it.
type TasteDj struct {
	Name   string
	Nights int
	Wrote  int
}

// TasteVenue is a venue someone has been to: Visits counts the nights
// they were there, logged or only checked in at (a night logged and checked
// in at is one visit).
type TasteVenue struct {
	Name   string
	Visits int
}

// FriendDj is a DJ one of someone's friends has seen.
type FriendDj struct {
	Name     string
	Username string
}

type Taste struct {
	Djs       []TasteDj
	Venues    []TasteVenue
	FriendDjs []FriendDj
}

// ForYouNight is an upcoming RA night with how well it fits someone's
// history. Score 0 means nothing they've logged is on it; Reasons says
// what is, strongest first, at most two.
type ForYouNight struct {
	Event   RAEvent  `json:"event"`
	Score   int      `json:"score"`
	Reasons []string `json:"reasons"`
}

const (
	forYouDjPoints      = 3
	forYouMaxDjWeight   = 5
	forYouMaxVenueScore = 3
	forYouMaxFriends    = 3
	forYouMaxReasons    = 2
)

// LooseKey is a name in the form SameNameLoosely compares: lowercase
// letters and digits only. Names with neither (all punctuation) keep their
// trimmed, lowercased self.
func LooseKey(s string) string {
	var sb strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			sb.WriteRune(r)
		}
	}
	if sb.Len() == 0 {
		return strings.ToLower(strings.TrimSpace(s))
	}
	return sb.String()
}

type forYouReason struct {
	text   string
	points int
}

// RankForYou scores each night by taste and returns them all, best first;
// ties (and everyone, with no taste) go to the most attended.
func RankForYou(events []RAEvent, taste Taste) []ForYouNight {
	djs := map[string]TasteDj{}
	for _, d := range taste.Djs {
		if k := LooseKey(d.Name); k != "" {
			djs[k] = d
		}
	}
	venues := map[string]TasteVenue{}
	for _, v := range taste.Venues {
		if k := LooseKey(v.Name); k != "" {
			venues[k] = v
		}
	}
	friends := map[string][]string{}
	for _, f := range taste.FriendDjs {
		k := LooseKey(f.Name)
		if k == "" || slices.Contains(friends[k], f.Username) {
			continue
		}
		friends[k] = append(friends[k], f.Username)
	}

	out := make([]ForYouNight, 0, len(events))
	for _, e := range events {
		var reasons []forYouReason
		seenArtist := map[string]bool{}
		for _, a := range e.Artists {
			name := RAArtistName(a.Name)
			k := LooseKey(name)
			if k == "" || seenArtist[k] {
				continue
			}
			seenArtist[k] = true
			if d, ok := djs[k]; ok && d.Nights > 0 {
				weight := min(d.Nights+d.Wrote, forYouMaxDjWeight)
				reasons = append(reasons, forYouReason{djReason(name, d.Nights), forYouDjPoints * weight})
			} else if us := friends[k]; len(us) > 0 {
				reasons = append(reasons, forYouReason{friendReason(name, us), min(len(us), forYouMaxFriends)})
			}
		}
		if v, ok := venues[LooseKey(e.Venue.Name)]; ok && v.Visits > 0 && e.Venue.Name != "" {
			reasons = append(reasons, forYouReason{venueReason(e.Venue.Name, v.Visits), min(v.Visits, forYouMaxVenueScore)})
		}

		sort.SliceStable(reasons, func(i, j int) bool { return reasons[i].points > reasons[j].points })
		night := ForYouNight{Event: e, Reasons: []string{}}
		for i, r := range reasons {
			night.Score += r.points
			if i < forYouMaxReasons {
				night.Reasons = append(night.Reasons, r.text)
			}
		}
		out = append(out, night)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Score != out[j].Score {
			return out[i].Score > out[j].Score
		}
		return out[i].Event.Attending > out[j].Event.Attending
	})
	return out
}

func djReason(name string, nights int) string {
	if nights == 1 {
		return fmt.Sprintf("You've seen %s", name)
	}
	return fmt.Sprintf("You've seen %s %d times", name, nights)
}

func venueReason(name string, visits int) string {
	if visits == 1 {
		return fmt.Sprintf("You've been to %s", name)
	}
	return fmt.Sprintf("You've been to %s %d times", name, visits)
}

func friendReason(name string, usernames []string) string {
	switch len(usernames) {
	case 1:
		return fmt.Sprintf("@%s saw %s", usernames[0], name)
	case 2:
		return fmt.Sprintf("@%s and @%s saw %s", usernames[0], usernames[1], name)
	default:
		return fmt.Sprintf("@%s and %d friends saw %s", usernames[0], len(usernames)-1, name)
	}
}
