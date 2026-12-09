package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

const (
	maxLineup      = 30
	maxTaggedUsers = 30
	maxTracks      = 10
)

// seenAtFutureSlack is how far past now a seenAt may land. Clients send
// midday local time on the day picked, so a set logged this morning can
// legitimately be a few hours in the future depending on time zone; a day
// covers every zone while still rejecting sets that haven't happened yet.
const seenAtFutureSlack = 24 * time.Hour

// parseSeenAt parses an RFC3339 seenAt and rejects dates in the future.
func parseSeenAt(s string, now time.Time) (time.Time, string) {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return time.Time{}, "seenAt must be an RFC3339 timestamp"
	}
	if t.After(now.Add(seenAtFutureSlack)) {
		return time.Time{}, "seenAt can't be in the future"
	}
	return t, ""
}

// A DJ you saw, with what you thought of their set (if anything).
type lineupEntryInput struct {
	DjID       string  `json:"djId"`
	ReviewText *string `json:"reviewText,omitempty"`
}

// A track someone highlights on their night (see db.ReviewTrack): djId is
// who played it (on the lineup), or omitted for one from the night they
// can't pin to a DJ. A track from a music service gives its source and
// externalId (with the url and artworkUrl the search or link lookup gave);
// one typed in is source "manual". It needs a title, or a note about an
// unidentified one.
type trackInput struct {
	DjID       *string `json:"djId,omitempty"`
	Source     string  `json:"source"`
	ExternalID *string `json:"externalId,omitempty"`
	URL        *string `json:"url,omitempty"`
	Title      *string `json:"title,omitempty"`
	Artist     *string `json:"artist,omitempty"`
	ArtworkURL *string `json:"artworkUrl,omitempty"`
	Note       *string `json:"note,omitempty"`
}

// validate checks the track against the night's lineup (onLineup) and
// returns it ready to save, or a 400 message.
func (t trackInput) validate(onLineup map[string]bool) (queries.TrackInput, string) {
	in := queries.TrackInput{
		DjID: t.DjID, Source: t.Source, ExternalID: nonEmpty(t.ExternalID), URL: nonEmpty(t.URL),
		Title: nonEmpty(t.Title), Artist: nonEmpty(t.Artist), ArtworkURL: nonEmpty(t.ArtworkURL), Note: nonEmpty(t.Note),
	}
	if in.DjID != nil && !onLineup[*in.DjID] {
		return in, "a track's DJ isn't on the lineup"
	}
	switch in.Source {
	case domain.TrackSourceManual:
		if in.ExternalID != nil || in.URL != nil || in.ArtworkURL != nil {
			return in, "a track typed in can't have a link"
		}
	case domain.TrackSourceSpotify, domain.TrackSourceSoundCloud, domain.TrackSourceApple, domain.TrackSourceShazam:
		if in.ExternalID == nil || len(*in.ExternalID) > 200 {
			return in, "a track from " + in.Source + " needs its externalId"
		}
		if in.URL != nil {
			if link, err := domain.ParseTrackLink(*in.URL); err != nil || link.Source != in.Source {
				return in, "a track's url isn't a " + in.Source + " link"
			}
		}
		if in.ArtworkURL != nil && !domain.IsTrackArtworkURL(*in.ArtworkURL) {
			return in, "a track's artworkUrl isn't its cover art"
		}
	default:
		return in, "unknown track source"
	}
	if in.Title == nil && in.Note == nil {
		return in, "a track needs a title, or a note about it"
	}
	if len(deref(in.Title)) > 200 || len(deref(in.Artist)) > 200 {
		return in, "a track's title or artist is too long"
	}
	if len(deref(in.Note)) > 500 {
		return in, "a track's note is too long"
	}
	return in, ""
}

// nonEmpty is s, or nil when it's missing or blank.
func nonEmpty(s *string) *string {
	if s == nil || strings.TrimSpace(*s) == "" {
		return nil
	}
	trimmed := strings.TrimSpace(*s)
	return &trimmed
}

// One night out: which event (optional), where and when, whether you went
// during the day or at night, what you thought of it, and who you saw. The
// event is given by eventId (an existing one) or eventName (found or created
// by name); neither means a night with no event name, just the venue. The
// venue is required and given as in venueInput.
type createReviewRequest struct {
	EventID   *string `json:"eventId,omitempty"`
	EventName *string `json:"eventName,omitempty"`
	// The Resident Advisor night it was logged from, if any: its flyer
	// becomes the event's picture when the event has none yet.
	RAEventID         *string `json:"raEventId,omitempty"`
	Venue             string  `json:"venue,omitempty"`
	VenueID           *string `json:"venueId,omitempty"`
	PlaceID           *string `json:"placeId,omitempty"`
	PlaceSessionToken *string `json:"placeSessionToken,omitempty"`
	City              *string `json:"city,omitempty"`
	SeenAt            string  `json:"seenAt"`
	// When you went: day, night, or both. Neither given means night.
	IsDay   bool `json:"isDay,omitempty"`
	IsNight bool `json:"isNight,omitempty"`
	// What you thought of the night as a whole.
	ReviewText *string            `json:"reviewText,omitempty"`
	Lineup     []lineupEntryInput `json:"lineup"`
	// Tracks they highlighted, in the order to show them.
	Tracks []trackInput `json:"tracks,omitempty"`
	// Descriptive tag names ("packed"), and friends who were there.
	Tags          []string `json:"tags"`
	TaggedUserIDs []string `json:"taggedUserIds"`
}

func validateReviewText(text *string) string {
	if text != nil && len(*text) > 5000 {
		return "reviewText too long"
	}
	return ""
}

// validatedReview is a createReviewRequest checked and ready to save.
type validatedReview struct {
	seenAt   time.Time
	lineup   []queries.LineupInput
	tracks   []queries.TrackInput
	tagNames []string
}

// validate returns the parsed seenAt, the lineup (empty review texts
// dropped), the tracks, and the normalized tag names.
func (req createReviewRequest) validate() (v validatedReview, errMsg string) {
	t, lineup, tagNames, errMsg := req.validateNight()
	if errMsg != "" {
		return v, errMsg
	}
	if len(req.Tracks) > maxTracks {
		return v, "too many tracks"
	}
	onLineup := map[string]bool{}
	for _, e := range lineup {
		onLineup[e.DjID] = true
	}
	tracks := make([]queries.TrackInput, len(req.Tracks))
	var texts []string
	for i, tr := range req.Tracks {
		in, msg := tr.validate(onLineup)
		if msg != "" {
			return v, msg
		}
		tracks[i] = in
		texts = append(texts, deref(in.Title), deref(in.Artist), deref(in.Note))
	}
	if domain.IsObjectionable(texts...) {
		return v, domain.ErrObjectionable.Error()
	}
	return validatedReview{seenAt: t, lineup: lineup, tracks: tracks, tagNames: tagNames}, ""
}

// validateNight checks everything but the tracks.
func (req createReviewRequest) validateNight() (seenAt time.Time, lineup []queries.LineupInput, tagNames []string, errMsg string) {
	t, errMsg := parseSeenAt(req.SeenAt, time.Now())
	if errMsg != "" {
		return time.Time{}, nil, nil, errMsg
	}
	if msg := validateReviewText(req.ReviewText); msg != "" {
		return time.Time{}, nil, nil, msg
	}

	if len(req.Lineup) > maxLineup {
		return time.Time{}, nil, nil, "lineup too long"
	}
	seen := map[string]bool{}
	for _, e := range req.Lineup {
		if !uuidPattern.MatchString(e.DjID) {
			return time.Time{}, nil, nil, "unknown DJ in lineup"
		}
		if seen[e.DjID] {
			return time.Time{}, nil, nil, "a DJ is in the lineup twice"
		}
		seen[e.DjID] = true
		text := e.ReviewText
		if text != nil && *text == "" {
			text = nil
		}
		if msg := validateReviewText(text); msg != "" {
			return time.Time{}, nil, nil, msg
		}
		lineup = append(lineup, queries.LineupInput{DjID: e.DjID, ReviewText: text})
	}

	tagNames, err := domain.NormalizeTags(req.Tags)
	if err != nil {
		return time.Time{}, nil, nil, err.Error()
	}

	texts := append([]string{deref(req.ReviewText), deref(req.EventName), req.Venue, deref(req.City)}, tagNames...)
	for _, e := range lineup {
		texts = append(texts, deref(e.ReviewText))
	}
	if domain.IsObjectionable(texts...) {
		return time.Time{}, nil, nil, domain.ErrObjectionable.Error()
	}
	return t, lineup, tagNames, ""
}

// validateTaggedUsers checks the tagged-friends list callerID sent and
// returns it deduped, with each user's row keyed by id, or a 400 message.
// Nobody blocked either way can be tagged.
func (h *Handlers) validateTaggedUsers(ctx context.Context, callerID string, ids []string) ([]string, map[string]db.User, string, error) {
	ids = queries.DedupeStrings(ids)
	if len(ids) > maxTaggedUsers {
		return nil, nil, "too many tagged friends", nil
	}
	for _, id := range ids {
		if !uuidPattern.MatchString(id) {
			return nil, nil, "unknown user in taggedUserIds", nil
		}
	}
	users, err := queries.GetUsersByIDs(ctx, h.Pool, ids)
	if err != nil {
		return nil, nil, "", err
	}
	if len(users) != len(ids) {
		return nil, nil, "unknown user in taggedUserIds", nil
	}
	hidden, err := queries.HiddenUserIDs(ctx, h.Pool, callerID)
	if err != nil {
		return nil, nil, "", err
	}
	for _, id := range ids {
		if hidden[id] {
			return nil, nil, "you can't tag @" + users[id].Username, nil
		}
	}
	return ids, users, "", nil
}

// CreateReview godoc
//
//	@Summary	Log a night out: the event (picked, or found or created by name), venue, day, review, the DJs seen and anything said about their sets, tracks, tags and friends, in one go
//	@Tags		reviews
//	@Accept		json
//	@Produce	json
//	@Param		body	body		createReviewRequest	true	"the night to log"
//	@Success	200		{object}	ReviewDTO
//	@Failure	400		{object}	errorEnvelope
//	@Failure	401		{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/reviews [post]
func (h *Handlers) CreateReview(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()

	var req createReviewRequest
	if err := DecodeJSON(r, &req); err != nil {
		BadRequest(w, "invalid request body")
		return
	}
	v, errMsg := req.validate()
	if errMsg != "" {
		BadRequest(w, errMsg)
		return
	}
	lineup := v.lineup
	taggedIDs, _, errMsg, err := h.validateTaggedUsers(ctx, user.ID, req.TaggedUserIDs)
	if err != nil {
		InternalError(w, err)
		return
	}
	if errMsg != "" {
		BadRequest(w, errMsg)
		return
	}

	djIDs := make([]string, len(lineup))
	for i, e := range lineup {
		djIDs[i] = e.DjID
	}
	djs, err := queries.GetDjsByIDs(ctx, h.Pool, djIDs)
	if err != nil {
		InternalError(w, err)
		return
	}
	if len(djs) != len(djIDs) {
		BadRequest(w, "unknown DJ")
		return
	}

	// Saving a Google place calls out to Google, so it happens before the
	// transaction opens (a saved venue is harmless if the rest fails).
	venue, err := h.resolveVenue(ctx, venueInput{
		Venue: req.Venue, VenueID: req.VenueID, PlaceID: req.PlaceID,
		PlaceSessionToken: req.PlaceSessionToken, City: req.City,
	}, user.ID)
	if err != nil {
		writeResolveError(w, err)
		return
	}

	// So is reading the RA night's flyer (cached from when it was picked).
	raEvent := h.loggedRAEvent(ctx, req.RAEventID)

	tx, err := h.Pool.Begin(ctx)
	if err != nil {
		InternalError(w, err)
		return
	}
	defer tx.Rollback(ctx)

	event, err := resolveEvent(ctx, tx, req.EventID, req.EventName, user.ID)
	if err != nil {
		writeResolveError(w, err)
		return
	}
	var eventID *string
	if event != nil {
		eventID = &event.ID
		if raEvent != nil && event.ImageURL == nil {
			if img := domain.RAEventImage(*raEvent, event.Name); img != "" {
				if err := queries.SetEventImageIfUnset(ctx, tx, event.ID, img); err != nil {
					InternalError(w, err)
					return
				}
			}
		}
	}
	city := req.City
	if city == nil || *city == "" {
		city = venue.City
	}
	review, err := queries.CreateReview(ctx, tx, queries.CreateReviewParams{
		UserID: user.ID, EventID: eventID, Venue: venue, City: city,
		SeenAt: v.seenAt, IsDay: req.IsDay, IsNight: req.IsNight || !req.IsDay,
		ReviewText: req.ReviewText,
	})
	if err != nil {
		InternalError(w, err)
		return
	}
	if err := queries.AddReviewLineup(ctx, tx, review.ID, lineup); err != nil {
		InternalError(w, err)
		return
	}
	if err := queries.AddReviewTracks(ctx, tx, review.ID, v.tracks); err != nil {
		InternalError(w, err)
		return
	}
	if len(taggedIDs) > 0 {
		if err := queries.SetReviewTags(ctx, tx, review.ID, taggedIDs); err != nil {
			InternalError(w, err)
			return
		}
	}
	if len(v.tagNames) > 0 {
		if err := queries.SetReviewTagLinks(ctx, tx, review.ID, user.ID, v.tagNames); err != nil {
			InternalError(w, err)
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		InternalError(w, err)
		return
	}
	h.notifyTagged(user, review.ID, taggedIDs)

	dtos, err := h.hydrateReviews(ctx, []db.Review{*review}, &user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, dtos[0])
}

// loggedRAEvent is the RA night a review says it was logged from, or nil
// when there's none or RA can't be reached (the night still logs, just
// without the flyer).
func (h *Handlers) loggedRAEvent(ctx context.Context, id *string) *domain.RAEvent {
	if id == nil || !raIDPattern.MatchString(*id) || h.RA == nil {
		return nil
	}
	e, err := h.RA.Event(ctx, *id)
	if err != nil {
		slog.Error("reading RA night for event image failed", "raEventId", *id, "error", err)
		return nil
	}
	return e
}

// writeResolveError reports a resolveVenue/resolveEvent failure: bad input
// as a 400, Places being unavailable (no key, or over budget) as a 503, anything else as a 500.
func writeResolveError(w http.ResponseWriter, err error) {
	var inputErr errBadInput
	switch {
	case errors.As(err, &inputErr):
		BadRequest(w, inputErr.msg)
	case domain.PlacesUnavailable(err):
		WriteError(w, http.StatusServiceUnavailable, "UNAVAILABLE", "place search is unavailable right now")
	default:
		InternalError(w, err)
	}
}
