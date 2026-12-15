package httpapi

import "testing"

func strp(s string) *string { return &s }

// TestCreateTrackPostValidate covers what a track post must be: a titled
// track, from a service with its id or typed in without a link.
func TestCreateTrackPostValidate(t *testing.T) {
	cases := []struct {
		name    string
		req     createTrackPostRequest
		wantErr string
	}{
		{name: "from spotify", req: createTrackPostRequest{Source: "spotify", ExternalID: strp("4uLU6hMCjMI75M1A2tKUQC"), URL: strp("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"), Title: "Windowlicker", Artist: strp("Aphex Twin"), Note: strp("on repeat")}},
		{name: "typed in", req: createTrackPostRequest{Source: "manual", Title: "Unreleased edit"}},
		{name: "blank title", req: createTrackPostRequest{Source: "manual", Title: "  ", Note: strp("what was this")}, wantErr: "a track needs a title"},
		{name: "typed in with a link", req: createTrackPostRequest{Source: "manual", Title: "x", URL: strp("https://open.spotify.com/track/abc")}, wantErr: "a track typed in can't have a link"},
		{name: "spotify without an id", req: createTrackPostRequest{Source: "spotify", Title: "x"}, wantErr: "a track from spotify needs its externalId"},
		{name: "blank title, no note", req: createTrackPostRequest{Source: "manual", Title: ""}, wantErr: "a track needs a title"},
		{name: "unknown source", req: createTrackPostRequest{Source: "tidal", Title: "x"}, wantErr: "unknown track source"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			in, msg := tc.req.validate()
			if msg != tc.wantErr {
				t.Fatalf("validate() error = %q, want %q", msg, tc.wantErr)
			}
			if msg == "" && in.Title == "" {
				t.Fatal("validated post has no title")
			}
		})
	}
}
