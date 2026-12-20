package httpapi

import (
	"encoding/json"
	"strings"
	"testing"

	"beatboxd/server/internal/db"
)

// TestUpdateReviewValidate covers editing a night: set notes only for DJs
// already on it, kept tracks by id (an ID still needs its note), new tracks
// checked as when logging, and the content filter on everything written.
func TestUpdateReviewValidate(t *testing.T) {
	title := "Gypsy Woman"
	idTrack, songTrack := "aaaaaaaa-0000-0000-0000-000000000001", "aaaaaaaa-0000-0000-0000-000000000002"
	current := map[string]db.ReviewTrack{
		idTrack:   {ID: idTrack},
		songTrack: {ID: songTrack, Title: &title},
	}
	onLineup := map[string]bool{djA: true}
	cases := []struct {
		name       string
		body       string
		wantErr    string
		wantTracks int
	}{
		{name: "nothing given", body: `{}`},
		{name: "a note on a DJ not on the night", body: `{"lineup":[{"djId":"` + djB + `","reviewText":"great"}]}`, wantErr: "a DJ isn't on this night's lineup"},
		{name: "slur in the night's text", body: `{"reviewText":"what a f4ggot"}`, wantErr: "that includes language that isn't allowed on Front Left"},
		{name: "a track from another night", body: `{"tracks":[{"id":"aaaaaaaa-0000-0000-0000-000000000009"}]}`, wantErr: "a track isn't on this night"},
		{name: "a track kept twice", body: `{"tracks":[{"id":"` + songTrack + `"},{"id":"` + songTrack + `"}]}`, wantErr: "a track isn't on this night"},
		{name: "an ID with its note cleared", body: `{"tracks":[{"id":"` + idTrack + `","note":" "}]}`, wantErr: "an ID needs a note about it"},
		{name: "a kept track moved to a DJ not on the night", body: `{"tracks":[{"id":"` + songTrack + `","djId":"` + djB + `"}]}`, wantErr: "a track's DJ isn't on the lineup"},
		{name: "a new track with no source", body: `{"tracks":[{"title":"x"}]}`, wantErr: "unknown track source"},
		{
			name:       "keep one, drop one, add one",
			body:       `{"tracks":[{"source":"manual","title":"Show Me Love"},{"id":"` + songTrack + `","djId":"` + djA + `"}]}`,
			wantTracks: 2,
		},
		{name: "every track removed", body: `{"tracks":[]}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var req updateReviewRequest
			if err := json.NewDecoder(strings.NewReader(tc.body)).Decode(&req); err != nil {
				t.Fatal(err)
			}
			v, errMsg := req.validate(onLineup, current)
			if errMsg != tc.wantErr {
				t.Fatalf("error = %q, want %q", errMsg, tc.wantErr)
			}
			if tc.wantErr == "" && len(v.tracks) != tc.wantTracks {
				t.Fatalf("tracks = %d, want %d", len(v.tracks), tc.wantTracks)
			}
		})
	}

	// "tracks": [] clears them, which is different from leaving tracks out.
	var clear updateReviewRequest
	_ = json.Unmarshal([]byte(`{"tracks":[]}`), &clear)
	if v, _ := clear.validate(onLineup, current); v.tracks == nil {
		t.Fatal(`"tracks": [] should replace the tracks with none, not leave them`)
	}
}
