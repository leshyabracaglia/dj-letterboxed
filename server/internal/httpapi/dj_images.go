package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// DJs typed in by hand, or added when Spotify had no photo of them, start
// without a picture. One is looked for on Spotify when they're added, and
// for everyone still missing one when the API starts and every djImagesEvery
// after that.

const (
	djImagesEvery = 24 * time.Hour
	// How many DJs one run tries, and the pause between them, to go easy on
	// Spotify's rate limit.
	djImagesPerRun = 200
	djImagesPause  = 500 * time.Millisecond
	djImageTimeout = 20 * time.Second
)

// RunDjImages looks for missing DJ photos until ctx is done.
func RunDjImages(ctx context.Context, pool *pgxpool.Pool, spotify *domain.SpotifyClient) {
	h := &Handlers{Pool: pool, Spotify: spotify}
	ticker := time.NewTicker(djImagesEvery)
	defer ticker.Stop()
	for {
		if err := h.findMissingDjImages(ctx); err != nil {
			slog.Warn("DJ image run failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (h *Handlers) findMissingDjImages(ctx context.Context) error {
	djs, err := queries.ListDjsWithoutImage(ctx, h.Pool, djImagesPerRun)
	if err != nil {
		return err
	}
	found := 0
	for _, dj := range djs {
		ok, err := h.findDjImage(ctx, &dj)
		if err != nil {
			// Spotify is down, unconfigured or turning us away: the rest
			// would fail too.
			return err
		}
		if ok {
			found++
		}
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(djImagesPause):
		}
	}
	if len(djs) > 0 {
		slog.Info("looked for missing DJ images", "tried", len(djs), "found", found)
	}
	return nil
}

// findDjImage saves Spotify's photo of dj, by their Spotify id or else their
// name, and reports whether there was one.
func (h *Handlers) findDjImage(ctx context.Context, dj *db.Dj) (bool, error) {
	var image *string
	if dj.SpotifyID != nil {
		artist, err := h.Spotify.Artist(ctx, *dj.SpotifyID)
		if errors.Is(err, domain.ErrSpotifyNotFound) {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		image = artist.ImageURL
	} else {
		artists, err := h.Spotify.SearchArtists(dj.Name)
		if err != nil {
			return false, err
		}
		image = domain.ArtistImage(dj.Name, artists)
	}
	if image == nil {
		return false, nil
	}
	return true, queries.SetDjImageIfUnset(ctx, h.Pool, dj.ID, *image)
}

// findDjImageSoon looks for a photo of a DJ without one in the background,
// so adding them doesn't wait on Spotify.
func (h *Handlers) findDjImageSoon(ctx context.Context, dj *db.Dj) {
	if deref(dj.ImageURL) != "" {
		return
	}
	// The DJ is answered to the request meanwhile, so work on a copy.
	missing := *dj
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), djImageTimeout)
	go func() {
		defer cancel()
		if _, err := h.findDjImage(ctx, &missing); err != nil {
			slog.Warn("looking for a DJ image failed", "dj", missing.Slug, "error", err)
		}
	}()
}
