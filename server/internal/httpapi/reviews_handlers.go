package httpapi

import (
	"context"
	"errors"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// requireOwnedReview loads a review and 404s (never 403) if it doesn't
// exist or isn't owned by the caller — existence and ownership must be
// indistinguishable to the caller.
func (h *Handlers) requireOwnedReview(ctx context.Context, w http.ResponseWriter, id, userID string) (*db.Review, bool) {
	if !uuidPattern.MatchString(id) {
		NotFound(w)
		return nil, false
	}
	review, err := queries.GetReviewByID(ctx, h.Pool, id)
	if errors.Is(err, queries.ErrNotFound) || (review != nil && review.UserID != userID) {
		NotFound(w)
		return nil, false
	}
	if err != nil {
		InternalError(w, err)
		return nil, false
	}
	return review, true
}

// reviewParam loads the review named by the {id} URL param, 404ing if
// there's no such review.
func (h *Handlers) reviewParam(w http.ResponseWriter, r *http.Request) (*db.Review, bool) {
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return nil, false
	}
	review, err := queries.GetReviewByID(r.Context(), h.Pool, id)
	return fetchOr404(w, review, err)
}

// DeleteReview godoc
//
//	@Summary	Delete a night out owned by the caller, with its DJ reviews, likes, comments and tags (404, never 403, if not owned/found)
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"review id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/reviews/{id} [delete]
func (h *Handlers) DeleteReview(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	err := queries.DeleteReview(r.Context(), h.Pool, id, user.ID)
	if errors.Is(err, queries.ErrNotFound) {
		NotFound(w)
		return
	}
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// A review can't be rewritten once it's logged; the friends you tagged as
// being there with you are the one thing that can change.
// What the poster changes about their night: every field is optional, and
// one left out stays as it is. The event, venue, date and lineup are fixed
// once logged.
type updateReviewRequest struct {
	// Replaces the tagged friends; [] clears them.
	TaggedUserIDs []string `json:"taggedUserIds,omitempty"`
	// When they went: day, night or both (neither is night). Given together.
	IsDay   *bool `json:"isDay,omitempty"`
	IsNight *bool `json:"isNight,omitempty"`
	// What they thought of the night as a whole; "" clears it.
	ReviewText *string `json:"reviewText,omitempty"`
	// What they said about each set, by DJ (each on the lineup already);
	// DJs left out keep theirs, and an empty reviewText clears it.
	Lineup []lineupEntryInput `json:"lineup,omitempty"`
	// Replaces the tracks, in order: a track already on the night is given
	// by its id (keeping its song, suggestions and clip, with djId and note
	// as given), a new one as when logging. Tracks left out are deleted.
	Tracks []updateTrackInput `json:"tracks,omitempty"`
	// Replaces the descriptive tags; [] clears them.
	Tags []string `json:"tags,omitempty"`
}

// A track in an edited night: one already on it (id, with djId and note;
// the rest is ignored), or a new one, given as in trackInput.
type updateTrackInput struct {
	ID         *string `json:"id,omitempty"`
	DjID       *string `json:"djId,omitempty"`
	Source     string  `json:"source,omitempty"`
	ExternalID *string `json:"externalId,omitempty"`
	URL        *string `json:"url,omitempty"`
	Title      *string `json:"title,omitempty"`
	Artist     *string `json:"artist,omitempty"`
	ArtworkURL *string `json:"artworkUrl,omitempty"`
	Note       *string `json:"note,omitempty"`
}

func (t updateTrackInput) asNew() trackInput {
	return trackInput{DjID: t.DjID, Source: t.Source, ExternalID: t.ExternalID, URL: t.URL, Title: t.Title, Artist: t.Artist, ArtworkURL: t.ArtworkURL, Note: t.Note}
}

// validatedEdit is an updateReviewRequest checked against the night it edits.
type validatedEdit struct {
	reviewText *string
	lineup     []queries.LineupInput
	tracks     []queries.TrackEdit
	tagNames   []string
}

// validate checks req against the night's lineup and its current tracks,
// returning what to save or a 400 message.
func (req updateReviewRequest) validate(onLineup map[string]bool, current map[string]db.ReviewTrack) (v validatedEdit, errMsg string) {
	var texts []string
	if req.ReviewText != nil {
		v.reviewText = nonEmpty(req.ReviewText)
		if msg := validateReviewText(v.reviewText); msg != "" {
			return v, msg
		}
		texts = append(texts, deref(v.reviewText))
	}
	seen := map[string]bool{}
	for _, e := range req.Lineup {
		if !onLineup[e.DjID] {
			return v, "a DJ isn't on this night's lineup"
		}
		if seen[e.DjID] {
			return v, "a DJ is in the lineup twice"
		}
		seen[e.DjID] = true
		text := nonEmpty(e.ReviewText)
		if msg := validateReviewText(text); msg != "" {
			return v, msg
		}
		v.lineup = append(v.lineup, queries.LineupInput{DjID: e.DjID, ReviewText: text})
		texts = append(texts, deref(text))
	}
	if req.Tracks != nil {
		if len(req.Tracks) > maxTracks {
			return v, "too many tracks"
		}
		v.tracks = []queries.TrackEdit{}
		kept := map[string]bool{}
		for _, t := range req.Tracks {
			if t.ID == nil {
				in, msg := t.asNew().validate(onLineup)
				if msg != "" {
					return v, msg
				}
				v.tracks = append(v.tracks, queries.TrackEdit{Input: in})
				texts = append(texts, deref(in.Title), deref(in.Artist), deref(in.Note))
				continue
			}
			was, ok := current[*t.ID]
			if !ok || kept[*t.ID] {
				return v, "a track isn't on this night"
			}
			kept[*t.ID] = true
			if t.DjID != nil && !onLineup[*t.DjID] {
				return v, "a track's DJ isn't on the lineup"
			}
			note := nonEmpty(t.Note)
			if was.Title == nil && note == nil {
				return v, "an ID needs a note about it"
			}
			if len(deref(note)) > 500 {
				return v, "a track's note is too long"
			}
			v.tracks = append(v.tracks, queries.TrackEdit{ID: t.ID, Input: queries.TrackInput{DjID: t.DjID, Note: note}})
			texts = append(texts, deref(note))
		}
	}
	if req.Tags != nil {
		names, err := domain.NormalizeTags(req.Tags)
		if err != nil {
			return v, err.Error()
		}
		v.tagNames = names
		texts = append(texts, names...)
	}
	if domain.IsObjectionable(texts...) {
		return v, domain.ErrObjectionable.Error()
	}
	return v, ""
}

// UpdateReview godoc
//
//	@Summary		Edit a night out owned by the caller: what they wrote about it and each set, day or night, tracks, tags and who was there (404, never 403, if not owned/found)
//	@Description	Fields left out stay as they are. The event, venue, date and lineup are fixed once logged.
//	@Tags			reviews
//	@Accept			json
//	@Produce		json
//	@Param			id		path		string				true	"review id"
//	@Param			body	body		updateReviewRequest	true	"what changed"
//	@Success		200		{object}	ReviewDTO
//	@Failure		400		{object}	errorEnvelope
//	@Failure		401		{object}	errorEnvelope
//	@Failure		404		{object}	errorEnvelope
//	@Security		BearerAuth
//	@Router			/api/reviews/{id} [patch]
func (h *Handlers) UpdateReview(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	var req updateReviewRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	review, ok := h.requireOwnedReview(ctx, w, id, user.ID)
	if !ok {
		return
	}

	var taggedIDs []string
	if req.TaggedUserIDs != nil {
		ids, _, errMsg, err := h.validateTaggedUsers(ctx, user.ID, req.TaggedUserIDs)
		if err != nil {
			InternalError(w, err)
			return
		}
		if errMsg != "" {
			BadRequest(w, errMsg)
			return
		}
		taggedIDs = ids
	}

	lineups, err := queries.GetLineupsByReviewIDs(ctx, h.Pool, []string{id})
	if err != nil {
		InternalError(w, err)
		return
	}
	onLineup := map[string]bool{}
	for _, e := range lineups[id] {
		onLineup[e.Dj.ID] = true
	}
	current := map[string]db.ReviewTrack{}
	if req.Tracks != nil {
		tracks, err := queries.GetTracksByReviewIDs(ctx, h.Pool, []string{id})
		if err != nil {
			InternalError(w, err)
			return
		}
		for _, t := range tracks[id] {
			current[t.ID] = t
		}
	}
	v, errMsg := req.validate(onLineup, current)
	if errMsg != "" {
		BadRequest(w, errMsg)
		return
	}

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		InternalError(w, err)
		return
	}
	defer tx.Rollback(ctx)

	if req.IsDay != nil || req.IsNight != nil || req.ReviewText != nil {
		isDay, isNight, text := review.IsDay, review.IsNight, review.ReviewText
		if req.IsDay != nil || req.IsNight != nil {
			isDay = req.IsDay != nil && *req.IsDay
			isNight = (req.IsNight != nil && *req.IsNight) || !isDay
		}
		if req.ReviewText != nil {
			text = v.reviewText
		}
		if err := queries.UpdateReviewNight(ctx, tx, id, isDay, isNight, text); err != nil {
			InternalError(w, err)
			return
		}
	}
	if err := queries.SetLineupReviewTexts(ctx, tx, id, v.lineup); err != nil {
		InternalError(w, err)
		return
	}
	if v.tracks != nil {
		if err := queries.ReplaceReviewTracks(ctx, tx, id, v.tracks); err != nil {
			InternalError(w, err)
			return
		}
	}
	if req.Tags != nil {
		if err := queries.SetReviewTagLinks(ctx, tx, id, user.ID, v.tagNames); err != nil {
			InternalError(w, err)
			return
		}
	}
	if req.TaggedUserIDs != nil {
		if err := queries.SetReviewTags(ctx, tx, id, taggedIDs); err != nil {
			InternalError(w, err)
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		InternalError(w, err)
		return
	}
	if req.TaggedUserIDs != nil {
		h.notifyTagged(user, id, taggedIDs)
	}

	updated, err := queries.GetReviewByID(ctx, h.Pool, id)
	if err != nil {
		InternalError(w, err)
		return
	}
	dtos, err := h.hydrateReviews(ctx, []db.Review{*updated}, &user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, dtos[0])
}

// GetReviewByID godoc
//
//	@Summary	Get a night out with its lineup and DJ reviews, engagement, tags and tagged friends
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"review id"
//	@Success	200	{object}	ReviewDTO
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/reviews/{id} [get]
func (h *Handlers) GetReviewByID(w http.ResponseWriter, r *http.Request) {
	review, ok := h.reviewParam(w, r)
	if !ok {
		return
	}
	currentUserID := optionalUserID(r)

	dtos, err := h.hydrateReviews(r.Context(), []db.Review{*review}, currentUserID)
	if err != nil {
		InternalError(w, err)
		return
	}
	dto := dtos[0]
	if currentUserID != nil && slices.ContainsFunc(dto.TaggedUsers, func(u db.User) bool { return u.ID == *currentUserID }) {
		logged, err := queries.HasLoggedSameNight(r.Context(), h.Pool, *currentUserID, review.ID)
		if err != nil {
			InternalError(w, err)
			return
		}
		dto.ViewerLoggedNight = &logged
	}

	WriteJSON(w, http.StatusOK, dto)
}

// ListReviewsByUser godoc
//
//	@Summary	List a user's nights out, cursor-paginated by seenAt desc
//	@Tags		reviews
//	@Produce	json
//	@Param		username	path		string	true	"username"
//	@Param		cursor		query		string	false	"pagination cursor (RFC3339 seenAt of the last item)"
//	@Param		limit		query		int		false	"page size, 1-50, default 20"
//	@Success	200			{object}	PaginatedReviews
//	@Failure	404			{object}	errorEnvelope
//	@Router		/api/users/{username}/reviews [get]
func (h *Handlers) ListReviewsByUser(w http.ResponseWriter, r *http.Request) {
	username := chi.URLParam(r, "username")

	u, err := queries.GetUserByUsername(r.Context(), h.Pool, username)
	user, ok := fetchOr404(w, u, err)
	if !ok {
		return
	}

	limit := queryLimit(r, 20, 50)
	cursor := queryTimeCursor(r, "cursor")

	reviews, err := queries.ListReviewsByUser(r.Context(), h.Pool, user.ID, cursor, limit)
	if err != nil {
		InternalError(w, err)
		return
	}
	h.writeReviewPage(w, r, reviews, nextSeenAtCursor(reviews, limit))
}

// writeReviewPage writes a page of reviews, leaving out any by users hidden
// from the caller.
func (h *Handlers) writeReviewPage(w http.ResponseWriter, r *http.Request, reviews []db.Review, nextCursor *string) {
	dtos, ok := h.visibleReviews(w, r, reviews)
	if !ok {
		return
	}
	WriteJSON(w, http.StatusOK, PaginatedReviews{Items: dtos, NextCursor: nextCursor})
}

// visibleReviews hydrates reviews for the caller, leaving out any by users
// hidden from them; it writes the error itself on failure.
func (h *Handlers) visibleReviews(w http.ResponseWriter, r *http.Request, reviews []db.Review) ([]ReviewDTO, bool) {
	currentUserID := optionalUserID(r)
	hidden, err := h.hiddenUsers(r.Context(), currentUserID)
	if err != nil {
		InternalError(w, err)
		return nil, false
	}
	dtos, err := h.hydrateReviews(r.Context(), withoutHidden(reviews, hidden), currentUserID)
	if err != nil {
		InternalError(w, err)
		return nil, false
	}
	return dtos, true
}
