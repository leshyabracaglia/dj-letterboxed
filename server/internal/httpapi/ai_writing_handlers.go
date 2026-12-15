package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db/queries"
)

// Short pieces Claude writes (domain/ai_writing.go): how people describe a
// DJ's sets, and someone's sound. Each is made in the background, kept, and
// polled for by the app while it's being made, like the weekend picks.

const (
	// A DJ's summary needs this much writing from this many people, so it
	// never just retells one person's night.
	djSummaryMinSets    = 3
	djSummaryMinWriters = 2
	// How many write-ups it reads, newest first.
	djSummaryReadSets = 60
	// It's remade once a day at most, and only once this share of new
	// write-ups (at least djSummaryMinNewSets) has come in since.
	djSummaryMinAge     = 24 * time.Hour
	djSummaryMinNewSets = 3

	// Someone's sound needs this many logged nights, and is remade at
	// most once a day.
	soundMinNights = 3
	soundMinAge    = 24 * time.Hour
	// How many of their latest nights it reads.
	soundReadNights = 30

	// A piece that failed to be made isn't tried again for this long.
	aiWritingRetryAfter = 30 * time.Minute
	aiWritingTimeout    = 2 * time.Minute
)

var (
	aiWritingBusy   sync.Map // key -> true while being made
	aiWritingFailed sync.Map // key -> time.Time of the failure
)

// startAIWriting runs make in the background under key, unless it's being
// made already or failed a short while ago. It says whether it's being
// made now.
func startAIWriting(key string, make func(ctx context.Context) error) bool {
	if at, failed := aiWritingFailed.Load(key); failed && time.Since(at.(time.Time)) < aiWritingRetryAfter {
		_, busy := aiWritingBusy.Load(key)
		return busy
	}
	if _, busy := aiWritingBusy.LoadOrStore(key, true); busy {
		return true
	}
	go func() {
		defer aiWritingBusy.Delete(key)
		ctx, cancel := context.WithTimeout(context.Background(), aiWritingTimeout)
		defer cancel()
		if err := make(ctx); err != nil {
			slog.Error("ai writing", "key", key, "err", err)
			aiWritingFailed.Store(key, time.Now())
			return
		}
		aiWritingFailed.Delete(key)
	}()
	return true
}

func aiWritingBusyNow(key string) bool {
	_, busy := aiWritingBusy.Load(key)
	return busy
}

func aiWritingFailedRecently(key string) bool {
	at, failed := aiWritingFailed.Load(key)
	return failed && time.Since(at.(time.Time)) < aiWritingRetryAfter
}

// djSummaryStale is whether a saved summary made from setsRead write-ups,
// at createdAt, should be remade now that there are `sets`.
func djSummaryStale(saved *queries.DjSummary, sets int, now time.Time) bool {
	if now.Sub(saved.CreatedAt) < djSummaryMinAge {
		return false
	}
	return sets-saved.SetsRead >= max(djSummaryMinNewSets, saved.SetsRead/4)
}

// DjSummaryResponse is how people describe a DJ's sets, or where it's at.
type DjSummaryResponse struct {
	// ready: Summary is there to show. pending: it's being made, ask again
	// in a few seconds. off: there's none to show (too little written
	// about the DJ yet, nothing specific to say, or not set up).
	Status  string  `json:"status" enums:"ready,pending,off"`
	Summary *string `json:"summary" extensions:"x-nullable"`
	// How many people's write-ups of the DJ's sets it was made from.
	SetsRead int `json:"setsRead"`
}

// GetDjSummary godoc
//
//	@Summary		How people describe a DJ's sets, summarized by Claude
//	@Description	Two or three sentences on how people describe the DJ's sets, made by Claude from everyone's write-ups of them (no usernames are sent) once at least two people have written about three sets. Made in the background the first time it's asked for (status pending: ask again every few seconds) and remade at most once a day as more writing comes in.
//	@Tags			djs
//	@Produce		json
//	@Param			slug	path		string	true	"DJ slug"
//	@Success		200		{object}	DjSummaryResponse
//	@Failure		404		{object}	errorEnvelope
//	@Router			/api/djs/{slug}/summary [get]
func (h *Handlers) GetDjSummary(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	d, err := queries.GetDjBySlug(ctx, h.Pool, chi.URLParam(r, "slug"))
	dj, ok := fetchOr404(w, d, err)
	if !ok {
		return
	}
	count, err := queries.CountDjWriting(ctx, h.Pool, dj.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	off := DjSummaryResponse{Status: "off"}
	// Too few people's words (some may have been deleted since it was
	// made): nothing shown, so it can't retell one person's night.
	if count.Sets < djSummaryMinSets || count.Writers < djSummaryMinWriters {
		WriteJSON(w, http.StatusOK, off)
		return
	}
	saved, err := queries.GetDjSummary(ctx, h.Pool, dj.ID)
	if err != nil {
		InternalError(w, err)
		return
	}

	key := "dj|" + dj.ID
	making := false
	if h.AI != nil && (saved == nil || djSummaryStale(saved, count.Sets, time.Now())) {
		djID, djName, sets := dj.ID, dj.Name, count.Sets
		making = startAIWriting(key, func(ctx context.Context) error {
			writing, tracks, err := queries.GetDjWritingForAI(ctx, h.Pool, djID, djSummaryReadSets)
			if err != nil {
				return err
			}
			summary, err := h.AI.DescribeDj(ctx, djName, writing, tracks)
			if err != nil {
				return err
			}
			return queries.SaveDjSummary(ctx, h.Pool, djID, summary, sets)
		})
	}
	switch {
	case saved != nil && saved.Summary != "":
		// An older one shows while it's remade.
		WriteJSON(w, http.StatusOK, DjSummaryResponse{Status: "ready", Summary: &saved.Summary, SetsRead: saved.SetsRead})
	case making:
		WriteJSON(w, http.StatusOK, DjSummaryResponse{Status: "pending"})
	default:
		WriteJSON(w, http.StatusOK, off)
	}
}

// SoundResponse is someone's sound, or where it's at.
type SoundResponse struct {
	// ready: Sound is there to show. pending: it's being made (Sound may
	// still hold the one it replaces), ask again in a few seconds. none:
	// they haven't made one. failed: making it just failed; try again
	// later.
	Status string         `json:"status" enums:"ready,pending,none,failed"`
	Sound  *queries.Sound `json:"sound" extensions:"x-nullable"`
	// Whether sounds can be made at all (not set up: no button to show).
	Enabled bool `json:"enabled"`
	// How many more nights they need to log before they can make one.
	NightsNeeded int `json:"nightsNeeded"`
	// When they can next remake it (a day after it was made).
	RemakeAfter *time.Time `json:"remakeAfter" extensions:"x-nullable"`
}

func soundKey(userID string) string { return "sound|" + userID }

// soundResponse builds userID's SoundResponse.
func (h *Handlers) soundResponse(ctx context.Context, userID string) (SoundResponse, error) {
	sound, err := queries.GetSound(ctx, h.Pool, userID)
	if err != nil {
		return SoundResponse{}, err
	}
	nights, err := queries.CountLoggedNights(ctx, h.Pool, userID)
	if err != nil {
		return SoundResponse{}, err
	}
	res := SoundResponse{Status: "none", Sound: sound, Enabled: h.AI != nil, NightsNeeded: max(0, soundMinNights-nights)}
	if sound != nil {
		res.Status = "ready"
		after := sound.CreatedAt.Add(soundMinAge)
		res.RemakeAfter = &after
	}
	key := soundKey(userID)
	switch {
	case aiWritingBusyNow(key):
		res.Status = "pending"
	case aiWritingFailedRecently(key):
		res.Status = "failed"
	}
	return res, nil
}

// GetUserSound godoc
//
//	@Summary		A user's sound: a headline and a few sentences on their taste, written by Claude from their nights and track posts when they asked for it
//	@Description	Empty (none) when they haven't made one, or they and the caller have blocked each other. Pending while it's being made: ask again every few seconds.
//	@Tags			users
//	@Produce		json
//	@Param			username	path		string	true	"username"
//	@Success		200			{object}	SoundResponse
//	@Failure		404			{object}	errorEnvelope
//	@Router			/api/users/{username}/sound [get]
func (h *Handlers) GetUserSound(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u, err := queries.GetUserByUsername(ctx, h.Pool, chi.URLParam(r, "username"))
	target, ok := fetchOr404(w, u, err)
	if !ok {
		return
	}
	hidden, err := h.hiddenUsers(ctx, optionalUserID(r))
	if err != nil {
		InternalError(w, err)
		return
	}
	if hidden[target.ID] {
		WriteJSON(w, http.StatusOK, SoundResponse{Status: "none"})
		return
	}
	res, err := h.soundResponse(ctx, target.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, res)
}

// MakeSound godoc
//
//	@Summary		Make (or remake) the caller's sound, in the background
//	@Description	Claude reads the caller's latest nights (what they wrote, who they saw, tags and tracks) and track posts, no username or location, and writes a headline and a few sentences on their taste. Needs three logged nights; remade at most once a day. Answers pending: poll GET /api/users/{username}/sound.
//	@Tags			users
//	@Produce		json
//	@Success		202	{object}	SoundResponse
//	@Failure		400	{object}	errorEnvelope	"fewer than three nights logged"
//	@Failure		401	{object}	errorEnvelope
//	@Failure		429	{object}	errorEnvelope	"made less than a day ago"
//	@Failure		503	{object}	errorEnvelope	"not set up"
//	@Security		BearerAuth
//	@Router			/api/users/me/sound [post]
func (h *Handlers) MakeSound(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	if h.AI == nil {
		WriteError(w, http.StatusServiceUnavailable, "OFF", "sounds aren't available right now")
		return
	}
	res, err := h.soundResponse(ctx, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	switch {
	case res.Status == "pending":
		WriteJSON(w, http.StatusAccepted, res)
		return
	case res.NightsNeeded > 0:
		BadRequest(w, "log at least three nights first")
		return
	case res.RemakeAfter != nil && time.Now().Before(*res.RemakeAfter):
		WriteError(w, http.StatusTooManyRequests, "TOO_SOON", "you can remake your sound once a day")
		return
	}
	// Asking again is how someone retries a failure.
	aiWritingFailed.Delete(soundKey(user.ID))
	userID := user.ID
	startAIWriting(soundKey(userID), func(ctx context.Context) error {
		nights, err := queries.GetNightsForAI(ctx, h.Pool, userID, soundReadNights)
		if err != nil {
			return err
		}
		tracks, err := queries.GetTrackPostsForAI(ctx, h.Pool, userID, 20)
		if err != nil {
			return err
		}
		sound, err := h.AI.DescribeSound(ctx, nights, tracks)
		if err != nil {
			return err
		}
		if sound == nil {
			return errNothingWritten
		}
		return queries.SaveSound(ctx, h.Pool, userID, *sound)
	})
	res.Status = "pending"
	WriteJSON(w, http.StatusAccepted, res)
}

// DeleteSound godoc
//
//	@Summary	Remove the caller's sound from their profile
//	@Tags		users
//	@Produce	json
//	@Success	200	{object}	SuccessResponse
//	@Failure	401	{object}	errorEnvelope
//	@Security	BearerAuth
//	@Router		/api/users/me/sound [delete]
func (h *Handlers) DeleteSound(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	if err := queries.DeleteSound(r.Context(), h.Pool, user.ID); err != nil {
		InternalError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, SuccessResponse{Success: true})
}

// errNothingWritten: the model's answer was empty or didn't pass the
// content filter.
var errNothingWritten = errors.New("nothing usable came back")
