package config

import (
	"fmt"
	"os"
	"strconv"
)

type Config struct {
	Port                      string
	DatabaseURL               string
	ClerkSecretKey            string
	ClerkWebhookSigningSecret string
	ClerkJWKSURL              string
	ClerkIssuer               string
	SpotifyClientID           string
	SpotifyClientSecret       string
	// Optional: without it place search returns 503 and venues can only be
	// typed in by hand.
	GooglePlacesAPIKey string
	// GooglePlacesDailyLimit caps Google calls (Places and Geocoding) a day
	// across all users; 0 for no cap.
	GooglePlacesDailyLimit int
	// Optional: only needed if the Expo project has enhanced push security
	// turned on. Push notifications send without it otherwise.
	ExpoAccessToken string
	// Optional: with both set, every content report is emailed to
	// ReportsEmail via Resend (it's only logged otherwise). WebURL builds the
	// links in it.
	// Optional: without it Discover has no weekend picks.
	AnthropicAPIKey string
	// AIPicksDailyLimit caps the weekend picks made a day across all users;
	// 0 for no cap.
	AIPicksDailyLimit int
	// AIWritingDailyLimit caps the short pieces Claude writes a day across
	// all users (how people describe a DJ, someone's sound).
	AIWritingDailyLimit int
	ResendAPIKey        string
	ReportsEmail        string
	ReportsEmailFrom    string
	WebURL              string
}

func Load() (*Config, error) {
	cfg := &Config{
		Port:                      getEnv("PORT", "8080"),
		DatabaseURL:               os.Getenv("DATABASE_URL"),
		ClerkSecretKey:            os.Getenv("CLERK_SECRET_KEY"),
		ClerkWebhookSigningSecret: os.Getenv("CLERK_WEBHOOK_SIGNING_SECRET"),
		ClerkJWKSURL:              os.Getenv("CLERK_JWKS_URL"),
		ClerkIssuer:               os.Getenv("CLERK_ISSUER"),
		SpotifyClientID:           os.Getenv("SPOTIFY_CLIENT_ID"),
		SpotifyClientSecret:       os.Getenv("SPOTIFY_CLIENT_SECRET"),
		GooglePlacesAPIKey:        os.Getenv("GOOGLE_PLACES_API_KEY"),
		GooglePlacesDailyLimit:    getEnvInt("GOOGLE_PLACES_DAILY_LIMIT", 2000),
		ExpoAccessToken:           os.Getenv("EXPO_ACCESS_TOKEN"),
		AnthropicAPIKey:           os.Getenv("ANTHROPIC_API_KEY"),
		AIPicksDailyLimit:         getEnvInt("AI_PICKS_DAILY_LIMIT", 300),
		AIWritingDailyLimit:       getEnvInt("AI_WRITING_DAILY_LIMIT", 500),
		ResendAPIKey:              os.Getenv("RESEND_API_KEY"),
		ReportsEmail:              os.Getenv("REPORTS_EMAIL"),
		ReportsEmailFrom:          os.Getenv("REPORTS_EMAIL_FROM"),
		WebURL:                    getEnv("WEB_URL", "https://frontleft.app"),
	}
	// Terraform stores "unset" when no key was given (Secrets Manager
	// rejects empty strings); treat it as not configured.
	if cfg.GooglePlacesAPIKey == "unset" {
		cfg.GooglePlacesAPIKey = ""
	}
	if cfg.AnthropicAPIKey == "unset" {
		cfg.AnthropicAPIKey = ""
	}
	if cfg.ResendAPIKey == "unset" {
		cfg.ResendAPIKey = ""
	}
	if cfg.ReportsEmail == "unset" {
		cfg.ReportsEmail = ""
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("missing DATABASE_URL")
	}
	if cfg.ClerkJWKSURL == "" {
		return nil, fmt.Errorf("missing CLERK_JWKS_URL")
	}
	if cfg.ClerkIssuer == "" {
		return nil, fmt.Errorf("missing CLERK_ISSUER")
	}
	if cfg.ClerkWebhookSigningSecret == "" {
		return nil, fmt.Errorf("missing CLERK_WEBHOOK_SIGNING_SECRET")
	}

	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if n, err := strconv.Atoi(os.Getenv(key)); err == nil {
		return n
	}
	return fallback
}
