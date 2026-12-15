package domain

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestPlacePhotos(t *testing.T) {
	calls := 0
	c := newTestPlacesClient(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		switch {
		case r.URL.Path == "/places/abc":
			if got := r.Header.Get("X-Goog-FieldMask"); got != "photos" {
				t.Errorf("field mask = %q", got)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"photos": []map[string]any{
				{"name": "places/abc/photos/p1", "widthPx": 1200, "heightPx": 800, "authorAttributions": []map[string]string{{"displayName": "Amy", "uri": "//maps.google.com/maps/contrib/1"}}},
				{"name": "../evil", "widthPx": 1, "heightPx": 1},
				{"name": "places/abc/photos/p2", "widthPx": 900, "heightPx": 900},
				{"name": "places/abc/photos/p3", "widthPx": 900, "heightPx": 900},
			}})
		case strings.HasPrefix(r.URL.Path, "/places/abc/photos/") && strings.HasSuffix(r.URL.Path, "/media"):
			if r.Header.Get("X-Goog-FieldMask") != "" {
				t.Errorf("media call sent a field mask")
			}
			if r.URL.Query().Get("skipHttpRedirect") != "true" {
				t.Errorf("media call should skip the redirect")
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"photoUri": "https://lh3.googleusercontent.com/" + r.URL.Path})
		default:
			t.Errorf("unexpected request %s", r.URL.Path)
		}
	})

	photos, err := c.PlacePhotos(context.Background(), "abc", 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(photos) != 2 || photos[0].Width != 1200 || !strings.Contains(photos[1].URL, "p2") {
		t.Fatalf("photos = %+v", photos)
	}
	if a := photos[0].Attributions; len(a) != 1 || a[0].Name != "Amy" || a[0].URL != "https://maps.google.com/maps/contrib/1" {
		t.Errorf("attributions = %+v", a)
	}
	if len(photos[1].Attributions) != 0 || photos[1].Attributions == nil {
		t.Errorf("no attributions should be an empty list, got %#v", photos[1].Attributions)
	}

	// Cached: no more calls.
	before := calls
	if _, err := c.PlacePhotos(context.Background(), "abc", 2); err != nil || calls != before {
		t.Errorf("second call hit Google (calls %d -> %d, err %v)", before, calls, err)
	}
}
