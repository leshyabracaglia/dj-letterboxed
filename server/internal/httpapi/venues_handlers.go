package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// SearchVenues godoc
//
//	@Summary	Search saved venues by name, busiest first
//	@Description	Signed in, each venue also says how many times you've been (yourVisits).
//	@Tags		venues
//	@Produce	json
//	@Param		q		query	string	false	"name search; omit for the busiest venues"
//	@Param		limit	query	int		false	"max results, 1-50, default 20"
//	@Success	200		{array}	queries.VenueSummary
//	@Router		/api/venues/search [get]
func (h *Handlers) SearchVenues(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	venues, err := queries.SearchVenues(r.Context(), h.Pool, q, queryLimit(r, 20, 50))
	if err != nil {
		InternalError(w, err)
		return
	}
	if err := h.addYourVisits(r, venues); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(venues))
}

// SearchPlaces godoc
//
//	@Summary	Search Google Places for venues not yet saved
//	@Description	Pass the same client-generated sessionToken on every keystroke of one search and on the POST /api/logs that saves the picked place, so Google bills them as one session.
//	@Tags		venues
//	@Produce	json
//	@Param		q				query	string	true	"search query"
//	@Param		sessionToken	query	string	false	"Places autocomplete session token"
//	@Success	200				{array}	domain.PlaceSuggestion
//	@Failure	503				{object}	errorEnvelope
//	@Router		/api/venues/places-search [get]
func (h *Handlers) SearchPlaces(w http.ResponseWriter, r *http.Request) {
	q, ok := requireQueryParam(w, r, "q")
	if !ok {
		return
	}
	suggestions, err := h.Places.Autocomplete(r.Context(), q, r.URL.Query().Get("sessionToken"))
	if err != nil {
		if domain.PlacesUnavailable(err) {
			WriteError(w, http.StatusServiceUnavailable, "UNAVAILABLE", "place search is unavailable right now")
			return
		}
		slog.Error("places autocomplete failed", "error", err)
		WriteError(w, http.StatusBadGateway, "UPSTREAM_ERROR", "place search failed")
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(suggestions))
}

// GetVenueByID godoc
//
//	@Summary	Get a venue by id, with the events logged there, recent reviews, and who's checked in (friends named when signed in)
//	@Tags		venues
//	@Produce	json
//	@Param		id	path		string	true	"venue id"
//	@Success	200	{object}	VenueDetailResponse
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/venues/{id} [get]
func (h *Handlers) GetVenueByID(w http.ResponseWriter, r *http.Request) {
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}

	s, err := queries.GetVenueSummary(r.Context(), h.Pool, id)
	summary, ok := fetchOr404(w, s, err)
	if !ok {
		return
	}

	one := []queries.VenueSummary{*summary}
	if err := h.addYourVisits(r, one); err != nil {
		InternalError(w, err)
		return
	}
	summary = &one[0]

	events, err := queries.ListVenueEvents(r.Context(), h.Pool, id)
	if err != nil {
		InternalError(w, err)
		return
	}
	reviews, err := queries.ListReviewsByVenue(r.Context(), h.Pool, id, 30)
	if err != nil {
		InternalError(w, err)
		return
	}
	dtos, ok := h.visibleReviews(w, r, reviews)
	if !ok {
		return
	}

	checkIns, err := queries.GetVenueCheckIns(r.Context(), h.Pool, id, optionalUserID(r))
	if err != nil {
		InternalError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, VenueDetailResponse{
		Venue:         *summary,
		Events:        orEmpty(events),
		RecentReviews: dtos,
		CheckIns:      *checkIns,
	})
}

// addYourVisits fills in YourVisits on venues for a signed-in caller.
func (h *Handlers) addYourVisits(r *http.Request, venues []queries.VenueSummary) error {
	userID := optionalUserID(r)
	if userID == nil || len(venues) == 0 {
		return nil
	}
	ids := make([]string, len(venues))
	for i, v := range venues {
		ids[i] = v.ID
	}
	visits, err := queries.VenueVisits(r.Context(), h.Pool, *userID, ids)
	if err != nil {
		return err
	}
	for i := range venues {
		n := visits[venues[i].ID]
		venues[i].YourVisits = &n
	}
	return nil
}

// errBadInput is a resolveVenue/resolveEvent failure caused by the request
// (unknown venue or event id, bad place id), reported as a 400 rather than
// a 500.
type errBadInput struct{ msg string }

func (e errBadInput) Error() string { return e.msg }

// venueInput is how a request names a venue, checked in this order: venueId
// (a saved venue), placeId (a Google Places result, saved as a venue on
// first use - pass the autocomplete session token with it), or venue (a
// typed-in name).
type venueInput struct {
	Venue             string
	VenueID           *string
	PlaceID           *string
	PlaceSessionToken *string
	City              *string
}

// resolveVenue turns venueInput into a saved venue: an existing venue id, a
// Google place (saved on first use), or a typed-in name (matched
// case-insensitively against other typed-in venues).
func (h *Handlers) resolveVenue(ctx context.Context, req venueInput, userID string) (*db.Venue, error) {
	switch {
	case req.VenueID != nil && *req.VenueID != "":
		if !uuidPattern.MatchString(*req.VenueID) {
			return nil, errBadInput{"unknown venueId"}
		}
		v, err := queries.GetVenueByID(ctx, h.Pool, *req.VenueID)
		if errors.Is(err, queries.ErrNotFound) {
			return nil, errBadInput{"unknown venueId"}
		}
		return v, err

	case req.PlaceID != nil && *req.PlaceID != "":
		v, err := queries.GetVenueByPlaceID(ctx, h.Pool, *req.PlaceID)
		if err == nil || !errors.Is(err, queries.ErrNotFound) {
			return v, err
		}
		sessionToken := ""
		if req.PlaceSessionToken != nil {
			sessionToken = *req.PlaceSessionToken
		}
		place, err := h.Places.Details(ctx, *req.PlaceID, sessionToken)
		if err != nil {
			if domain.PlacesUnavailable(err) {
				return nil, err
			}
			slog.Error("places details failed", "placeId", *req.PlaceID, "error", err)
			return nil, errBadInput{"could not look up that place"}
		}
		return queries.UpsertPlaceVenue(ctx, h.Pool, queries.CreatePlaceVenueParams{
			GooglePlaceID:   place.PlaceID,
			Name:            truncateRunes(place.Name, 160),
			City:            place.City,
			Address:         place.Address,
			Latitude:        place.Latitude,
			Longitude:       place.Longitude,
			CreatedByUserID: userID,
		})

	default:
		name := strings.TrimSpace(req.Venue)
		if name == "" || len(name) > 160 {
			return nil, errBadInput{"venue, venueId or placeId is required (venue max 160 chars)"}
		}
		return queries.UpsertUnlinkedVenue(ctx, h.Pool, name, req.City, userID)
	}
}

func truncateRunes(s string, max int) string {
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max])
}

// venuePhotosMax is how many of a venue's Google photos its page shows.
const venuePhotosMax = 5

type VenuePhotosResponse struct {
	// Photos of the place from Google Maps, each with who took it (shown
	// with it, as Google requires). Empty for a venue that isn't a Google
	// place, or when Google can't be asked right now.
	Photos []domain.PlacePhoto `json:"photos"`
}

// GetVenuePhotos godoc
//
//	@Summary	A venue's photos from Google Maps
//	@Tags		venues
//	@Produce	json
//	@Param		id	path		string	true	"venue id"
//	@Success	200	{object}	VenuePhotosResponse
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/venues/{id}/photos [get]
func (h *Handlers) GetVenuePhotos(w http.ResponseWriter, r *http.Request) {
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	v, err := queries.GetVenueByID(r.Context(), h.Pool, id)
	venue, ok := fetchOr404(w, v, err)
	if !ok {
		return
	}
	resp := VenuePhotosResponse{Photos: []domain.PlacePhoto{}}
	if venue.GooglePlaceID == nil || !h.Places.Configured() {
		WriteJSON(w, http.StatusOK, resp)
		return
	}
	photos, err := h.Places.PlacePhotos(r.Context(), *venue.GooglePlaceID, venuePhotosMax)
	if err != nil {
		// The page is fine without them.
		if !domain.PlacesUnavailable(err) {
			slog.Error("google place photos failed", "venueId", id, "error", err)
		}
		WriteJSON(w, http.StatusOK, resp)
		return
	}
	resp.Photos = photos
	WriteJSON(w, http.StatusOK, resp)
}

// GetVenueMap godoc
//
//	@Summary	A map of where a venue is, as a PNG (404 when it has no location or no map can be made)
//	@Tags		venues
//	@Produce	png
//	@Param		id	path	string	true	"venue id"
//	@Success	200	{file}	binary
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/venues/{id}/map [get]
func (h *Handlers) GetVenueMap(w http.ResponseWriter, r *http.Request) {
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	v, err := queries.GetVenueByID(r.Context(), h.Pool, id)
	venue, ok := fetchOr404(w, v, err)
	if !ok {
		return
	}
	if venue.Latitude == nil || venue.Longitude == nil || !h.Places.Configured() {
		NotFound(w)
		return
	}
	png, err := h.Places.StaticMap(r.Context(), *venue.Latitude, *venue.Longitude)
	if err != nil {
		if !domain.PlacesUnavailable(err) {
			slog.Error("google static map failed", "venueId", id, "error", err)
		}
		NotFound(w)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	// A club doesn't move; let the app keep it.
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(png)
}
