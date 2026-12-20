package domain

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// Discover's weekend picks: Claude reads what someone has logged (the
// nights, what they wrote about them and each set, the tracks they
// highlighted) and picks up to three of this weekend's RA nights near them,
// saying why in their own terms. Made at most once per person and weekend
// (the handler keeps them), and capped app-wide by the day.

const (
	aiPicksModel = "claude-opus-5-5"
	// Most picks it may return, and the reasons' length on a card.
	AIPicksMax        = 3
	aiReasonMaxRunes  = 280
	aiNightTextRunes  = 600
	aiSetTextRunes    = 300
	aiMaxCandidates   = 40
	aiMaxLineupShown  = 10
	aiMaxTracksPerRow = 5
)

// ErrAIOverBudget is returned once the day's picks are used up.
var ErrAIOverBudget = errors.New("ai picks over daily budget")

// AINight is one night someone logged, as the picks see it.
type AINight struct {
	Date   string
	When   string
	Event  string
	Venue  string
	Text   string
	Sets   []AISet
	Tags   []string
	Tracks []string
}

type AISet struct {
	DJ   string `json:"dj"`
	Text string `json:"text"`
}

// AIPickNight is a picked night and why, as the app shows it.
type AIPickNight struct {
	Event       RAEvent  `json:"event"`
	Reason      string   `json:"reason"`
	SeenArtists []string `json:"seenArtists"`
	VenueVisits int      `json:"venueVisits"`
}

// DayNight words when someone went, as the log form does.
func DayNight(isDay, isNight bool) string {
	switch {
	case isDay && isNight:
		return "day into night"
	case isDay:
		return "day"
	default:
		return "night"
	}
}

// AIPicker is the app's Claude client: the weekend picks, and the short
// pieces it writes (how people describe a DJ, someone's sound; see
// ai_writing.go), each with its own app-wide daily budget.
type AIPicker struct {
	client anthropic.Client

	picks   aiBudget
	writing aiBudget
}

// NewAIPicker returns nil without an API key: no picks, nothing written.
func NewAIPicker(apiKey string, picksDailyLimit, writingDailyLimit int) *AIPicker {
	if apiKey == "" {
		return nil
	}
	return &AIPicker{
		client:  anthropic.NewClient(option.WithAPIKey(apiKey), option.WithRequestTimeout(2*time.Minute)),
		picks:   aiBudget{limit: picksDailyLimit},
		writing: aiBudget{limit: writingDailyLimit},
	}
}

// aiBudget counts the calls made today (UTC) against a limit (0: none).
type aiBudget struct {
	mu    sync.Mutex
	day   string
	used  int
	limit int
}

func (b *aiBudget) spend() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	today := time.Now().UTC().Format(time.DateOnly)
	if b.day != today {
		b.day, b.used = today, 0
	}
	if b.limit > 0 && b.used >= b.limit {
		return ErrAIOverBudget
	}
	b.used++
	return nil
}

// ask sends one request whose answer is JSON in `schema`, and decodes it
// into out.
func (p *AIPicker) ask(ctx context.Context, system, prompt string, schema json.RawMessage, effort anthropic.BetaOutputConfigEffort, out any) error {
	msg, err := p.client.Beta.Messages.New(ctx, anthropic.BetaMessageNewParams{
		Model:     aiPicksModel,
		MaxTokens: 16000,
		System:    []anthropic.BetaTextBlockParam{{Text: system}},
		Messages: []anthropic.BetaMessageParam{
			anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock(prompt)),
		},
		OutputConfig: anthropic.BetaOutputConfigParam{
			Effort: effort,
			Format: anthropic.BetaJSONOutputFormatParam{Schema: schema},
		},
		// A request the model declines is retried on another one instead
		// of coming back empty.
		Betas:     []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01},
		Fallbacks: anthropic.BetaFallbacksParamOfDefault(),
	})
	if err != nil {
		return err
	}
	if msg.StopReason == anthropic.BetaStopReasonRefusal {
		return fmt.Errorf("ai request declined")
	}
	if msg.StopReason == anthropic.BetaStopReasonMaxTokens {
		return fmt.Errorf("ai request ran out of tokens")
	}
	return msg.ParseOutput(out)
}

const aiPicksSystem = `You pick nights out for someone who uses Front Left, an app where people log the club nights they've been to and write about the night and the DJs' sets.

You get their logged nights, newest first, with what they wrote, and this weekend's nights near them from Resident Advisor. Each night comes with signals the app already found: DJs they've seen, DJs who play the same nights as ones they've seen, DJs their friends saw, and how often they've been to the club.

Pick the 1 to 3 nights this weekend they'd most want to go to. A weak pick is worse than none: if only one night really fits, return one, and if nothing fits, return none.

For each pick, write the reason to them ("you") in one or two short sentences, grounded in their own history: a DJ they've seen, something they wrote about a set, a club they keep going back to, a sound or a feeling they keep describing. Paraphrase their words when it helps. Only say what an artist sounds like when you are sure of it, and never invent facts about a night or an artist. Don't rate or rank DJs ("best", "legendary", "top"): the app is about what people enjoyed, not scores. No hype, no exclamation marks, no emoji. Keep each reason under 200 characters.

Use only event ids from the list.`

// aiPicksSchema is the answer's shape: the picks, best first.
var aiPicksSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"picks": {
			"type": "array",
			"items": {
				"type": "object",
				"properties": {
					"eventId": {"type": "string"},
					"reason": {"type": "string"}
				},
				"required": ["eventId", "reason"],
				"additionalProperties": false
			}
		}
	},
	"required": ["picks"],
	"additionalProperties": false
}`)

// Pick asks Claude for this weekend's picks. `nights` are what they logged,
// newest first; `ranked` the weekend's nights as RankForYou scored them,
// best first (only the first aiMaxCandidates are offered).
func (p *AIPicker) Pick(ctx context.Context, nights []AINight, ranked []ForYouNight) ([]AIPickNight, error) {
	if len(ranked) > aiMaxCandidates {
		ranked = ranked[:aiMaxCandidates]
	}
	if len(nights) == 0 || len(ranked) == 0 {
		return []AIPickNight{}, nil
	}
	if err := p.picks.spend(); err != nil {
		return nil, err
	}
	var out struct {
		Picks []aiRawPick `json:"picks"`
	}
	if err := p.ask(ctx, aiPicksSystem, aiPicksPrompt(nights, ranked), aiPicksSchema, anthropic.BetaOutputConfigEffortMedium, &out); err != nil {
		return nil, err
	}
	return keepPicks(out.Picks, ranked), nil
}

type aiRawPick struct {
	EventID string `json:"eventId"`
	Reason  string `json:"reason"`
}

// keepPicks turns the model's answer into the picks to show: only nights it
// was offered, each once, with a reason that passes the content filter, at
// most AIPicksMax, in its order.
func keepPicks(raw []aiRawPick, ranked []ForYouNight) []AIPickNight {
	byID := map[string]ForYouNight{}
	for _, n := range ranked {
		byID[n.Event.ID] = n
	}
	picks := []AIPickNight{}
	for _, pick := range raw {
		n, ok := byID[pick.EventID]
		reason := strings.TrimSpace(pick.Reason)
		if !ok || reason == "" || IsObjectionable(reason) {
			continue
		}
		delete(byID, pick.EventID)
		picks = append(picks, AIPickNight{
			Event:       n.Event,
			Reason:      truncateRunes(reason, aiReasonMaxRunes),
			SeenArtists: n.SeenArtists,
			VenueVisits: n.VenueVisits,
		})
		if len(picks) == AIPicksMax {
			break
		}
	}
	return picks
}

// aiPicksPrompt writes out their nights and the weekend's, as plain text.
// Friends are counted, never named: other people's usernames stay out.
func aiPicksPrompt(nights []AINight, ranked []ForYouNight) string {
	var b strings.Builder
	b.WriteString("Their logged nights, newest first:\n")
	writeAINights(&b, nights, true)

	b.WriteString("\nThis weekend's nights near them:\n")
	for _, n := range ranked {
		e := n.Event
		var artists []string
		for _, a := range firstN(e.Artists, aiMaxLineupShown) {
			artists = append(artists, a.Name)
		}
		fmt.Fprintf(&b, "\n- id %s, %s: %s at %s", e.ID, e.Date, e.Title, orDash(e.Venue.Name))
		if e.Attending > 0 {
			fmt.Fprintf(&b, " (%d going on RA)", e.Attending)
		}
		b.WriteString("\n")
		if len(artists) > 0 {
			fmt.Fprintf(&b, "  Lineup: %s\n", strings.Join(artists, ", "))
		}
		var signals []string
		for _, r := range n.Reasons {
			// Friend reasons name friends ("@jane saw X"): say a friend did.
			if i := strings.Index(r, " saw "); strings.HasPrefix(r, "@") && i > 0 {
				r = "A friend saw " + r[i+len(" saw "):]
			}
			signals = append(signals, r)
		}
		switch {
		case n.VenueVisits == 1:
			signals = append(signals, "They've been to this club once")
		case n.VenueVisits > 1:
			signals = append(signals, fmt.Sprintf("They've been to this club %d times", n.VenueVisits))
		}
		if len(signals) > 0 {
			fmt.Fprintf(&b, "  Signals: %s\n", strings.Join(signals, "; "))
		}
	}
	return b.String()
}

func oneLine(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

func orDash(s string) string {
	if s == "" {
		return "-"
	}
	return s
}

func firstN[T any](s []T, n int) []T {
	if len(s) > n {
		return s[:n]
	}
	return s
}

func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)
	return strings.TrimSpace(string(r[:n-1])) + "…"
}

// writeAINights writes out someone's logged nights: each one's event,
// venue, DJs, what they wrote, tracks and tags, and with withDates when it
// was (the sound leaves dates out, so it reads their taste as a whole and
// not their latest weekend).
func writeAINights(b *strings.Builder, nights []AINight, withDates bool) {
	for _, n := range nights {
		title := n.Event
		if title == "" {
			title = "(no event name)"
		}
		if withDates {
			fmt.Fprintf(b, "\n- %s, %s: %s at %s\n", n.Date, n.When, title, orDash(n.Venue))
		} else {
			fmt.Fprintf(b, "\n- %s: %s at %s\n", n.When, title, orDash(n.Venue))
		}
		var djs []string
		for _, s := range n.Sets {
			djs = append(djs, s.DJ)
		}
		if len(djs) > 0 {
			fmt.Fprintf(b, "  Saw: %s\n", strings.Join(djs, ", "))
		}
		if t := oneLine(n.Text); t != "" {
			fmt.Fprintf(b, "  They wrote: %q\n", truncateRunes(t, aiNightTextRunes))
		}
		for _, s := range n.Sets {
			if t := oneLine(s.Text); t != "" {
				fmt.Fprintf(b, "  On %s's set: %q\n", s.DJ, truncateRunes(t, aiSetTextRunes))
			}
		}
		if len(n.Tracks) > 0 {
			fmt.Fprintf(b, "  Tracks they highlighted: %s\n", strings.Join(firstN(n.Tracks, aiMaxTracksPerRow), "; "))
		}
		if len(n.Tags) > 0 {
			fmt.Fprintf(b, "  Tags: %s\n", strings.Join(n.Tags, ", "))
		}
	}
}
