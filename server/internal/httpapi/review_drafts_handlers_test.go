package httpapi

import (
	"strings"
	"testing"
)

func TestValidateReviewDraftData(t *testing.T) {
	cases := []struct {
		name string
		data string
		ok   bool
	}{
		{"object", `{"version":1,"draft":{"reviewText":"what a night"}}`, true},
		{"empty", ``, false},
		{"array", `[1,2]`, false},
		{"string", `"hi"`, false},
		{"filtered text, nested", `{"draft":{"tracks":[{"note":"kill yourself"}]}}`, false},
		{"filtered text behind a newline", `{"draft":{"reviewText":"great\nkill yourself"}}`, false},
		{"too large", `{"t":"` + strings.Repeat("x", maxReviewDraftBytes) + `"}`, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := validateReviewDraftData(c.data) == ""; got != c.ok {
				t.Errorf("valid = %v, want %v", got, c.ok)
			}
		})
	}
}
