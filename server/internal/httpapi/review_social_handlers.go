package httpapi

import (
	"context"
	"errors"
	"net/http"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// LikeReview godoc
//
//	@Summary	Like a night out
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"review id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	403	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/reviews/{id}/like [post]
func (h *Handlers) LikeReview(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	review, ok := h.reviewParam(w, r)
	if !ok || h.blockedWith(r.Context(), w, user.ID, review.UserID) {
		return
	}

	isNew, err := queries.LikeReview(r.Context(), h.Pool, review.ID, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	if isNew {
		h.notifyLike(user, review.ID)
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// UnlikeReview godoc
//
//	@Summary	Unlike a night out
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"review id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/reviews/{id}/like [delete]
func (h *Handlers) UnlikeReview(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}

	if err := queries.UnlikeReview(r.Context(), h.Pool, id, user.ID); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// ListReviewLikes godoc
//
//	@Summary	List the users who liked a night out, latest first
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path	string	true	"review id"
//	@Success	200	{array}	db.User
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/reviews/{id}/likes [get]
func (h *Handlers) ListReviewLikes(w http.ResponseWriter, r *http.Request) {
	review, ok := h.reviewParam(w, r)
	if !ok {
		return
	}
	likers, err := queries.GetReviewLikers(r.Context(), h.Pool, review.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	hidden, err := h.hiddenUsers(r.Context(), optionalUserID(r))
	if err != nil {
		InternalError(w, err)
		return
	}
	visible := make([]db.User, 0, len(likers))
	for _, u := range likers {
		if !hidden[u.ID] {
			visible = append(visible, u)
		}
	}
	WriteJSON(w, http.StatusOK, visible)
}

// ListComments godoc
//
//	@Summary	List the comments on a night out, oldest first
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path	string	true	"review id"
//	@Success	200	{array}	db.ReviewComment
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/reviews/{id}/comments [get]
func (h *Handlers) ListComments(w http.ResponseWriter, r *http.Request) {
	review, ok := h.reviewParam(w, r)
	if !ok {
		return
	}
	comments, err := queries.ListComments(r.Context(), h.Pool, review.ID, optionalUserID(r))
	if err != nil {
		InternalError(w, err)
		return
	}
	hidden, err := h.hiddenUsers(r.Context(), optionalUserID(r))
	if err != nil {
		InternalError(w, err)
		return
	}
	visible := make([]db.ReviewComment, 0, len(comments))
	for _, c := range comments {
		if !hidden[c.UserID] {
			visible = append(visible, c)
		}
	}
	WriteJSON(w, http.StatusOK, visible)
}

type addCommentRequest struct {
	Body string `json:"body"`
}

// AddComment godoc
//
//	@Summary	Comment on a night out
//	@Tags		reviews
//	@Accept		json
//	@Produce	json
//	@Param		id		path		string				true	"review id"
//	@Param		body	body		addCommentRequest	true	"comment body"
//	@Success	200		{object}	db.ReviewComment
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Failure	403		{object}	errorEnvelope
//	@Failure	404		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/reviews/{id}/comments [post]
func (h *Handlers) AddComment(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	review, ok := h.reviewParam(w, r)
	if !ok || h.blockedWith(r.Context(), w, user.ID, review.UserID) {
		return
	}

	var req addCommentRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	if req.Body == "" || len(req.Body) > 500 {
		BadRequest(w, "body must be 1-500 characters")
		return
	}
	if domain.IsObjectionable(req.Body) {
		BadRequest(w, domain.ErrObjectionable.Error())
		return
	}

	comment, err := queries.AddComment(r.Context(), h.Pool, review.ID, user.ID, req.Body)
	if err != nil {
		InternalError(w, err)
		return
	}
	// Attach the caller's own row directly, avoiding an extra query, so the
	// response has the same shape as ListComments' items.
	comment.User = user
	h.notifyComment(user, comment)

	WriteJSON(w, http.StatusOK, comment)
}

// requireOwnedComment loads a comment and 404s (never 403) if it doesn't
// exist or isn't owned by the caller — same existence/ownership contract as
// requireOwnedReview.
func (h *Handlers) requireOwnedComment(ctx context.Context, w http.ResponseWriter, id, userID string) (*db.ReviewComment, bool) {
	comment, err := queries.GetCommentByID(ctx, h.Pool, id)
	if errors.Is(err, queries.ErrNotFound) || (comment != nil && comment.UserID != userID) {
		NotFound(w)
		return nil, false
	}
	if err != nil {
		InternalError(w, err)
		return nil, false
	}
	return comment, true
}

// LikeComment godoc
//
//	@Summary	Like a comment on a night out
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"comment id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	403	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/comments/{id}/like [post]
func (h *Handlers) LikeComment(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	comment, err := queries.GetCommentByID(r.Context(), h.Pool, id)
	if errors.Is(err, queries.ErrNotFound) {
		NotFound(w)
		return
	}
	if err != nil {
		InternalError(w, err)
		return
	}
	if h.blockedWith(r.Context(), w, user.ID, comment.UserID) {
		return
	}
	// Liking a comment on a night whose poster blocked you (or you them)
	// is as off-limits as commenting on it.
	review, err := queries.GetReviewByID(r.Context(), h.Pool, comment.ReviewID)
	if err != nil {
		InternalError(w, err)
		return
	}
	if h.blockedWith(r.Context(), w, user.ID, review.UserID) {
		return
	}

	isNew, err := queries.LikeComment(r.Context(), h.Pool, comment.ID, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	if isNew {
		h.notifyCommentLike(user, comment)
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// UnlikeComment godoc
//
//	@Summary	Unlike a comment on a night out
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"comment id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/comments/{id}/like [delete]
func (h *Handlers) UnlikeComment(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}

	if err := queries.UnlikeComment(r.Context(), h.Pool, id, user.ID); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// DeleteComment godoc
//
//	@Summary	Delete a comment owned by the caller (404, never 403, if not owned/found)
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"comment id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/comments/{id} [delete]
func (h *Handlers) DeleteComment(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}

	if _, ok := h.requireOwnedComment(r.Context(), w, id, user.ID); !ok {
		return
	}

	if err := queries.DeleteComment(r.Context(), h.Pool, id); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}
