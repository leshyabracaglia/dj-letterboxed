package httpapi

import (
	"errors"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

var usernameRe = regexp.MustCompile(`^[a-z0-9_]{3,32}$`)

// The longest a profile's city can be.
const maxCityLen = 60

// Referenced only by swag doc comments below (@Success/@Param types) -
// keeps the import resolvable for OpenAPI generation without an unused
// import error.
var _ db.User

// Me godoc
//
//	@Summary	Get the caller's own user row
//	@Tags		users
//	@Produce	json
//	@Success	200	{object}	db.User
//	@Failure	401	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/me [get]
func (h *Handlers) Me(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	WriteJSON(w, http.StatusOK, user)
}

// SearchUsers godoc
//
//	@Summary	Search users by username or display name, most-followed first
//	@Tags		users
//	@Produce	json
//	@Param		q		query	string	false	"name search; omit for the most-followed users"
//	@Param		limit	query	int		false	"max results, 1-50, default 20"
//	@Success	200		{array}	db.User
//	@Router		/api/users/search [get]
func (h *Handlers) SearchUsers(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	users, err := queries.SearchUsers(r.Context(), h.Pool, q, queryLimit(r, 20, 50))
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(users))
}

// SuggestedUsers godoc
//
//	@Summary	People followed by people the caller follows, most shared connections first
//	@Tags		users
//	@Produce	json
//	@Param		limit	query	int		false	"max results, 1-50, default 20"
//	@Success	200		{array}	queries.SuggestedUser
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/me/suggested [get]
func (h *Handlers) SuggestedUsers(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	users, err := queries.SuggestedUsers(r.Context(), h.Pool, user.ID, queryLimit(r, 20, 50))
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(users))
}

// GetUserByUsername godoc
//
//	@Summary	Get a user's profile by username, with follow/review counts
//	@Tags		users
//	@Produce	json
//	@Param		username	path		string	true	"username"
//	@Success	200			{object}	UserProfileResponse
//	@Failure	404			{object}	errorEnvelope
//	@Router		/api/users/{username} [get]
func (h *Handlers) GetUserByUsername(w http.ResponseWriter, r *http.Request) {
	username := chi.URLParam(r, "username")

	u, err := queries.GetUserByUsername(r.Context(), h.Pool, username)
	user, ok := fetchOr404(w, u, err)
	if !ok {
		return
	}

	counts, err := queries.GetProfileCounts(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, UserProfileResponse{
		User:           *user,
		ReviewCount:    counts.Nights,
		FollowerCount:  counts.Followers,
		FollowingCount: counts.Following,
	})
}

// GetUserStats godoc
//
//	@Summary	Get a user's review stats: totals, most-seen and recently seen DJs, their passport of venues and favorite venues
//	@Tags		users
//	@Produce	json
//	@Param		username	path		string	true	"username"
//	@Success	200			{object}	UserStatsResponse
//	@Failure	404			{object}	errorEnvelope
//	@Router		/api/users/{username}/stats [get]
func (h *Handlers) GetUserStats(w http.ResponseWriter, r *http.Request) {
	username := chi.URLParam(r, "username")

	u, err := queries.GetUserByUsername(r.Context(), h.Pool, username)
	user, ok := fetchOr404(w, u, err)
	if !ok {
		return
	}

	totals, err := queries.GetUserTotals(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	topDjs, err := queries.GetTopDjsForUser(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	recentDjs, err := queries.GetRecentDjsForUser(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	passport, favoriteVenues, err := h.passportAndFavorites(r.Context(), user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, UserStatsResponse{
		TotalReviews:   totals.Nights,
		UniqueDjs:      totals.UniqueDjs,
		TopDjs:         orEmpty(topDjs),
		RecentDjs:      orEmpty(recentDjs),
		Passport:       orEmpty(passport),
		FavoriteVenues: orEmpty(favoriteVenues),
	})
}

// GetUserSeenDjs godoc
//
//	@Summary	List every DJ a user has seen, most recently seen first (the stats carry only the first few)
//	@Tags		users
//	@Produce	json
//	@Param		username	path		string	true	"username"
//	@Success	200			{object}	SeenDjsResponse
//	@Failure	404			{object}	errorEnvelope
//	@Router		/api/users/{username}/djs [get]
func (h *Handlers) GetUserSeenDjs(w http.ResponseWriter, r *http.Request) {
	u, err := queries.GetUserByUsername(r.Context(), h.Pool, chi.URLParam(r, "username"))
	user, ok := fetchOr404(w, u, err)
	if !ok {
		return
	}
	djs, err := queries.GetSeenDjsForUser(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SeenDjsResponse{Items: orEmpty(djs)})
}

type updateProfileRequest struct {
	Username    *string `json:"username,omitempty"`
	DisplayName *string `json:"displayName,omitempty"`
	Bio         *string `json:"bio,omitempty"`
	AvatarURL   *string `json:"avatarUrl,omitempty"`
	// Where they're based ("Brooklyn"); "" clears it.
	City *string `json:"city,omitempty"`
}

// UpdateProfile godoc
//
//	@Summary	Update the caller's own profile
//	@Tags		users
//	@Accept		json
//	@Produce	json
//	@Param		body	body		updateProfileRequest	true	"fields to update"
//	@Success	200		{object}	db.User
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Failure	409		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/me [patch]
func (h *Handlers) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}

	var req updateProfileRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	if req.Username != nil && !usernameRe.MatchString(*req.Username) {
		BadRequest(w, "username must be 3-32 characters: lowercase letters, numbers, underscores")
		return
	}
	if req.City != nil {
		city := strings.TrimSpace(*req.City)
		if len([]rune(city)) > maxCityLen {
			BadRequest(w, "city must be at most 60 characters")
			return
		}
		req.City = &city
	}
	if domain.IsObjectionable(deref(req.Username), deref(req.DisplayName), deref(req.Bio), deref(req.City)) {
		BadRequest(w, domain.ErrObjectionable.Error())
		return
	}

	updated, err := queries.UpdateUserProfile(r.Context(), h.Pool, user.ID, req.Username, req.DisplayName, req.Bio, req.AvatarURL, req.City)
	if err != nil {
		if errors.Is(err, queries.ErrUsernameTaken) {
			WriteError(w, http.StatusConflict, "USERNAME_TAKEN", "that username is already taken")
			return
		}
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, updated)
}

// usernameCheck says whether a username can be taken: `valid` is the format
// (3-32 lowercase letters, numbers, underscores, nothing objectionable),
// `available` that it's valid and nobody else has it.
type usernameCheck struct {
	Username  string `json:"username"`
	Valid     bool   `json:"valid"`
	Available bool   `json:"available"`
}

// CheckUsername godoc
//
//	@Summary	Whether a username is free for the caller to take (onboarding's live check); the caller's own counts as free
//	@Tags		users
//	@Produce	json
//	@Param		username	query		string	true	"the username to check, lowercase"
//	@Success	200			{object}	usernameCheck
//	@Failure	401			{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/username-check [get]
func (h *Handlers) CheckUsername(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	username := r.URL.Query().Get("username")
	check := usernameCheck{Username: username}
	check.Valid = usernameRe.MatchString(username) && !domain.IsObjectionable(username)
	if check.Valid {
		taken, err := queries.UsernameTaken(r.Context(), h.Pool, username, user.ID)
		if err != nil {
			InternalError(w, err)
			return
		}
		check.Available = !taken
	}
	WriteJSON(w, http.StatusOK, check)
}

// GetSettings godoc
//
//	@Summary	Get the caller's own settings
//	@Tags		users
//	@Produce	json
//	@Success	200	{object}	queries.UserSettings
//	@Failure	401	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/me/settings [get]
func (h *Handlers) GetSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	settings, err := queries.GetUserSettings(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, settings)
}

type updateSettingsRequest struct {
	// Whether to get a push when people you follow log nights while you've
	// been away.
	ReengagePush *bool `json:"reengagePush,omitempty"`
	// The "What's new" sheet version just closed. It only ever moves
	// forward, so an older build can't make a newer sheet show again.
	WhatsNewSeen *int `json:"whatsNewSeen,omitempty"`
}

// UpdateSettings godoc
//
//	@Summary	Change the caller's own settings; omitted ones stay as they are
//	@Tags		users
//	@Accept		json
//	@Produce	json
//	@Param		body	body		updateSettingsRequest	true	"settings to change"
//	@Success	200		{object}	queries.UserSettings
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/me/settings [patch]
func (h *Handlers) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	var req updateSettingsRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	settings, err := queries.UpdateUserSettings(r.Context(), h.Pool, user.ID, req.ReengagePush, req.WhatsNewSeen)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, settings)
}

// Follow godoc
//
//	@Summary	Follow a user
//	@Tags		follows
//	@Produce	json
//	@Param		userId	path		string	true	"user id to follow"
//	@Success	200		{object}	SuccessResponse
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/follows/{userId} [post]
func (h *Handlers) Follow(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	targetID, ok := uuidParam(w, r, "userId")
	if !ok {
		return
	}
	if targetID == user.ID {
		BadRequest(w, "cannot follow yourself")
		return
	}
	if h.blockedWith(r.Context(), w, user.ID, targetID) {
		return
	}

	isNew, err := queries.Follow(r.Context(), h.Pool, user.ID, targetID)
	if errors.Is(err, queries.ErrNotFound) {
		NotFound(w)
		return
	}
	if err != nil {
		InternalError(w, err)
		return
	}
	if isNew {
		h.notifyFollow(user, targetID)
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// Unfollow godoc
//
//	@Summary	Unfollow a user
//	@Tags		follows
//	@Produce	json
//	@Param		userId	path		string	true	"user id to unfollow"
//	@Success	200		{object}	SuccessResponse
//	@Failure	401		{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/follows/{userId} [delete]
func (h *Handlers) Unfollow(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	targetID, ok := uuidParam(w, r, "userId")
	if !ok {
		return
	}

	if err := queries.Unfollow(r.Context(), h.Pool, user.ID, targetID); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// GetFollowers godoc
//
//	@Summary	List the users who follow the given user
//	@Tags		follows
//	@Produce	json
//	@Param		userId	path	string	true	"user id"
//	@Success	200		{array}	db.User
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/users/{userId}/followers [get]
func (h *Handlers) GetFollowers(w http.ResponseWriter, r *http.Request) {
	userID, ok := uuidParam(w, r, "userId")
	if !ok {
		return
	}
	followers, err := queries.GetFollowers(r.Context(), h.Pool, userID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(followers))
}

// GetFollowing godoc
//
//	@Summary	List the users the given user follows
//	@Tags		follows
//	@Produce	json
//	@Param		userId	path	string	true	"user id"
//	@Success	200		{array}	db.User
//	@Failure	404	{object}	errorEnvelope
//	@Router		/api/users/{userId}/following [get]
func (h *Handlers) GetFollowing(w http.ResponseWriter, r *http.Request) {
	userID, ok := uuidParam(w, r, "userId")
	if !ok {
		return
	}
	following, err := queries.GetFollowing(r.Context(), h.Pool, userID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(following))
}
