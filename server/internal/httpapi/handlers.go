package httpapi

import (
	"github.com/jackc/pgx/v5/pgxpool"

	"beatboxd/server/internal/domain"
)

type Handlers struct {
	Pool    *pgxpool.Pool
	Spotify *domain.SpotifyClient
	Tracks  *domain.TrackClient
	Places  *domain.PlacesClient
	Push    *domain.PushClient
	RA      *domain.RAClient
	// Nil when Discover's weekend picks aren't configured.
	AI *domain.AIPicker
	// Nil when report emails aren't configured.
	Email  *domain.EmailClient
	WebURL string
}

func NewHandlers(pool *pgxpool.Pool, spotify *domain.SpotifyClient, places *domain.PlacesClient, push *domain.PushClient, ra *domain.RAClient, email *domain.EmailClient, webURL string) *Handlers {
	h := &Handlers{Pool: pool, Spotify: spotify, Tracks: domain.NewTrackClient(spotify), Places: places, Push: push, RA: ra, Email: email, WebURL: webURL}
	if ra != nil {
		ra.OnListings = h.recordRALineups
	}
	return h
}
