package httpapi

import (
	"net/http"
	"strings"

	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

type NotificationsResponse struct {
	Items      []queries.Notification `json:"items"`
	NextCursor *string                `json:"nextCursor"`
}

type UnreadNotificationsResponse struct {
	Count int `json:"count"`
}

// legacyNotificationTypes are the types builds up to 1.2.2 (iOS build 47)
// can show. Those builds send no `types` and crash on a notification of a
// type they don't know (they look its icon up by type), so they only get
// these. Never add to this list: a new type reaches only apps that say they
// show it.
var legacyNotificationTypes = []string{"follow", "like", "comment", "tag", "id_suggested", "id_accepted", "here_too"}

// shownNotificationTypes is the `types` an app asked for, or the legacy set
// when it didn't say.
func shownNotificationTypes(r *http.Request) []string {
	raw := r.URL.Query().Get("types")
	if raw == "" {
		return legacyNotificationTypes
	}
	types := []string{}
	for _, t := range strings.Split(raw, ",") {
		if t = strings.TrimSpace(t); t != "" {
			types = append(types, t)
		}
	}
	return types
}

// ListNotifications godoc
//
//	@Summary	The caller's notifications (follows, likes, comments, being tagged), newest first
//	@Tags		notifications
//	@Produce	json
//	@Param		cursor	query		string	false	"pagination cursor (opaque, encodes the last item's createdAt)"
//	@Param		limit	query		int		false	"page size, 1-50, default 30"
//	@Param		types	query		string	false	"comma-separated notification types the app can show; left out, only those every released build knows"
//	@Success	200		{object}	NotificationsResponse
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/notifications [get]
func (h *Handlers) ListNotifications(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	limit := queryLimit(r, 30, 50)
	cursor := domain.DecodeCursor(r.URL.Query().Get("cursor"))

	items, err := queries.ListNotifications(r.Context(), h.Pool, user.ID, shownNotificationTypes(r), cursor.CreatedAt, limit)
	if err != nil {
		InternalError(w, err)
		return
	}
	var nextCursor *string
	if len(items) >= limit {
		enc := domain.EncodeCursor(domain.Cursor{CreatedAt: &items[len(items)-1].CreatedAt})
		nextCursor = &enc
	}
	WriteJSON(w, http.StatusOK, NotificationsResponse{Items: items, NextCursor: nextCursor})
}

// CountUnreadNotifications godoc
//
//	@Summary	How many of the caller's notifications came in since they last marked them seen
//	@Tags		notifications
//	@Produce	json
//	@Param		types	query		string	false	"comma-separated notification types the app can show; left out, only those every released build knows"
//	@Success	200	{object}	UnreadNotificationsResponse
//	@Failure	401	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/notifications/unread-count [get]
func (h *Handlers) CountUnreadNotifications(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	count, err := queries.CountUnreadNotifications(r.Context(), h.Pool, user.ID, shownNotificationTypes(r))
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, UnreadNotificationsResponse{Count: count})
}

// MarkNotificationsSeen godoc
//
//	@Summary	Mark all of the caller's notifications read
//	@Tags		notifications
//	@Produce	json
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/notifications/seen [post]
func (h *Handlers) MarkNotificationsSeen(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	if err := queries.MarkNotificationsSeen(r.Context(), h.Pool, user.ID); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}
