// Command backfill-event-images finds Resident Advisor flyers for events
// logged before events kept one, and prints the SQL to save them. It only
// reads: point DATABASE_URL at any database (the read-only production
// tunnel from `npm run db:prod` works), review what it found, then run the
// printed statements where writes are allowed.
//
// An event has no RA id, so each night logged under it is looked up the
// way the log screen finds it: the venue's city as an RA area, that day's
// listings there, and the listing whose party name is the event's (the
// same check as logging a night from RA, domain.RAEventImage).
package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"beatboxd/server/internal/domain"
)

type night struct {
	eventID, eventName, date, city string
}

func main() {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		log.Fatal("DATABASE_URL is required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	// Every event's nights, newest first. Doesn't read events.image_url, so
	// it runs before migration 0035 too; the printed UPDATEs skip events
	// that already have a picture.
	rows, err := pool.Query(ctx, `
		SELECT e.id, e.name, to_char(r.seen_at, 'YYYY-MM-DD'), COALESCE(NULLIF(v.city, ''), r.city, '')
		FROM events e
		JOIN reviews r ON r.event_id = e.id
		LEFT JOIN venues v ON v.id = r.venue_id
		ORDER BY e.name, r.seen_at DESC`)
	if err != nil {
		log.Fatal(err)
	}
	var nights []night
	for rows.Next() {
		var n night
		if err := rows.Scan(&n.eventID, &n.eventName, &n.date, &n.city); err != nil {
			log.Fatal(err)
		}
		nights = append(nights, n)
	}
	if err := rows.Err(); err != nil {
		log.Fatal(err)
	}

	ra := domain.NewRAClient()
	found := map[string]string{}
	var statements []string
	for _, n := range nights {
		if _, ok := found[n.eventID]; ok {
			continue
		}
		img, why := flyerFor(ctx, ra, n)
		if img == "" {
			fmt.Fprintf(os.Stderr, "-- %s (%s, %s): %s\n", n.eventName, n.date, n.city, why)
			continue
		}
		found[n.eventID] = img
		fmt.Fprintf(os.Stderr, "-- %s (%s, %s): found %s\n", n.eventName, n.date, n.city, img)
		statements = append(statements, fmt.Sprintf(
			"UPDATE events SET image_url = %s WHERE id = %s AND image_url IS NULL;",
			quote(img), quote(n.eventID)))
		// Go easy on RA's endpoint.
		time.Sleep(500 * time.Millisecond)
	}
	fmt.Fprintf(os.Stderr, "-- %d of %d events with nights found a flyer\n", len(found), countEvents(nights))
	for _, s := range statements {
		fmt.Println(s)
	}
}

// flyerFor looks one night up on RA, or says why it couldn't.
func flyerFor(ctx context.Context, ra *domain.RAClient, n night) (string, string) {
	if n.city == "" {
		return "", "no city to search RA in"
	}
	// "Ridgewood, NY" searches as Ridgewood (RA's areas are bare names).
	city, _, _ := strings.Cut(n.city, ",")
	areas, err := ra.SearchAreas(ctx, domain.RAAreaQuery(city))
	if err != nil {
		return "", "RA area search failed: " + err.Error()
	}
	if len(areas) == 0 {
		return "", "no RA area for the city"
	}
	events, err := ra.EventListings(ctx, areas[0].ID, n.date, n.date)
	if err != nil {
		return "", "RA listings failed: " + err.Error()
	}
	for _, e := range events {
		if img := domain.RAEventImage(e, n.eventName); img != "" {
			return img, ""
		}
	}
	return "", fmt.Sprintf("no matching night among %d in %s", len(events), areas[0].Name)
}

func countEvents(nights []night) int {
	seen := map[string]bool{}
	for _, n := range nights {
		seen[n.eventID] = true
	}
	return len(seen)
}

func quote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }
