package httpapi

import (
	"errors"
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// Referenced only by swag doc comments below (@Success/@Param types) -
// keeps the import resolvable for OpenAPI generation without an unused
// import error.
var _ db.Dj

// SearchDjs godoc
//
//	@Summary	Search DJs by name, most-reviewed first
//	@Tags		djs
//	@Produce	json
//	@Param		q		query	string	false	"name search; omit for the most-reviewed DJs"
//	@Param		limit	query	int		false	"max results, 1-50, default 20"
//	@Success	200		{array}	db.Dj
//	@Router		/api/djs/search [get]
func (h *Handlers) SearchDjs(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	djs, err := queries.SearchDjs(r.Context(), h.Pool, q, queryLimit(r, 20, 50))
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(djs))
}

// PopularDjs godoc
//
//	@Summary	The DJs people logged most, a night in the last 30 days counting three times, with how often each was seen and where most
//	@Tags		djs
//	@Produce	json
//	@Param		limit	query	int	false	"max results, 1-20, default 7"
//	@Success	200		{array}	queries.PopularDj
//	@Router		/api/djs/popular [get]
func (h *Handlers) PopularDjs(w http.ResponseWriter, r *http.Request) {
	djs, err := queries.PopularDjs(r.Context(), h.Pool, queryLimit(r, 7, 20))
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(djs))
}

// FriendsDjs godoc
//
//	@Summary	DJs the caller's friends saw in the last year that the caller hasn't, most friends first, with who saw them
//	@Tags		djs
//	@Produce	json
//	@Param		limit	query	int	false	"max results, 1-20, default 10"
//	@Success	200		{array}	queries.FriendsDj
//	@Failure	401		{object}	errorEnvelope
//	@Router		/api/djs/from-friends [get]
func (h *Handlers) FriendsDjs(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	djs, err := queries.FriendsDjs(r.Context(), h.Pool, user.ID, queryLimit(r, 10, 20))
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(djs))
}

// GetDjBySlug godoc
//
//	@Summary	Get a DJ by slug, with how often they were seen, the tracks people loved from their sets, how people describe them, and recent reviews
//	@Tags		djs
//	@Produce	json
//	@Param		slug	path		string	true	"DJ slug"
//	@Success	200		{object}	DjDetailResponse
//	@Failure	404		{object}	errorEnvelope
//	@Router		/api/djs/{slug} [get]
func (h *Handlers) GetDjBySlug(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")

	d, err := queries.GetDjBySlug(r.Context(), h.Pool, slug)
	dj, ok := fetchOr404(w, d, err)
	if !ok {
		return
	}

	agg, err := queries.GetDjAggregate(r.Context(), h.Pool, dj.ID)
	if err != nil {
		InternalError(w, err)
		return
	}

	hidden, err := h.hiddenUsers(r.Context(), optionalUserID(r))
	if err != nil {
		InternalError(w, err)
		return
	}
	hiddenIDs := slices.Collect(maps.Keys(hidden))
	topTracks, err := queries.GetDjTopTracks(r.Context(), h.Pool, dj.ID, hiddenIDs, 8)
	if err != nil {
		InternalError(w, err)
		return
	}
	portrait, err := queries.GetDjPortrait(r.Context(), h.Pool, dj.ID, hiddenIDs)
	if err != nil {
		InternalError(w, err)
		return
	}
	portrait.Descriptors, portrait.Venues = orEmpty(portrait.Descriptors), orEmpty(portrait.Venues)

	recent, err := queries.ListReviewsByDj(r.Context(), h.Pool, dj.ID, nil, 25)
	if err != nil {
		InternalError(w, err)
		return
	}
	recentDTOs, ok := h.visibleReviews(w, r, recent)
	if !ok {
		return
	}

	WriteJSON(w, http.StatusOK, DjDetailResponse{
		Dj:            *dj,
		TimesSeen:     agg.TimesSeen,
		ReviewCount:   agg.ReviewCount,
		TopTracks:     orEmpty(topTracks),
		Portrait:      *portrait,
		RecentReviews: recentDTOs,
	})
}

type createDjRequest struct {
	Name      string   `json:"name"`
	Bio       *string  `json:"bio,omitempty"`
	Genres    []string `json:"genres,omitempty"`
	SpotifyID *string  `json:"spotifyId,omitempty"`
	ImageURL  *string  `json:"imageUrl,omitempty"`
}

// CreateDj godoc
//
//	@Summary	Create a DJ (or return the existing one, deduped by spotifyId then slug)
//	@Tags		djs
//	@Accept		json
//	@Produce	json
//	@Param		body	body		createDjRequest	true	"DJ to create"
//	@Success	200		{object}	db.Dj
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/djs [post]
func (h *Handlers) CreateDj(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}

	var req createDjRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	if req.Name == "" || len(req.Name) > 128 {
		BadRequest(w, "name must be 1-128 characters")
		return
	}
	if domain.IsObjectionable(append([]string{req.Name, deref(req.Bio)}, req.Genres...)...) {
		BadRequest(w, domain.ErrObjectionable.Error())
		return
	}

	if req.SpotifyID != nil {
		existing, err := queries.GetDjBySpotifyID(r.Context(), h.Pool, *req.SpotifyID)
		if err != nil && !errors.Is(err, queries.ErrNotFound) {
			InternalError(w, err)
			return
		}
		if existing != nil {
			WriteJSON(w, http.StatusOK, existing)
			return
		}
	}

	slug := domain.Slugify(req.Name)
	existing, err := queries.GetDjBySlug(r.Context(), h.Pool, slug)
	if err != nil && !errors.Is(err, queries.ErrNotFound) {
		InternalError(w, err)
		return
	}
	if existing != nil {
		WriteJSON(w, http.StatusOK, existing)
		return
	}

	dj, err := queries.CreateDj(r.Context(), h.Pool, req.Name, slug, req.Bio, req.Genres, req.SpotifyID, req.ImageURL, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, dj)
}

// SearchSpotify godoc
//
//	@Summary	Search Spotify for artists (fails open to [] on Spotify errors)
//	@Tags		djs
//	@Produce	json
//	@Param		q	query		string	true	"search query"
//	@Success	200	{array}		domain.SpotifyArtist
//	@Failure	400	{object}	errorEnvelope
//	@Router		/api/djs/spotify-search [get]
func (h *Handlers) SearchSpotify(w http.ResponseWriter, r *http.Request) {
	q, ok := requireQueryParam(w, r, "q")
	if !ok {
		return
	}
	artists, err := h.Spotify.SearchArtists(q)
	if err != nil {
		// Fail open: Spotify being down shouldn't block adding a DJ by
		// name, so return no results instead of a 5xx.
		WriteJSON(w, http.StatusOK, []domain.SpotifyArtist{})
		return
	}
	WriteJSON(w, http.StatusOK, artists)
}

// ListReviewsByDj godoc
//
//	@Summary	List the nights out a DJ was on the lineup of (with anything said about their set in the lineup), cursor-paginated by seenAt desc
//	@Tags		djs
//	@Produce	json
//	@Param		id		path		string	true	"DJ id"
//	@Param		cursor	query		string	false	"pagination cursor (RFC3339 seenAt of the last item)"
//	@Param		limit	query		int		false	"page size, 1-50, default 20"
//	@Success	200		{object}	PaginatedReviews
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/djs/{id}/reviews [get]
func (h *Handlers) ListReviewsByDj(w http.ResponseWriter, r *http.Request) {
	djID, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	limit := queryLimit(r, 20, 50)
	cursor := queryTimeCursor(r, "cursor")

	reviews, err := queries.ListReviewsByDj(r.Context(), h.Pool, djID, cursor, limit)
	if err != nil {
		InternalError(w, err)
		return
	}
	h.writeReviewPage(w, r, reviews, nextSeenAtCursor(reviews, limit))
}
