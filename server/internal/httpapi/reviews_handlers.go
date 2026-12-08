package httpapi

import (
	"context"
	"errors"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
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
type updateReviewRequest struct {
	// Replaces the tagged friends; [] clears them.
	TaggedUserIDs []string `json:"taggedUserIds"`
}

type UpdateReviewResponse struct {
	TaggedUsers []db.User `json:"taggedUsers"`
}

// UpdateReview godoc
//
//	@Summary		Change who was tagged as being at a night out owned by the caller (404, never 403, if not owned/found)
//	@Description	The rest of a review - event, venue, date, lineup, text and tags - is fixed once logged.
//	@Tags			reviews
//	@Accept			json
//	@Produce		json
//	@Param			id		path		string				true	"review id"
//	@Param			body	body		updateReviewRequest	true	"who was there"
//	@Success		200		{object}	UpdateReviewResponse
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
	if err := DecodeJSON(r, &req); err != nil || req.TaggedUserIDs == nil {
		BadRequest(w, "taggedUserIds is required")
		return
	}
	userIDs, users, errMsg, err := h.validateTaggedUsers(ctx, user.ID, req.TaggedUserIDs)
	if err != nil {
		InternalError(w, err)
		return
	}
	if errMsg != "" {
		BadRequest(w, errMsg)
		return
	}
	if _, ok := h.requireOwnedReview(ctx, w, id, user.ID); !ok {
		return
	}
	if err := queries.SetReviewTags(ctx, h.Pool, id, userIDs); err != nil {
		InternalError(w, err)
		return
	}
	h.notifyTagged(user, id, userIDs)

	tagged := make([]db.User, 0, len(userIDs))
	for _, uid := range userIDs {
		tagged = append(tagged, users[uid])
	}
	WriteJSON(w, http.StatusOK, UpdateReviewResponse{TaggedUsers: tagged})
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
