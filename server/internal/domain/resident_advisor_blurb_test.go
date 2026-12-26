package domain

import "testing"

func TestShortBlurb(t *testing.T) {
	cases := []struct {
		in   string
		max  int
		want string
	}{
		// Short enough: kept, tidied.
		{"Objekt is a Berlin-based DJ and producer.", 240, "Objekt is a Berlin-based DJ and producer."},
		{"Ben UFO founded Hessle Audio in 2007. \n\nThe show broadcasts on Rinse.", 240,
			"Ben UFO founded Hessle Audio in 2007. The show broadcasts on Rinse."},
		// RA's own ".." cut-off dropped.
		{"Right place, right time. Then it began to embrace..", 240, "Right place, right time. Then it began to embrace"},
		// Too long: cut after the last whole sentence that fits.
		{"A sentence that fits. Then another that runs well past it", 30, "A sentence that fits."},
		// No sentence end far enough in: cut at a word.
		{"One. Two is a much longer sentence that keeps going past the limit", 30, "One. Two is a much longer…"},
	}
	for _, c := range cases {
		if got := ShortBlurb(c.in, c.max); got != c.want {
			t.Errorf("ShortBlurb(%q, %d) = %q, want %q", c.in, c.max, got, c.want)
		}
	}
}
