package domain

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// Resident Advisor's listings feed the log screen's search: the nights on
// in someone's area over the last week, which prefill the log when picked.
// RA has no public API; this is the GraphQL endpoint ra.co itself calls, so
// keep the queries small and cached.

type RAArea struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Country string `json:"country"`
}

type RAArtist struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type RAVenue struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Address string `json:"address"`
	Area    string `json:"area"`
}

type RAEvent struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	// Date is the night's calendar day, YYYY-MM-DD.
	Date string `json:"date"`
	// StartTime/EndTime are local wall-clock times, RFC3339 without a zone
	// (RA doesn't give one).
	StartTime string     `json:"startTime"`
	EndTime   string     `json:"endTime"`
	FlyerURL  *string    `json:"flyerUrl" extensions:"x-nullable"`
	Attending int        `json:"attending"`
	URL       string     `json:"url"`
	Venue     RAVenue    `json:"venue"`
	Artists   []RAArtist `json:"artists"`
}

type raCacheEntry struct {
	value     any
	expiresAt time.Time
}

type RAClient struct {
	http *http.Client
	ttl  time.Duration

	// OnListings, when set, is handed every set of nights fetched from RA
	// (not ones served from the cache), in its own goroutine: the API keeps
	// their lineups for Discover's similar DJs.
	OnListings func([]RAEvent)

	mu    sync.Mutex
	cache map[string]raCacheEntry
}

func NewRAClient() *RAClient {
	return &RAClient{
		http:  &http.Client{Timeout: 8 * time.Second},
		ttl:   10 * time.Minute,
		cache: map[string]raCacheEntry{},
	}
}

func (c *RAClient) cached(key string, fetch func() (any, error)) (any, error) {
	c.mu.Lock()
	if e, ok := c.cache[key]; ok && e.expiresAt.After(time.Now()) {
		c.mu.Unlock()
		return e.value, nil
	}
	c.mu.Unlock()

	v, err := fetch()
	if err != nil {
		return nil, err
	}
	c.mu.Lock()
	// Drop expired entries as we go so the map can't grow without bound.
	for k, e := range c.cache {
		if e.expiresAt.Before(time.Now()) {
			delete(c.cache, k)
		}
	}
	c.cache[key] = raCacheEntry{value: v, expiresAt: time.Now().Add(c.ttl)}
	c.mu.Unlock()
	return v, nil
}

func (c *RAClient) query(ctx context.Context, query string, variables map[string]any, out any) error {
	body, err := json.Marshal(map[string]any{"query": query, "variables": variables})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://ra.co/graphql", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	// RA turns away requests that don't look like they come from its site.
	req.Header.Set("Referer", "https://ra.co/events")
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; Front Left/1.0; +https://frontleft.app)")

	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("resident advisor query failed: %d: %s", resp.StatusCode, bytes.TrimSpace(detail))
	}

	var envelope struct {
		Data   json.RawMessage `json:"data"`
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&envelope); err != nil {
		return err
	}
	if len(envelope.Errors) > 0 {
		return fmt.Errorf("resident advisor query failed: %s", envelope.Errors[0].Message)
	}
	return json.Unmarshal(envelope.Data, out)
}

// SearchAreas finds RA areas (cities and regions) by name.
func (c *RAClient) SearchAreas(ctx context.Context, q string) ([]RAArea, error) {
	key := "areas:" + strings.ToLower(q)
	v, err := c.cached(key, func() (any, error) {
		var data struct {
			Search []struct {
				ID          string `json:"id"`
				Value       string `json:"value"`
				CountryName string `json:"countryName"`
			} `json:"search"`
		}
		err := c.query(ctx, `query($q: String!) {
			search(searchTerm: $q, limit: 8, indices: [AREA], includeNonLive: false) { id value countryName }
		}`, map[string]any{"q": q}, &data)
		if err != nil {
			return nil, err
		}
		out := make([]RAArea, 0, len(data.Search))
		for _, s := range data.Search {
			out = append(out, RAArea{ID: s.ID, Name: s.Value, Country: s.CountryName})
		}
		return out, nil
	})
	if err != nil {
		return nil, err
	}
	return v.([]RAArea), nil
}

const raEventFields = `id title date startTime endTime contentUrl attending
	images { filename type }
	venue { id name address area { name } }
	artists { id name }`

type raEventNode struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Date      string `json:"date"`
	StartTime string `json:"startTime"`
	EndTime   string `json:"endTime"`
	URL       string `json:"contentUrl"`
	Attending int    `json:"attending"`
	Images    []struct {
		Filename string `json:"filename"`
		Type     string `json:"type"`
	} `json:"images"`
	Venue *struct {
		ID      string `json:"id"`
		Name    string `json:"name"`
		Address string `json:"address"`
		Area    *struct {
			Name string `json:"name"`
		} `json:"area"`
	} `json:"venue"`
	Artists []RAArtist `json:"artists"`
}

// RA's times are local wall-clock with a fake ".000" and no zone.
func trimRATime(s string) string {
	return strings.TrimSuffix(s, ".000")
}

func (n raEventNode) toEvent() RAEvent {
	e := RAEvent{
		ID:        n.ID,
		Title:     n.Title,
		Date:      n.Date,
		StartTime: trimRATime(n.StartTime),
		EndTime:   trimRATime(n.EndTime),
		Attending: n.Attending,
		URL:       "https://ra.co" + n.URL,
		Artists:   n.Artists,
	}
	if len(e.Date) >= 10 {
		e.Date = e.Date[:10]
	}
	if e.Artists == nil {
		e.Artists = []RAArtist{}
	}
	for _, img := range n.Images {
		if img.Type == "FLYERFRONT" && img.Filename != "" {
			url := img.Filename
			e.FlyerURL = &url
			break
		}
	}
	if n.Venue != nil {
		e.Venue = RAVenue{ID: n.Venue.ID, Name: n.Venue.Name, Address: n.Venue.Address}
		if n.Venue.Area != nil {
			e.Venue.Area = n.Venue.Area.Name
		}
	}
	return e
}

// raListingsPageSize is how many nights RA returns a page, its most.
const raListingsPageSize = 100

// raMaxListingPages caps how far AllEventListings pages: a big city's
// fortnight runs to several hundred nights.
const raMaxListingPages = 6

// listingsPage fetches one page of the nights listed in an RA area between
// two days (inclusive, YYYY-MM-DD), most attended first, and how many there
// are in all. Multi-day events are listed once per day; repeats are left in.
func (c *RAClient) listingsPage(ctx context.Context, areaID, from, to string, page int) ([]RAEvent, int, error) {
	var data struct {
		EventListings struct {
			TotalResults int `json:"totalResults"`
			Data         []struct {
				Event raEventNode `json:"event"`
			} `json:"data"`
		} `json:"eventListings"`
	}
	var area int
	if _, err := fmt.Sscan(areaID, &area); err != nil {
		return nil, 0, fmt.Errorf("bad RA area id %q", areaID)
	}
	err := c.query(ctx, `query($f: FilterInputDtoInput, $page: Int) {
		eventListings(filters: $f, pageSize: `+fmt.Sprint(raListingsPageSize)+`, page: $page, sort: { attending: { priority: 1, order: DESCENDING } }) {
			totalResults
			data { event { `+raEventFields+` } }
		}
	}`, map[string]any{
		"f": map[string]any{
			"areas":       map[string]any{"eq": area},
			"listingDate": map[string]any{"gte": from, "lte": to},
		},
		"page": page,
	}, &data)
	if err != nil {
		return nil, 0, err
	}
	out := make([]RAEvent, len(data.EventListings.Data))
	for i, d := range data.EventListings.Data {
		out[i] = d.Event.toEvent()
	}
	return out, data.EventListings.TotalResults, nil
}

// dedupeRAEvents keeps the first of each event (multi-day events are
// listed once per day), in order.
func dedupeRAEvents(events []RAEvent) []RAEvent {
	out := make([]RAEvent, 0, len(events))
	seen := map[string]bool{}
	for _, e := range events {
		if seen[e.ID] {
			continue
		}
		seen[e.ID] = true
		out = append(out, e)
	}
	return out
}

// EventListings returns the most attended nights listed in an RA area
// between two days (inclusive, YYYY-MM-DD), most attended first: RA's
// first page.
func (c *RAClient) EventListings(ctx context.Context, areaID, from, to string) ([]RAEvent, error) {
	key := fmt.Sprintf("listings:%s:%s:%s", areaID, from, to)
	v, err := c.cached(key, func() (any, error) {
		events, _, err := c.listingsPage(ctx, areaID, from, to, 1)
		if err != nil {
			return nil, err
		}
		out := dedupeRAEvents(events)
		if c.OnListings != nil {
			go c.OnListings(out)
		}
		return out, nil
	})
	if err != nil {
		return nil, err
	}
	return v.([]RAEvent), nil
}

// AllEventListings is EventListings past RA's first page: every night
// listed in the area between the two days (up to raMaxListingPages pages),
// most attended first, so a search finds the small ones too.
func (c *RAClient) AllEventListings(ctx context.Context, areaID, from, to string) ([]RAEvent, error) {
	key := fmt.Sprintf("all-listings:%s:%s:%s", areaID, from, to)
	v, err := c.cached(key, func() (any, error) {
		first, total, err := c.listingsPage(ctx, areaID, from, to, 1)
		if err != nil {
			return nil, err
		}
		pages := min((total+raListingsPageSize-1)/raListingsPageSize, raMaxListingPages)
		rest := make([][]RAEvent, max(pages-1, 0))
		errs := make([]error, len(rest))
		var wg sync.WaitGroup
		for i := range rest {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				rest[i], _, errs[i] = c.listingsPage(ctx, areaID, from, to, i+2)
			}(i)
		}
		wg.Wait()
		all := first
		for i, page := range rest {
			// A page that failed is left out: most of the nights beat none.
			if errs[i] == nil {
				all = append(all, page...)
			}
		}
		out := dedupeRAEvents(all)
		if c.OnListings != nil {
			go c.OnListings(out)
		}
		return out, nil
	})
	if err != nil {
		return nil, err
	}
	return v.([]RAEvent), nil
}

// RAEventMatches reports whether every word of q is in the night's title,
// venue or lineup, ignoring case and accents: "ben ufo nowadays" finds Ben
// UFO's night at Nowadays, "dixon" finds a night billed "DIXÔN".
func RAEventMatches(e RAEvent, q string) bool {
	parts := []string{e.Title, e.Venue.Name}
	for _, a := range e.Artists {
		parts = append(parts, a.Name)
	}
	haystack := foldText(strings.Join(parts, " "))
	words := strings.Fields(foldText(q))
	for _, w := range words {
		if !strings.Contains(haystack, w) {
			return false
		}
	}
	return len(words) > 0
}

// foldText lowercases s and strips its accents.
func foldText(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if !unicode.Is(unicode.Mn, r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// Event fetches one RA event by id.
func (c *RAClient) Event(ctx context.Context, id string) (*RAEvent, error) {
	v, err := c.cached("event:"+id, func() (any, error) {
		var data struct {
			Event *raEventNode `json:"event"`
		}
		if err := c.query(ctx, `query($id: ID!) { event(id: $id) { `+raEventFields+` } }`,
			map[string]any{"id": id}, &data); err != nil {
			return nil, err
		}
		if data.Event == nil {
			return (*RAEvent)(nil), nil
		}
		e := data.Event.toEvent()
		return &e, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*RAEvent), nil
}

// RAEventName guesses the party's name from an RA title. "Serum: Dixon"
// is the Serum party; a title that's just the lineup ("Wata Igarashi all
// night long / ISAbella"), led by it ("Dixon: All Night Long") or just the
// venue has no party name, so the log is headed by the venue instead.
func RAEventName(e RAEvent) string {
	title := strings.TrimSpace(e.Title)
	// The party's name comes before what's said about who's playing:
	// "Serum: Dixon", "Mister Saturday Night with Honey Dijon",
	// "Dekmantel presents Job Jobse", "Sustain-Release - Winter".
	lower := strings.ToLower(title)
	for _, sep := range []string{": ", " with ", " w/ ", " presents ", " pres. ", " feat. ", " ft. ", " - ", " – ", " — ", " | "} {
		if i := strings.Index(lower, sep); i > 0 {
			title, lower = strings.TrimSpace(title[:i]), lower[:i]
		}
	}
	for _, a := range e.Artists {
		if name := RAArtistName(a.Name); name != "" && containsWords(title, name) {
			return ""
		}
	}
	if strings.EqualFold(title, e.Venue.Name) {
		return ""
	}
	return title
}

// containsWords reports whether s contains phrase as whole words, ignoring
// case: "Ben UFO b2b Joy O" contains "Joy O", "Gamechanger" not "Ame".
func containsWords(s, phrase string) bool {
	s, phrase = strings.ToLower(s), strings.ToLower(phrase)
	isWordRune := func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }
	for start := 0; ; {
		i := strings.Index(s[start:], phrase)
		if i < 0 {
			return false
		}
		i += start
		end := i + len(phrase)
		before, _ := utf8.DecodeLastRuneInString(s[:i])
		after, _ := utf8.DecodeRuneInString(s[end:])
		if (i == 0 || !isWordRune(before)) && (end == len(s) || !isWordRune(after)) {
			return true
		}
		_, size := utf8.DecodeRuneInString(s[i:])
		start = i + size
	}
}

// IsRAImageURL is whether u is an image on Resident Advisor's own site or
// CDN, over https: the only pictures an event takes from RA.
func IsRAImageURL(u string) bool {
	parsed, err := url.Parse(u)
	if err != nil || parsed.Scheme != "https" {
		return false
	}
	host := strings.ToLower(parsed.Hostname())
	return host == "ra.co" || strings.HasSuffix(host, ".ra.co")
}

// RAEventImage is the picture an event takes from an RA night it's logged
// from: the night's flyer, when the party it names is that event (so a
// night can't hand its flyer to some other event). "" when there's none.
func RAEventImage(e RAEvent, eventName string) string {
	if e.FlyerURL == nil || !IsRAImageURL(*e.FlyerURL) {
		return ""
	}
	if name := RAEventName(e); name == "" || !SameNameLoosely(name, eventName) {
		return ""
	}
	return *e.FlyerURL
}

// RADayNight says whether a night ran during the day, at night, or both,
// from its local start and end times. Unknown times count as night.
func RADayNight(e RAEvent) (isDay, isNight bool) {
	const layout = "2006-01-02T15:04:05"
	start, err1 := time.Parse(layout, e.StartTime)
	end, err2 := time.Parse(layout, e.EndTime)
	if err1 != nil || err2 != nil {
		return false, true
	}
	isDay = start.Hour() >= 6 && start.Hour() < 17
	isNight = !isDay || end.Hour() >= 21 || end.YearDay() != start.YearDay()
	return isDay, isNight
}

// RA lists New York as one area, but Google Places gives venues there
// borough or neighborhood cities.
var raAreaAliases = map[string]string{
	"brooklyn": "New York City", "queens": "New York City", "manhattan": "New York City",
	"bronx": "New York City", "the bronx": "New York City", "staten island": "New York City",
	"new york": "New York City", "ridgewood": "New York City", "maspeth": "New York City",
	"bushwick": "New York City", "long island city": "New York City",
}

// RAAreaQuery is what to search RA's areas for to find a city's area.
func RAAreaQuery(city string) string {
	if alias, ok := raAreaAliases[strings.ToLower(strings.TrimSpace(city))]; ok {
		return alias
	}
	return strings.TrimSpace(city)
}

// RAArtistName drops RA's billing notes from a lineup name: "Louis Marlo
// (live)" is Louis Marlo.
func RAArtistName(name string) string {
	name = strings.TrimSpace(name)
	if i := strings.LastIndex(name, " ("); i > 0 && strings.HasSuffix(name, ")") {
		name = strings.TrimSpace(name[:i])
	}
	return name
}

// SameNameLoosely compares names (artists, areas) loosely: case, spacing and punctuation
// aside ("DjRUM" is "Djrum", "Âme" is not "Ame" though).
func SameNameLoosely(a, b string) bool {
	norm := func(s string) string {
		var sb strings.Builder
		for _, r := range strings.ToLower(s) {
			if unicode.IsLetter(r) || unicode.IsDigit(r) {
				sb.WriteRune(r)
			}
		}
		return sb.String()
	}
	na, nb := norm(a), norm(b)
	if na == "" || nb == "" {
		return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
	}
	return na == nb
}

// raArtistGigLimit is how many gigs each way (coming up, gone) are asked of
// RA for one artist: plenty for a month either side of a busy touring DJ.
const raArtistGigLimit = 40

// RAArtistPage is an artist found on RA: their id and their page.
type RAArtistPage struct {
	ID   string
	Name string
	URL  string
}

// ArtistByName finds the RA artist named like `name` (loosely: case, spacing
// and punctuation aside), or nil when RA's search has nobody by that name.
func (c *RAClient) ArtistByName(ctx context.Context, name string) (*RAArtistPage, error) {
	key := LooseKey(name)
	if key == "" {
		return nil, nil
	}
	v, err := c.cached("artist:"+key, func() (any, error) {
		var data struct {
			Search []struct {
				ID         string `json:"id"`
				Value      string `json:"value"`
				ContentURL string `json:"contentUrl"`
			} `json:"search"`
		}
		err := c.query(ctx, `query($q: String) {
			search(searchTerm: $q, limit: 5, indices: [ARTIST], includeNonLive: false) { id value contentUrl }
		}`, map[string]any{"q": name}, &data)
		if err != nil {
			return nil, err
		}
		for _, s := range data.Search {
			if SameNameLoosely(s.Value, name) {
				return &RAArtistPage{ID: s.ID, Name: s.Value, URL: "https://ra.co" + s.ContentURL}, nil
			}
		}
		return (*RAArtistPage)(nil), nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*RAArtistPage), nil
}

// raBlurbMax is about two sentences: a DJ page's description stays short.
const raBlurbMax = 240

// ArtistBlurb is the short description on an artist's RA page ("Few artists
// walk the line between past and future as well as Dixon."), trimmed to a
// sentence or two; "" when they have none.
func (c *RAClient) ArtistBlurb(ctx context.Context, artistID string) (string, error) {
	var id int
	if _, err := fmt.Sscan(artistID, &id); err != nil {
		return "", fmt.Errorf("bad RA artist id %q", artistID)
	}
	v, err := c.cached("artist-blurb:"+artistID, func() (any, error) {
		var data struct {
			Artist *struct {
				Biography *struct {
					Blurb string `json:"blurb"`
				} `json:"biography"`
			} `json:"artist"`
		}
		err := c.query(ctx, `query($id: ID!) { artist(id: $id) { biography { blurb } } }`,
			map[string]any{"id": id}, &data)
		if err != nil {
			return nil, err
		}
		if data.Artist == nil || data.Artist.Biography == nil {
			return "", nil
		}
		return ShortBlurb(data.Artist.Biography.Blurb, raBlurbMax), nil
	})
	if err != nil {
		return "", err
	}
	return v.(string), nil
}

// ShortBlurb tidies a bio into at most max characters: whitespace and line
// breaks collapsed, RA's ".." cut-off dropped, and cut after the last whole
// sentence that fits, or else at a word with an ellipsis.
func ShortBlurb(text string, max int) string {
	text = strings.Join(strings.Fields(text), " ")
	text = strings.TrimRight(strings.TrimSuffix(text, ".."), " ")
	if len([]rune(text)) <= max {
		return text
	}
	cut := string([]rune(text)[:max])
	if i := strings.LastIndexAny(cut, ".!?"); i >= max/3 {
		return cut[:i+1]
	}
	if i := strings.LastIndex(cut, " "); i > 0 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, ",;:-– ") + "…"
}

// ArtistGigs lists the RA nights an artist plays between two days
// (inclusive, YYYY-MM-DD), in date order.
func (c *RAClient) ArtistGigs(ctx context.Context, artistID, from, to string) ([]RAEvent, error) {
	var id int
	if _, err := fmt.Sscan(artistID, &id); err != nil {
		return nil, fmt.Errorf("bad RA artist id %q", artistID)
	}
	v, err := c.cached("artist-gigs:"+artistID+":"+from+":"+to, func() (any, error) {
		var data struct {
			Artist *struct {
				Upcoming []raEventNode `json:"upcoming"`
				Past     []raEventNode `json:"past"`
			} `json:"artist"`
		}
		err := c.query(ctx, `query($id: ID!) { artist(id: $id) {
			upcoming: events(limit: `+fmt.Sprint(raArtistGigLimit)+`, type: LATEST) { `+raEventFields+` }
			past: events(limit: `+fmt.Sprint(raArtistGigLimit)+`, type: PREVIOUS) { `+raEventFields+` }
		} }`, map[string]any{"id": id}, &data)
		if err != nil {
			return nil, err
		}
		out := []RAEvent{}
		if data.Artist == nil {
			return out, nil
		}
		for _, n := range append(data.Artist.Past, data.Artist.Upcoming...) {
			e := n.toEvent()
			if e.Date >= from && e.Date <= to {
				out = append(out, e)
			}
		}
		out = dedupeRAEvents(out)
		sort.SliceStable(out, func(i, j int) bool { return out[i].Date < out[j].Date })
		return out, nil
	})
	if err != nil {
		return nil, err
	}
	return v.([]RAEvent), nil
}
