package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"

	"beatboxd/server/internal/db"
	"beatboxd/server/internal/db/queries"
	"beatboxd/server/internal/domain"
)

var raIDPattern = regexp.MustCompile(`^[0-9]{1,12}$`)

// The log screen's RA search: a night up to a year back (backfilling one
// from a while ago), over at most two weeks at a time.
const (
	raMaxLookbackDays = 366
	raMaxSpanDays     = 14
)

// The longest search ListRAEvents takes.
const raMaxQueryLen = 100

func writeRAError(w http.ResponseWriter, err error) {
	slog.Error("resident advisor request failed", "error", err)
	WriteError(w, http.StatusBadGateway, "UPSTREAM_ERROR", "Resident Advisor is unavailable")
}

// SearchRAAreas godoc
//
//	@Summary	Search Resident Advisor's areas (cities and regions) by name
//	@Tags		ra
//	@Produce	json
//	@Param		q	query		string	true	"area name"
//	@Success	200	{array}		domain.RAArea
//	@Failure	502	{object}	errorEnvelope
//	@Router		/api/ra/areas [get]
func (h *Handlers) SearchRAAreas(w http.ResponseWriter, r *http.Request) {
	q, ok := requireQueryParam(w, r, "q")
	if !ok {
		return
	}
	areas, err := h.RA.SearchAreas(r.Context(), strings.TrimSpace(q))
	if err != nil {
		writeRAError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, orEmpty(areas))
}

type RAEventsResponse struct {
	// Area is the one listed: the one asked for, or the area of the
	// caller's latest night out; null when neither is known.
	Area   *domain.RAArea   `json:"area" extensions:"x-nullable"`
	Events []domain.RAEvent `json:"events"`
}

// ListRAEvents godoc
//
//	@Summary		List Resident Advisor nights in an area over a few days, most attended first
//	@Description	The area is areaId if given, else the RA area of where the caller is (city/region, as their device geocoded it, or lat/lng, geocoded here), else of the city of their latest night out. area is null, with no events, if none is known. from/to are the caller's local days, at most two weeks apart and within the last year. Without q, the most attended nights; with q, every night listed whose title, venue or lineup has all of its words (case and accents ignored).
//	@Tags			ra
//	@Produce		json
//	@Param			areaId	query		string	false	"RA area id"
//	@Param			city	query		string	false	"the caller's current city"
//	@Param			region	query		string	false	"the caller's current state/province, tried when the city isn't an RA area"
//	@Param			lat		query		number	false	"the caller's latitude, when the device couldn't name the city"
//	@Param			lng		query		number	false	"the caller's longitude"
//	@Param			from	query		string	true	"first day, YYYY-MM-DD"
//	@Param			to		query		string	true	"last day, YYYY-MM-DD"
//	@Param			q		query		string	false	"words to find in a night's title, venue or lineup"
//	@Success		200		{object}	RAEventsResponse
//	@Failure		400		{object}	errorEnvelope
//	@Failure		502		{object}	errorEnvelope
//	@Router			/api/ra/events [get]
func (h *Handlers) ListRAEvents(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	fromDay, err1 := time.Parse(time.DateOnly, from)
	toDay, err2 := time.Parse(time.DateOnly, to)
	if err1 != nil || err2 != nil ||
		toDay.Before(fromDay) {
		BadRequest(w, "from and to must be days (YYYY-MM-DD)")
		return
	}
	// The caller's days are local, so allow a day either side of the server's.
	today := time.Now().UTC().Truncate(24 * time.Hour)
	if fromDay.Before(today.AddDate(0, 0, -raMaxLookbackDays-1)) || toDay.After(today.AddDate(0, 0, 1)) {
		BadRequest(w, "from and to must be within the last year")
		return
	}
	if toDay.Sub(fromDay) > raMaxSpanDays*24*time.Hour {
		BadRequest(w, "from and to must be at most two weeks apart")
		return
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(q) > raMaxQueryLen {
		BadRequest(w, "q is too long")
		return
	}

	var area *domain.RAArea
	if areaID := r.URL.Query().Get("areaId"); areaID != "" {
		if !raIDPattern.MatchString(areaID) {
			BadRequest(w, "unknown areaId")
			return
		}
		area = &domain.RAArea{ID: areaID}
	} else {
		var err error
		area, err = h.findRAArea(ctx, r, optionalUserID(r))
		if err != nil {
			writeRAError(w, err)
			return
		}
	}
	if area == nil {
		WriteJSON(w, http.StatusOK, RAEventsResponse{Events: []domain.RAEvent{}})
		return
	}

	var events []domain.RAEvent
	var err error
	if q == "" {
		events, err = h.RA.EventListings(ctx, area.ID, from, to)
	} else {
		// Searching: every night listed, not just the busiest hundred.
		var all []domain.RAEvent
		all, err = h.RA.AllEventListings(ctx, area.ID, from, to)
		for _, e := range all {
			if domain.RAEventMatches(e, q) {
				events = append(events, e)
			}
		}
		if area.Name == "" && len(all) > 0 {
			area.Name = all[0].Venue.Area
		}
	}
	if err != nil {
		writeRAError(w, err)
		return
	}
	// An area picked by id only carries its id; name it from a listing.
	if area.Name == "" && len(events) > 0 {
		area.Name = events[0].Venue.Area
	}
	WriteJSON(w, http.StatusOK, RAEventsResponse{Area: area, Events: orEmpty(events)})
}

// findRAArea finds the RA area for where the caller is: the first of their
// city, their region, the city at their lat/lng, and (only if none of those
// is an RA area) the city of their latest night out, when signed in. Nil if
// none.
func (h *Handlers) findRAArea(ctx context.Context, r *http.Request, userID *string) (*domain.RAArea, error) {
	q := r.URL.Query()
	var places []string
	for _, p := range []string{q.Get("city"), q.Get("region")} {
		if p = strings.TrimSpace(p); p != "" && len(p) <= 120 {
			places = append(places, p)
		}
	}
	if len(places) == 0 && q.Get("lat") != "" {
		lat, err1 := strconv.ParseFloat(q.Get("lat"), 64)
		lng, err2 := strconv.ParseFloat(q.Get("lng"), 64)
		if err1 == nil && err2 == nil && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 {
			geo, err := h.Places.ReverseGeocodeCity(ctx, lat, lng)
			if err != nil {
				// Fall back to their latest log's city rather than failing.
				slog.Error("reverse geocoding failed", "error", err)
			} else {
				for _, p := range []*string{geo.City, geo.Region} {
					if p != nil {
						places = append(places, *p)
					}
				}
			}
		}
	}
	// RA errors on one place fall through to the next; they only fail the
	// request when no place found an area.
	var searchErr error
	find := func(places []string) *domain.RAArea {
		for _, p := range places {
			query := domain.RAAreaQuery(p)
			areas, err := h.RA.SearchAreas(ctx, query)
			if err != nil {
				slog.Error("RA area search failed", "place", p, "error", err)
				searchErr = err
				continue
			}
			for _, a := range areas {
				// RA's search is fuzzy; only take an area that's really this place.
				if domain.SameNameLoosely(a.Name, query) || len(areas) == 1 {
					area := a
					return &area
				}
			}
		}
		return nil
	}
	if area := find(places); area != nil {
		return area, nil
	}

	if userID == nil {
		return nil, searchErr
	}
	city, err := queries.LatestReviewCity(ctx, h.Pool, *userID)
	if err != nil {
		return nil, err
	}
	if city != nil {
		if area := find([]string{*city}); area != nil {
			return area, nil
		}
	}
	return nil, searchErr
}

// RAArtistMatch is one name on an RA lineup: the Front Left DJ it already
// is, else the Spotify artist of the same name (created as a DJ when the
// night is saved), else neither (created by name).
type RAArtistMatch struct {
	Name    string                `json:"name"`
	Dj      *db.Dj                `json:"dj" extensions:"x-nullable"`
	Spotify *domain.SpotifyArtist `json:"spotify" extensions:"x-nullable"`
}

// RAVenueMatch is an RA venue as a saved venue, else a Google place (send
// placeId with placeSessionToken when logging), else a name and city to
// add by hand.
type RAVenueMatch struct {
	Venue             *queries.VenueSummary   `json:"venue" extensions:"x-nullable"`
	Place             *domain.PlaceSuggestion `json:"place" extensions:"x-nullable"`
	PlaceSessionToken string                  `json:"placeSessionToken"`
	Name              string                  `json:"name"`
	City              string                  `json:"city"`
}

type RAEventMatchResponse struct {
	Event domain.RAEvent `json:"event"`
	// EventName is the party's name, or null when the night has none (an
	// RA title that's just the lineup) and is headed by the venue.
	EventName *string         `json:"eventName" extensions:"x-nullable"`
	SeenAt    string          `json:"seenAt"`
	IsDay     bool            `json:"isDay"`
	IsNight   bool            `json:"isNight"`
	Venue     RAVenueMatch    `json:"venue"`
	Lineup    []RAArtistMatch `json:"lineup"`
}

// MatchRAEvent godoc
//
//	@Summary		Turn a Resident Advisor night into a log to fill in
//	@Description	Matches the lineup to Front Left DJs or Spotify artists, and the venue to a saved venue or a Google place, so the log form can be prefilled. Nothing is saved.
//	@Tags			ra
//	@Produce		json
//	@Param			id	path		string	true	"RA event id"
//	@Success		200	{object}	RAEventMatchResponse
//	@Failure		404	{object}	errorEnvelope
//	@Failure		502	{object}	errorEnvelope
//	@Router			/api/ra/events/{id}/match [get]
func (h *Handlers) MatchRAEvent(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !raIDPattern.MatchString(id) {
		NotFound(w)
		return
	}
	ctx := r.Context()
	event, err := h.RA.Event(ctx, id)
	if err != nil {
		writeRAError(w, err)
		return
	}
	if event == nil {
		NotFound(w)
		return
	}

	resp := RAEventMatchResponse{Event: *event, SeenAt: event.Date}
	if name := domain.RAEventName(*event); name != "" {
		resp.EventName = &name
	}
	resp.IsDay, resp.IsNight = domain.RADayNight(*event)

	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		resp.Venue = h.matchRAVenue(ctx, event.Venue)
	}()
	resp.Lineup = h.matchRAArtists(ctx, event.Artists)
	wg.Wait()

	WriteJSON(w, http.StatusOK, resp)
}

func newPlacesSessionToken() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// matchRAVenue looks the venue up on Google by name and address; a place
// someone already saved is that venue. Without a place, a saved venue of
// the same name, else the name to add by hand. Lookup failures fall
// through to the next option rather than failing the match.
func (h *Handlers) matchRAVenue(ctx context.Context, v domain.RAVenue) RAVenueMatch {
	m := RAVenueMatch{Name: v.Name, City: v.Area}
	if v.Name == "" {
		return m
	}
	if h.Places.Configured() {
		token := newPlacesSessionToken()
		input := v.Name
		if v.Address != "" {
			input += ", " + v.Address
		}
		place, err := h.Places.TopSuggestion(ctx, input, token)
		if err != nil {
			slog.Error("places autocomplete for RA venue failed", "venue", v.Name, "error", err)
		} else if place != nil {
			saved, err := queries.GetVenueSummaryByPlaceID(ctx, h.Pool, place.PlaceID)
			if err == nil {
				m.Venue = saved
				return m
			}
			if !errors.Is(err, queries.ErrNotFound) {
				slog.Error("venue lookup failed", "error", err)
			}
			m.Place = place
			m.PlaceSessionToken = token
			return m
		}
	}
	if saved, err := queries.GetVenueSummaryByName(ctx, h.Pool, v.Name); err == nil {
		m.Venue = saved
	}
	return m
}

// matchRAArtists matches each lineup name, a few at a time, keeping RA's
// order. Lineups longer than a log allows are cut at its limit.
func (h *Handlers) matchRAArtists(ctx context.Context, artists []domain.RAArtist) []RAArtistMatch {
	if len(artists) > maxLineup {
		artists = artists[:maxLineup]
	}
	out := make([]RAArtistMatch, len(artists))
	sem := make(chan struct{}, 5)
	var wg sync.WaitGroup
	for i, a := range artists {
		wg.Add(1)
		go func() {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			out[i] = h.matchRAArtist(ctx, domain.RAArtistName(a.Name))
		}()
	}
	wg.Wait()
	return out
}

func (h *Handlers) matchRAArtist(ctx context.Context, name string) RAArtistMatch {
	m := RAArtistMatch{Name: name}
	if dj, err := queries.GetDjByName(ctx, h.Pool, name); err == nil && dj.SpotifyID != nil {
		m.Dj = dj
		return m
	} else if err == nil {
		// A community-added DJ; still worth checking Spotify below in case
		// someone added a different, Spotify-linked one.
		m.Dj = dj
	}
	results, err := h.Spotify.SearchArtists(name)
	if err != nil {
		slog.Error("spotify search for RA artist failed", "name", name, "error", err)
		return m
	}
	for _, artist := range results {
		if !domain.SameNameLoosely(artist.Name, name) {
			continue
		}
		if dj, err := queries.GetDjBySpotifyID(ctx, h.Pool, artist.SpotifyID); err == nil {
			m.Dj = dj
			return m
		}
		if m.Dj == nil {
			artist := artist
			m.Spotify = &artist
		}
		return m
	}
	return m
}

// Discover looks this many days ahead, in two weeks: RA returns at most
// 100 nights a query, most attended first.
const discoverWeeks = 2

type DiscoverResponse struct {
	// Area is the one listed (see /api/ra/events); null, with no nights,
	// when none is known.
	Area *domain.RAArea `json:"area" extensions:"x-nullable"`
	// Nights are every upcoming night in the area, best fit for the caller
	// first; a night with score 0 has nothing they've logged on it.
	Nights []domain.ForYouNight `json:"nights"`
	// Personalized is false when the caller is signed out or hasn't logged
	// anything to rank by yet, and the nights are just most attended first.
	Personalized bool `json:"personalized"`
}

// Discover godoc
//
//	@Summary		Upcoming Resident Advisor nights, ranked by what the caller has logged
//	@Description	The next two weeks of nights in the caller's area (picked as for /api/ra/events). Signed in, each scores by the DJs they've seen, DJs who play the same nights as those (or whom the same people log), the venues they've been to and the DJs their friends saw, with the reasons why; signed out, or with nothing logged, they're most attended first.
//	@Tags			ra
//	@Produce		json
//	@Param			areaId	query		string	false	"RA area id"
//	@Param			city	query		string	false	"the caller's current city"
//	@Param			region	query		string	false	"the caller's current state/province, tried when the city isn't an RA area"
//	@Param			lat		query		number	false	"the caller's latitude, when the device couldn't name the city"
//	@Param			lng		query		number	false	"the caller's longitude"
//	@Param			from	query		string	true	"the caller's today, YYYY-MM-DD"
//	@Success		200		{object}	DiscoverResponse
//	@Failure		400		{object}	errorEnvelope
//	@Failure		502		{object}	errorEnvelope
//	@Router			/api/ra/discover [get]
func (h *Handlers) Discover(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	userID := optionalUserID(r)
	fromDay, area, ok := h.discoverWhere(w, r, userID)
	if !ok {
		return
	}
	if area == nil {
		WriteJSON(w, http.StatusOK, DiscoverResponse{Nights: []domain.ForYouNight{}})
		return
	}

	weeks := make([][]domain.RAEvent, discoverWeeks)
	errs := make([]error, discoverWeeks)
	var wg sync.WaitGroup
	for i := range discoverWeeks {
		wg.Add(1)
		go func() {
			defer wg.Done()
			start := fromDay.AddDate(0, 0, 7*i)
			weeks[i], errs[i] = h.RA.EventListings(ctx, area.ID,
				start.Format(time.DateOnly), start.AddDate(0, 0, 6).Format(time.DateOnly))
		}()
	}
	wg.Wait()
	if err := errors.Join(errs...); err != nil {
		writeRAError(w, err)
		return
	}

	var events []domain.RAEvent
	seen := map[string]bool{}
	for _, week := range weeks {
		for _, e := range week {
			if !seen[e.ID] {
				seen[e.ID] = true
				events = append(events, e)
			}
		}
	}
	h.backfillRAArea(area.ID)

	// Signed out, or with nothing to go on, nights stay most attended first.
	nights := domain.RankForYou(events, domain.Taste{})
	var taste domain.Taste
	if userID != nil {
		var err error
		if nights, taste, err = h.rankNights(ctx, *userID, events); err != nil {
			InternalError(w, err)
			return
		}
	}
	if area.Name == "" && len(events) > 0 {
		area.Name = events[0].Venue.Area
	}
	WriteJSON(w, http.StatusOK, DiscoverResponse{
		Area:         area,
		Nights:       nights,
		Personalized: len(taste.Djs)+len(taste.Venues)+len(taste.FriendDjs) > 0,
	})
}

// raBackfillWeeks is how far back an area's listings are looked over the
// first time someone opens Discover there, so similar DJs have lineups to
// go on from the start rather than only what's been fetched since.
const raBackfillWeeks = 8

// raBackfilling holds the areas being looked back over right now, so two
// visits at once don't both do it.
var raBackfilling sync.Map

// recordRALineups keeps the lineups of nights just fetched from RA.
func (h *Handlers) recordRALineups(events []domain.RAEvent) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := queries.RecordRALineups(ctx, h.Pool, events); err != nil {
		slog.Error("record RA lineups", "err", err)
	}
}

// backfillRAArea looks back over an area's last few weeks of RA listings,
// once per area, in the background (recordRALineups keeps what it finds).
// One week at a time with a pause between, to go easy on RA.
func (h *Handlers) backfillRAArea(areaID string) {
	if _, busy := raBackfilling.LoadOrStore(areaID, true); busy {
		return
	}
	go func() {
		defer raBackfilling.Delete(areaID)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()
		done, err := queries.RAAreaBackfilled(ctx, h.Pool, areaID)
		if err != nil || done {
			return
		}
		today := time.Now().UTC().Truncate(24 * time.Hour)
		for i := 1; i <= raBackfillWeeks; i++ {
			start := today.AddDate(0, 0, -7*i)
			if _, err := h.RA.EventListings(ctx, areaID,
				start.Format(time.DateOnly), start.AddDate(0, 0, 6).Format(time.DateOnly)); err != nil {
				slog.Error("backfill RA area", "area", areaID, "err", err)
				return
			}
			time.Sleep(2 * time.Second)
		}
		if err := queries.MarkRAAreaBackfilled(ctx, h.Pool, areaID); err != nil {
			slog.Error("backfill RA area", "area", areaID, "err", err)
		}
	}()
}

// discoverWhere reads Discover's day (`from`, the caller's today) and area
// (an RA area id, or found from where they are as for /api/ra/events). A
// nil area means none could be found; ok false means a reply has been
// written.
func (h *Handlers) discoverWhere(w http.ResponseWriter, r *http.Request, userID *string) (time.Time, *domain.RAArea, bool) {
	fromDay, err := time.Parse(time.DateOnly, r.URL.Query().Get("from"))
	today := time.Now().UTC().Truncate(24 * time.Hour)
	// The caller's day is local, and the app's "tonight" runs past midnight,
	// so allow two days either side of the server's.
	if err != nil || fromDay.Before(today.AddDate(0, 0, -2)) || fromDay.After(today.AddDate(0, 0, 2)) {
		BadRequest(w, "from must be today (YYYY-MM-DD)")
		return fromDay, nil, false
	}
	if areaID := r.URL.Query().Get("areaId"); areaID != "" {
		if !raIDPattern.MatchString(areaID) {
			BadRequest(w, "unknown areaId")
			return fromDay, nil, false
		}
		return fromDay, &domain.RAArea{ID: areaID}, true
	}
	area, err := h.findRAArea(r.Context(), r, userID)
	if err != nil {
		writeRAError(w, err)
		return fromDay, nil, false
	}
	return fromDay, area, true
}

// rankNights scores RA nights by someone's taste, as Discover does: the
// DJs they've seen, DJs like those, their clubs and their friends' DJs.
func (h *Handlers) rankNights(ctx context.Context, userID string, events []domain.RAEvent) ([]domain.ForYouNight, domain.Taste, error) {
	taste, err := queries.GetTasteForUser(ctx, h.Pool, userID)
	if err != nil {
		return nil, taste, err
	}
	if len(taste.Djs) > 0 {
		var keys []string
		for _, e := range events {
			for _, a := range e.Artists {
				if k := domain.LooseKey(domain.RAArtistName(a.Name)); k != "" {
					keys = append(keys, k)
				}
			}
		}
		if taste.Similar, err = queries.SimilarDjs(ctx, h.Pool, userID, keys); err != nil {
			return nil, taste, err
		}
	}
	return domain.RankForYou(events, taste), taste, nil
}

// AIPicksResponse is the weekend's picks, or where they're at.
type AIPicksResponse struct {
	// ready: Picks are this weekend's (empty when nothing fit). pending:
	// they're being made, ask again in a few seconds. off: there are none
	// to show (not set up, nothing logged yet, or they couldn't be made).
	Status string `json:"status" enums:"ready,pending,off"`
	// The weekend's Friday, YYYY-MM-DD.
	Weekend string               `json:"weekend"`
	Picks   []domain.AIPickNight `json:"picks"`
}

// Picks that failed (not "nothing fit": an error, the day's budget) aren't
// tried again for this long, so a failing call isn't repeated on every poll.
const aiPicksRetryAfter = 30 * time.Minute

var (
	aiPicksBusy   sync.Map // key -> true while being made
	aiPicksFailed sync.Map // key -> time.Time of the failure
)

// weekendOf is the Friday of the weekend a day is in (Friday to Sunday),
// or the next one from Monday to Thursday.
func weekendOf(day time.Time) time.Time {
	switch wd := day.Weekday(); wd {
	case time.Sunday:
		return day.AddDate(0, 0, -2)
	case time.Friday, time.Saturday:
		return day.AddDate(0, 0, -int(wd-time.Friday))
	default:
		return day.AddDate(0, 0, int(time.Friday-wd))
	}
}

// AIPicks godoc
//
//	@Summary		This weekend's nights Claude picked for the caller
//	@Description	Up to three of this weekend's RA nights in the caller's area (picked as for /api/ra/discover), chosen by Claude from what the caller has logged (their nights, what they wrote about them and each set, the tracks they highlighted), each with why. Made once per weekend and area, the first time it's asked for: until then the status is pending, so ask again every few seconds. Off when picks aren't set up, the caller hasn't logged a night, or they couldn't be made.
//	@Tags			ra
//	@Produce		json
//	@Security		BearerAuth
//	@Param			areaId	query		string	false	"RA area id"
//	@Param			city	query		string	false	"the caller's current city"
//	@Param			region	query		string	false	"the caller's current state/province, tried when the city isn't an RA area"
//	@Param			lat		query		number	false	"the caller's latitude, when the device couldn't name the city"
//	@Param			lng		query		number	false	"the caller's longitude"
//	@Param			from	query		string	true	"the caller's today, YYYY-MM-DD"
//	@Success		200		{object}	AIPicksResponse
//	@Failure		400		{object}	errorEnvelope
//	@Failure		401		{object}	errorEnvelope
//	@Failure		502		{object}	errorEnvelope
//	@Router			/api/ra/ai-picks [get]
func (h *Handlers) AIPicks(w http.ResponseWriter, r *http.Request) {
	user, ok := mustUser(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	fromDay, area, ok := h.discoverWhere(w, r, &user.ID)
	if !ok {
		return
	}
	friday := weekendOf(fromDay)
	reply := func(status string, picks []domain.AIPickNight) {
		if picks == nil {
			picks = []domain.AIPickNight{}
		}
		WriteJSON(w, http.StatusOK, AIPicksResponse{Status: status, Weekend: friday.Format(time.DateOnly), Picks: picks})
	}
	if h.AI == nil || area == nil {
		reply("off", nil)
		return
	}

	picks, saved, err := queries.GetAIPicks(ctx, h.Pool, user.ID, friday, area.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	if saved {
		reply("ready", picks)
		return
	}
	logged, err := queries.HasLoggedNight(ctx, h.Pool, user.ID)
	if err != nil {
		InternalError(w, err)
		return
	}
	if !logged {
		reply("off", nil)
		return
	}

	key := user.ID + "|" + friday.Format(time.DateOnly) + "|" + area.ID
	if at, failed := aiPicksFailed.Load(key); failed && time.Since(at.(time.Time)) < aiPicksRetryAfter {
		reply("off", nil)
		return
	}
	if _, busy := aiPicksBusy.LoadOrStore(key, true); !busy {
		// The rest of the weekend from the caller's today.
		start := fromDay
		if start.Before(friday) {
			start = friday
		}
		go h.makeAIPicks(key, user.ID, area.ID, friday, start, friday.AddDate(0, 0, 2))
	}
	reply("pending", nil)
}

// makeAIPicks makes and keeps someone's weekend picks, in the background
// (the model takes a while): the weekend's RA nights ranked by their taste,
// then Claude's pick of them.
func (h *Handlers) makeAIPicks(key, userID, areaID string, friday, start, end time.Time) {
	defer aiPicksBusy.Delete(key)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	fail := func(err error) {
		slog.Error("ai picks", "err", err)
		aiPicksFailed.Store(key, time.Now())
	}

	events, err := h.RA.EventListings(ctx, areaID, start.Format(time.DateOnly), end.Format(time.DateOnly))
	if err != nil {
		fail(err)
		return
	}
	ranked, _, err := h.rankNights(ctx, userID, events)
	if err != nil {
		fail(err)
		return
	}
	nights, err := queries.GetNightsForAI(ctx, h.Pool, userID, aiPicksNights)
	if err != nil {
		fail(err)
		return
	}
	picks, err := h.AI.Pick(ctx, nights, ranked)
	if err != nil {
		fail(err)
		return
	}
	if err := queries.SaveAIPicks(ctx, h.Pool, userID, friday, areaID, picks); err != nil {
		fail(err)
	}
}

// How many of someone's latest nights the picks read.
const aiPicksNights = 25

// djGigDays is how far back and ahead a DJ page lists their RA gigs.
const djGigDays = 31

// DjGigsResponse is a DJ's gigs on Resident Advisor around now. ArtistURL
// is their RA page, null when RA has nobody by their name.
type DjGigsResponse struct {
	ArtistURL *string `json:"artistUrl" extensions:"x-nullable"`
	// About is the short description on their RA page, a sentence or two.
	About *string          `json:"about" extensions:"x-nullable"`
	Gigs  []domain.RAEvent `json:"gigs"`
}

// GetDjGigs godoc
//
//	@Summary		A DJ's gigs on Resident Advisor, a month back to a month ahead, and RA's short description of them
//	@Description	Found on RA by the DJ's name. Empty when RA has nobody by that name or can't be reached: it's extra, never an error on the DJ page.
//	@Tags			djs
//	@Produce		json
//	@Param			slug	path		string	true	"DJ slug"
//	@Success		200		{object}	DjGigsResponse
//	@Failure		404		{object}	errorEnvelope
//	@Router			/api/djs/{slug}/gigs [get]
func (h *Handlers) GetDjGigs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	d, err := queries.GetDjBySlug(ctx, h.Pool, chi.URLParam(r, "slug"))
	dj, ok := fetchOr404(w, d, err)
	if !ok {
		return
	}
	empty := DjGigsResponse{Gigs: []domain.RAEvent{}}
	artist, err := h.RA.ArtistByName(ctx, dj.Name)
	if err != nil {
		slog.Error("ra artist lookup failed", "error", err)
		WriteJSON(w, http.StatusOK, empty)
		return
	}
	if artist == nil {
		WriteJSON(w, http.StatusOK, empty)
		return
	}
	resp := DjGigsResponse{ArtistURL: &artist.URL, Gigs: []domain.RAEvent{}}
	// Each part is extra: one failing leaves the other.
	if blurb, err := h.RA.ArtistBlurb(ctx, artist.ID); err != nil {
		slog.Error("ra artist blurb failed", "error", err)
	} else if blurb != "" && !domain.IsObjectionable(blurb) {
		resp.About = &blurb
	}
	today := time.Now().UTC().Truncate(24 * time.Hour)
	gigs, err := h.RA.ArtistGigs(ctx, artist.ID,
		today.AddDate(0, 0, -djGigDays).Format(time.DateOnly), today.AddDate(0, 0, djGigDays).Format(time.DateOnly))
	if err != nil {
		slog.Error("ra artist gigs failed", "error", err)
	} else {
		resp.Gigs = gigs
	}
	WriteJSON(w, http.StatusOK, resp)
}
