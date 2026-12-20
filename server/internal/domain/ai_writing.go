package domain

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
)

// Short pieces Claude writes from what people logged: how people describe
// a DJ's sets (on the DJ's page), and someone's sound (on their profile).
// Both are made in the background, kept, and remade only now and then;
// they count against the writing budget, not the weekend picks'. No
// usernames go in, and what comes out passes the content filter.

const (
	aiDjSummaryMaxRunes  = 420
	aiSoundHeadlineRunes = 60
	aiSoundBodyRunes     = 420
	aiDjSetTextRunes     = 400
	aiDjNightTextRunes   = 300
	aiDjMaxTracks        = 12
	aiSoundMaxTrackPosts = 20
)

// AIDjSet is one person's night with a DJ, as the DJ summary sees it: what
// they wrote about the set (and the night, when it was the DJ's alone).
type AIDjSet struct {
	Date      string
	Venue     string
	SetText   string
	NightText string
	Tags      []string
}

// AITrack is a track, as "Artist - Title", with what someone said about it.
type AITrack struct {
	Track string
	Note  string
}

// AISound is someone's sound: a short headline and a few sentences.
type AISound struct {
	Headline string `json:"headline"`
	Body     string `json:"body"`
}

const aiDjSummarySystem = `You write a short summary for a DJ's page on Front Left, an app where people log the club nights they've been to and write about the DJs' sets.

You get what people wrote about this DJ's sets, newest first, with the tags they put on those nights and tracks they highlighted from the sets. Summarize how people describe the DJ's sets: the sound, the energy, how the sets move, the moments people keep mentioning, the rooms they play. Write two to three sentences, as a description of what people say ("People describe...", "Sets tend to..."), in plain, specific words taken from what people wrote.

Only say what the writing supports. Never invent facts about the DJ, their career, labels or releases, and only name a track or a club if it appears below. Don't rate or rank the DJ or compare them to others ("best", "legendary", "underrated", "top"): the app is about what people enjoyed, not scores. If people disagree, you can say the sets split people, without picking a side. Never mention or quote anyone by name. No hype, no exclamation marks, no emoji. Keep it under 380 characters.

If the writing is too thin or too vague to say anything specific, return an empty summary.`

var aiDjSummarySchema = json.RawMessage(`{
	"type": "object",
	"properties": {"summary": {"type": "string"}},
	"required": ["summary"],
	"additionalProperties": false
}`)

// DescribeDj writes how people describe djName's sets from `sets` (newest
// first) and `tracks` people highlighted from them. "" means there wasn't
// enough to say (or what came back didn't pass the content filter).
func (p *AIPicker) DescribeDj(ctx context.Context, djName string, sets []AIDjSet, tracks []string) (string, error) {
	if len(sets) == 0 {
		return "", nil
	}
	if err := p.writing.spend(); err != nil {
		return "", err
	}
	var out struct {
		Summary string `json:"summary"`
	}
	if err := p.ask(ctx, aiDjSummarySystem, aiDjSummaryPrompt(djName, sets, tracks), aiDjSummarySchema,
		anthropic.BetaOutputConfigEffortLow, &out); err != nil {
		return "", err
	}
	return keepWriting(out.Summary, aiDjSummaryMaxRunes), nil
}

func aiDjSummaryPrompt(djName string, sets []AIDjSet, tracks []string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "The DJ: %s\n\nWhat people wrote about their sets, newest first:\n", djName)
	for _, s := range sets {
		fmt.Fprintf(&b, "\n- %s at %s\n", s.Date, orDash(s.Venue))
		if t := oneLine(s.SetText); t != "" {
			fmt.Fprintf(&b, "  On the set: %q\n", truncateRunes(t, aiDjSetTextRunes))
		}
		if t := oneLine(s.NightText); t != "" {
			fmt.Fprintf(&b, "  On the night: %q\n", truncateRunes(t, aiDjNightTextRunes))
		}
		if len(s.Tags) > 0 {
			fmt.Fprintf(&b, "  Tags: %s\n", strings.Join(s.Tags, ", "))
		}
	}
	if len(tracks) > 0 {
		fmt.Fprintf(&b, "\nTracks people highlighted from their sets: %s\n", strings.Join(firstN(tracks, aiDjMaxTracks), "; "))
	}
	return b.String()
}

const aiSoundSystem = `You write someone's "sound" for their profile on Front Left, an app where people log the club nights they've been to and write about the night and the DJs' sets. It's shown to them and to anyone who visits their profile, and they asked for it, so have fun with it.

You get the nights they've logged, with what they wrote, and tracks they've posted as ones they love or have on repeat. Sum up their taste and what kind of raver they are in general, from the patterns across all their nights, the way a friend in the smoking area at 4am would: punchy, specific and a little silly. Tease them affectionately about their habits (the DJ they follow from club to club, the club they basically live at, how they only go out in daylight or never leave before close, the one genre they swear they're "branching out" from) and make playful observations about their relationship with the DJs they keep seeing. The joke is always with them, never at them: warm, never mean, nothing about looks, body, money, identity or anything they'd be embarrassed by in front of their friends.

Return a headline of two to six words that captures them like a nickname or a record sleeve's title, and a body of two or three short, punchy sentences. Write about them in the third person, as "they", never "you", never a name or a gendered pronoun. Ground every claim and joke in what they logged; name DJs, clubs or tracks only if they appear below, and say what a DJ sounds like only when what they wrote says so. Be playful about DJs too, but never knock one, rate or rank them ("best", "top", "overrated"). No jokes about drugs, drinking or anyone's state on the night. No exclamation marks, no emoji, no hype words (epic, insane, unforgettable, vibes, ultimate). Don't talk about time or recency: no dates, no "lately", "this week", "this month" or "a big weekend", and don't recap a run of recent nights; it should still be true of them a year from now. Keep the body under 380 characters.`

var aiSoundSchema = json.RawMessage(`{
	"type": "object",
	"properties": {
		"headline": {"type": "string"},
		"body": {"type": "string"}
	},
	"required": ["headline", "body"],
	"additionalProperties": false
}`)

// DescribeSound writes someone's sound from their nights (newest first)
// and the tracks they've posted. A nil sound means what came back was
// empty or didn't pass the content filter.
func (p *AIPicker) DescribeSound(ctx context.Context, nights []AINight, tracks []AITrack) (*AISound, error) {
	if len(nights) == 0 {
		return nil, nil
	}
	if err := p.writing.spend(); err != nil {
		return nil, err
	}
	var out AISound
	if err := p.ask(ctx, aiSoundSystem, aiSoundPrompt(nights, tracks), aiSoundSchema,
		anthropic.BetaOutputConfigEffortLow, &out); err != nil {
		return nil, err
	}
	headline := keepWriting(out.Headline, aiSoundHeadlineRunes)
	body := keepWriting(out.Body, aiSoundBodyRunes)
	if headline == "" || body == "" {
		return nil, nil
	}
	return &AISound{Headline: headline, Body: body}, nil
}

func aiSoundPrompt(nights []AINight, tracks []AITrack) string {
	var b strings.Builder
	// The same nights the weekend picks read, without their dates.
	b.WriteString("Their logged nights:\n")
	writeAINights(&b, nights, false)
	if len(tracks) > 0 {
		b.WriteString("\nTracks they posted as ones they love or have on repeat:\n")
		for _, t := range firstN(tracks, aiSoundMaxTrackPosts) {
			fmt.Fprintf(&b, "- %s", t.Track)
			if n := oneLine(t.Note); n != "" {
				fmt.Fprintf(&b, ": %q", truncateRunes(n, aiSetTextRunes))
			}
			b.WriteString("\n")
		}
	}
	return b.String()
}

// keepWriting is a written piece ready to show: trimmed to max runes, or ""
// when it's empty or fails the content filter.
func keepWriting(s string, max int) string {
	s = oneLine(s)
	if s == "" || IsObjectionable(s) {
		return ""
	}
	return truncateRunes(s, max)
}
