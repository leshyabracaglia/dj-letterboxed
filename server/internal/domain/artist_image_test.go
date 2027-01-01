package domain

import "testing"

func TestArtistImage(t *testing.T) {
	photo := func(s string) *string { return &s }
	artists := []SpotifyArtist{
		{Name: "Sven Väth Tribute", ImageURL: photo("tribute")},
		{Name: "Sven Väth"},
		{Name: "Sven Väth", ImageURL: photo("sven")},
	}
	for _, name := range []string{"Sven Väth", "Sven Vath", "sven väth", "Sven Va\u0308th"} {
		if got := ArtistImage(name, artists); got == nil || *got != "sven" {
			t.Errorf("ArtistImage(%q) = %v, want his own photo", name, got)
		}
	}
	// The exact spelling wins over one with other accents.
	if got := ArtistImage("Ame", []SpotifyArtist{{Name: "Âme", ImageURL: photo("âme")}, {Name: "Ame", ImageURL: photo("ame")}}); got == nil || *got != "ame" {
		t.Errorf("ArtistImage(%q) = %v, want ame", "Ame", got)
	}
	if got := ArtistImage("Sven", artists); got != nil {
		t.Errorf("ArtistImage(%q) = %q, want none", "Sven", *got)
	}
}
