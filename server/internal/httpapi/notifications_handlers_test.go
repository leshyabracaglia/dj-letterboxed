package httpapi

import (
	"net/http/httptest"
	"slices"
	"testing"
)

func TestShownNotificationTypes(t *testing.T) {
	// An app that doesn't say (builds up to 1.2.2) never gets a type it
	// can't show.
	legacy := shownNotificationTypes(httptest.NewRequest("GET", "/api/notifications", nil))
	if slices.Contains(legacy, "comment_like") {
		t.Errorf("legacy types include comment_like: %v", legacy)
	}
	if !slices.Contains(legacy, "like") {
		t.Errorf("legacy types leave out like: %v", legacy)
	}

	got := shownNotificationTypes(httptest.NewRequest("GET", "/api/notifications?types=like,%20comment_like,,", nil))
	if want := []string{"like", "comment_like"}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}
