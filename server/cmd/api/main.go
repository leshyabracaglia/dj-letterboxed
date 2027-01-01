package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"beatboxd/server/internal/auth"
	"beatboxd/server/internal/config"
	"beatboxd/server/internal/db"
	"beatboxd/server/internal/domain"
	"beatboxd/server/internal/httpapi"
)

// @title						Front Left API
// @version					1.0
// @description				REST API for Front Left (Letterboxd for DJ sets). Generated from
// @description				server/internal/httpapi handler annotations via swag - run
// @description				`make openapi` in server/ to regenerate after changing a handler.
// @BasePath					/
// @securityDefinitions.apikey	BearerAuth
// @in							header
// @name						Authorization
// @description				Clerk-issued session JWT, e.g. "Bearer eyJhbGc..."
func main() {
	if err := run(); err != nil {
		slog.Error("fatal", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	verifier, err := auth.NewVerifier(ctx, cfg.ClerkJWKSURL, cfg.ClerkIssuer)
	if err != nil {
		return err
	}

	spotify := domain.NewSpotifyClient(cfg.SpotifyClientID, cfg.SpotifyClientSecret)
	places := domain.NewPlacesClient(cfg.GooglePlacesAPIKey, cfg.GooglePlacesDailyLimit)
	if !places.Configured() {
		slog.Warn("GOOGLE_PLACES_API_KEY not set; place search is disabled")
	}

	reportsEmail := domain.NewEmailClient(cfg.ResendAPIKey, cfg.ReportsEmailFrom, cfg.ReportsEmail)
	if reportsEmail == nil {
		slog.Warn("RESEND_API_KEY or REPORTS_EMAIL not set; content reports are only logged")
	}

	push := domain.NewPushClient(cfg.ExpoAccessToken)
	go httpapi.RunReengagement(ctx, pool, push)
	go httpapi.RunWeekendNudge(ctx, pool, push)
	go httpapi.RunDjImages(ctx, pool, spotify)

	router := httpapi.NewRouter(httpapi.RouterConfig{
		Pool:                      pool,
		Verifier:                  verifier,
		Spotify:                   spotify,
		Places:                    places,
		Push:                      push,
		RA:                        domain.NewRAClient(),
		Email:                     reportsEmail,
		AI:                        domain.NewAIPicker(cfg.AnthropicAPIKey, cfg.AIPicksDailyLimit, cfg.AIWritingDailyLimit),
		WebURL:                    cfg.WebURL,
		ClerkWebhookSigningSecret: cfg.ClerkWebhookSigningSecret,
	})

	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      router,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("listening", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return srv.Shutdown(shutdownCtx)
}
