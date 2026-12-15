package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

// trackPostsLimit caps how many track posts one list returns: a profile's
// or feed's since its oldest night loaded, or the latest ones.
const trackPostsLimit = 50

// A track you love or have had on repeat, posted on its own. Given like a
// track on a night (see trackInput): a source and externalId from the
// search or a pasted link, with its url and artworkUrl, or typed in as
// source "manual". It needs a title (an unidentified ID belongs on the
// night it was heard); the note is optional.
type createTrackPostRequest struct {
	Source     string  `json:"source"`
	ExternalID *string `json:"externalId,omitempty"`
	URL        *string `json:"url,omitempty"`
	Title      string  `json:"title"`
	Artist     *string `json:"artist,omitempty"`
	ArtworkURL *string `json:"artworkUrl,omitempty"`
	Note       *string `json:"note,omitempty"`
}

// validate returns the post ready to save, or a 400 message.
func (req createTrackPostRequest) validate() (queries.TrackPostInput, string) {
	title := strings.TrimSpace(req.Title)
	if title == "" {
		return queries.TrackPostInput{}, "a track needs a title"
	}
	t, msg := trackInput{
		Source: req.Source, ExternalID: req.ExternalID, URL: req.URL, Title: &title,
		Artist: req.Artist, ArtworkURL: req.ArtworkURL, Note: req.Note,
	}.validate(nil)
	if msg != "" {
		return queries.TrackPostInput{}, msg
	}
	if domain.IsObjectionable(*t.Title, deref(t.Artist), deref(t.Note)) {
		return queries.TrackPostInput{}, domain.ErrObjectionable.Error()
	}
	return queries.TrackPostInput{
		Source: t.Source, ExternalID: t.ExternalID, URL: t.URL, Title: *t.Title,
		Artist: t.Artist, ArtworkURL: t.ArtworkURL, Note: t.Note,
	}, ""
}

// CreateTrackPost godoc
//
//	@Summary	Post a track you love or have had on repeat, for your profile and your followers' feeds
//	@Tags		track-posts
//	@Accept		json
//	@Produce	json
//	@Param		body	body		createTrackPostRequest	true	"the track, and a note on it"
//	@Success	201		{object}	queries.TrackPost
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/track-posts [post]
func (h *Handlers) CreateTrackPost(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	var req createTrackPostRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	in, msg := req.validate()
	if msg != "" {
		BadRequest(w, msg)
		return
	}
	post, err := queries.CreateTrackPost(r.Context(), h.Pool, user.ID, in)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusCreated, post)
}

// DeleteTrackPost godoc
//
//	@Summary	Delete one of your track posts
//	@Tags		track-posts
//	@Produce	json
//	@Param		id	path		string	true	"track post id"
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Failure	404	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/track-posts/{id} [delete]
func (h *Handlers) DeleteTrackPost(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	id, ok := uuidParam(w, r, "id")
	if !ok {
		return
	}
	err := queries.DeleteTrackPost(r.Context(), h.Pool, id, user.ID)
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

// ListUserTrackPosts godoc
//
//	@Summary	A user's track posts, newest first, for their profile to show between nights; empty if they and the caller have blocked each other
//	@Tags		track-posts
//	@Produce	json
//	@Param		username	path		string	true	"username"
//	@Param		since		query		string	false	"only posts at or after this time (RFC3339): the oldest night the profile has loaded"
//	@Success	200			{array}		queries.TrackPost
//	@Failure	404			{object}	errorEnvelope
//	@Router		/api/users/{username}/track-posts [get]
func (h *Handlers) ListUserTrackPosts(w http.ResponseWriter, r *http.Request) {
	u, err := queries.GetUserByUsername(r.Context(), h.Pool, chi.URLParam(r, "username"))
	target, ok := fetchOr404(w, u, err)
	if !ok {
		return
	}
	var viewerID *string
	if viewer, signedIn := UserFromContext(r.Context()); signedIn {
		viewerID = &viewer.ID
	}
	hidden, err := h.hiddenUsers(r.Context(), viewerID)
	if err != nil {
		InternalError(w, err)
		return
	}
	if hidden[target.ID] {
		WriteJSON(w, http.StatusOK, []queries.TrackPost{})
		return
	}
	posts, err := queries.ListTrackPosts(r.Context(), h.Pool, []string{target.ID},
		queryTimeCursor(r, "since"), trackPostsLimit)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(posts))
}

// ListFeedTrackPosts godoc
//
//	@Summary	Track posts by the caller and the people they follow, newest first, for the Following feed to show between nights
//	@Tags		track-posts
//	@Produce	json
//	@Param		since	query		string	false	"only posts at or after this time (RFC3339): the oldest night the feed has loaded"
//	@Success	200		{array}		queries.TrackPost
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/feed/track-posts [get]
func (h *Handlers) ListFeedTrackPosts(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	// Blocking drops the follows between two people, so nobody hidden is
	// among them.
	followedIDs, err := queries.GetFollowingIDs(r.Context(), h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	posts, err := queries.ListTrackPosts(r.Context(), h.Pool, append([]string{user.ID}, followedIDs...),
		queryTimeCursor(r, "since"), trackPostsLimit)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(posts))
}
