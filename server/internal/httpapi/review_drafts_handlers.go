package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// Drafts are the log form's state as the app left it: private, and opaque
// to the server beyond being a JSON object of a sane size.
const (
	// A night with a long review, a full RA lineup and ten tracks is tens
	// of KB.
	maxReviewDraftBytes = 200 << 10
	// Plenty for a festival weekend's worth of unfinished nights.
	maxReviewDrafts = 50
)

type saveReviewDraftRequest struct {
	// The log form's state, in the app's own (versioned) shape: a JSON
	// object, as text.
	Data string `json:"data"`
}

// ListReviewDrafts godoc
//
//	@Summary	The caller's unfinished nights, the last worked on first
//	@Tags		reviews
//	@Produce	json
//	@Success	200	{array}		queries.ReviewDraft
//	@Failure	401	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/review-drafts [get]
func (h *Handlers) ListReviewDrafts(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	drafts, err := queries.ListReviewDrafts(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(drafts))
}

// SaveReviewDraft godoc
//
//	@Summary	Save an unfinished night (created on first save, replaced after; the app makes the id)
//	@Tags		reviews
//	@Accept		json
//	@Produce	json
//	@Param		id		path		string					true	"draft id (a uuid the app made)"
//	@Param		body	body		saveReviewDraftRequest	true	"the log form's state"
//	@Success	200		{object}	queries.ReviewDraft
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Failure	404		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/review-drafts/{id} [put]
func (h *Handlers) SaveReviewDraft(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	var req saveReviewDraftRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	if msg := validateReviewDraftData(req.Data); msg != "" {
		BadRequest(w, msg)
		return
	}

	exists, err := queries.ReviewDraftExists(r.Context(), h.Pool, user.ID, id)
	if err != nil {
		InternalError(w, err)
		return
	}
	if !exists {
		n, err := queries.CountReviewDrafts(r.Context(), h.Pool, user.ID)
		if err != nil {
			InternalError(w, err)
			return
		}
		if n >= maxReviewDrafts {
			BadRequest(w, fmt.Sprintf("you can keep up to %d drafts: post or delete one first", maxReviewDrafts))
			return
		}
	}

	saved, err := queries.SaveReviewDraft(r.Context(), h.Pool, user.ID, id, req.Data)
	draft, ok := fetchOr404(w, saved, err)
	if !ok {
		return
	}
	WriteJSON(w, http.StatusOK, draft)
}

// DeleteReviewDraft godoc
//
//	@Summary	Throw away an unfinished night (or drop it once it's posted)
//	@Tags		reviews
//	@Produce	json
//	@Param		id	path		string	true	"draft id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/review-drafts/{id} [delete]
func (h *Handlers) DeleteReviewDraft(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	if err := queries.DeleteReviewDraft(r.Context(), h.Pool, user.ID, id); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// validateReviewDraftData returns what's wrong with a draft's data, or "":
// it must be a JSON object of at most maxReviewDraftBytes, and the text in
// it passes the content filter like anything else people write.
func validateReviewDraftData(data string) string {
	trimmed := strings.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return "data must be an object"
	}
	if len(trimmed) > maxReviewDraftBytes {
		return "draft is too large"
	}
	var v any
	if err := json.Unmarshal([]byte(trimmed), &v); err != nil {
		return "data must be an object"
	}
	if domain.IsObjectionable(jsonStrings(v, nil)...) {
		return domain.ErrObjectionable.Error()
	}
	return ""
}

// jsonStrings appends every string value in a decoded JSON value to out.
func jsonStrings(v any, out []string) []string {
	switch v := v.(type) {
	case string:
		out = append(out, v)
	case []any:
		for _, e := range v {
			out = jsonStrings(e, out)
		}
	case map[string]any:
		for _, e := range v {
			out = jsonStrings(e, out)
		}
	}
	return out
}
