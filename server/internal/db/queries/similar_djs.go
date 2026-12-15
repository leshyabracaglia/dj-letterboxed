package queries

import (
	"context"

	"github.com/jackc/pgx/v5"

	"beatboxd/server/internal/domain"
)

// Lineups longer than this are festival bills: everyone on them would count
// as playing with everyone else, which says little about who sounds alike.
const raLineupMaxArtists = 12

// RecordRALineups keeps who played together on these RA nights, for
// SimilarDjs. Nights already kept are left as they are.
func RecordRALineups(ctx context.Context, q DBTX, events []domain.RAEvent) error {
	var ids, keys, names, dates []string
	for _, e := range events {
		artists := map[string]string{}
		for _, a := range e.Artists {
			name := domain.RAArtistName(a.Name)
			if k := domain.LooseKey(name); k != "" {
				artists[k] = name
			}
		}
		if len(artists) < 2 || len(artists) > raLineupMaxArtists || len(e.Date) != 10 {
			continue
		}
		for k, name := range artists {
			ids = append(ids, e.ID)
			keys = append(keys, k)
			names = append(names, name)
			dates = append(dates, e.Date)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	_, err := q.Exec(ctx, `
		INSERT INTO ra_lineup_artists (ra_event_id, artist_key, artist_name, event_date)
		SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[])
		ON CONFLICT DO NOTHING`, ids, keys, names, dates)
	return err
}

// RAAreaBackfilled says whether an area's past listings have been looked
// back over already.
func RAAreaBackfilled(ctx context.Context, q DBTX, areaID string) (bool, error) {
	var done bool
	err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM ra_area_backfills WHERE area_id = $1)`, areaID).Scan(&done)
	return done, err
}

func MarkRAAreaBackfilled(ctx context.Context, q DBTX, areaID string) error {
	_, err := q.Exec(ctx, `INSERT INTO ra_area_backfills (area_id) VALUES ($1) ON CONFLICT DO NOTHING`, areaID)
	return err
}

// SimilarDjs finds, among the artists on some upcoming nights (by
// domain.LooseKey), the ones connected to DJs the user has logged:
// - Lineups: nights they played together, on RA lineups the app has seen
// (the last two years) or on nights people logged here;
// - Crowd: how many other people logged both.
// Pairs where the candidate is one of the user's own DJs are left out.
func SimilarDjs(ctx context.Context, q DBTX, userID string, candidateKeys []string) ([]domain.SimilarDj, error) {
	candidates := map[string]bool{}
	for _, k := range candidateKeys {
		candidates[k] = true
	}

	type pair struct{ via, key string }
	found := map[pair]*domain.SimilarDj{}
	add := func(viaName, otherName string, lineups, crowd int) {
		via, key := domain.LooseKey(viaName), domain.LooseKey(otherName)
		if via == "" || key == "" || via == key || !candidates[key] {
			return
		}
		p := pair{via, key}
		if found[p] == nil {
			found[p] = &domain.SimilarDj{ViaKey: via, Key: key}
		}
		found[p].Lineups += lineups
		found[p].Crowd += crowd
	}

	var mine []string
	rows, err := q.Query(ctx, `
		SELECT DISTINCT d.name
		FROM reviews r
		JOIN review_lineup rl ON rl.review_id = r.id
		JOIN djs d ON d.id = rl.dj_id
		WHERE r.user_id = $1`, userID)
	mine, err = collect(rows, err, pgx.RowTo[string])
	if err != nil || len(mine) == 0 {
		return nil, err
	}
	mineKeys := make([]string, 0, len(mine))
	own := map[string]bool{}
	for _, name := range mine {
		k := domain.LooseKey(name)
		mineKeys = append(mineKeys, k)
		own[k] = true
	}

	type named struct {
		via, other string
		n          int
	}
	scan := func(row pgx.CollectableRow) (named, error) {
		var p named
		err := row.Scan(&p.via, &p.other, &p.n)
		return p, err
	}

	// Played together on RA lineups. Keys on both sides, so the names
	// passed to add are already keys (LooseKey of a key is itself).
	rows, err = q.Query(ctx, `
		SELECT mine.artist_key, other.artist_key, COUNT(*)::int
		FROM ra_lineup_artists mine
		JOIN ra_lineup_artists other
			ON other.ra_event_id = mine.ra_event_id AND other.artist_key <> mine.artist_key
		WHERE mine.artist_key = ANY($1) AND other.artist_key = ANY($2)
			AND mine.event_date >= current_date - interval '2 years'
		GROUP BY 1, 2`, mineKeys, candidateKeys)
	ra, err := collect(rows, err, scan)
	if err != nil {
		return nil, err
	}
	for _, p := range ra {
		add(p.via, p.other, p.n, 0)
	}

	// Played the same nights people logged here: a night is a venue and a
	// day, however many people logged it.
	rows, err = q.Query(ctx, `
		WITH mine AS (
			SELECT DISTINCT rl.dj_id FROM reviews r JOIN review_lineup rl ON rl.review_id = r.id WHERE r.user_id = $1
		)
		SELECT dm.name, dother.name, COUNT(DISTINCT (r.venue, r.seen_at::date))::int
		FROM review_lineup a
		JOIN mine ON mine.dj_id = a.dj_id
		JOIN review_lineup b ON b.review_id = a.review_id AND b.dj_id <> a.dj_id
		JOIN reviews r ON r.id = a.review_id
		JOIN djs dm ON dm.id = a.dj_id
		JOIN djs dother ON dother.id = b.dj_id
		GROUP BY dm.id, dother.id`, userID)
	logged, err := collect(rows, err, scan)
	if err != nil {
		return nil, err
	}
	for _, p := range logged {
		add(p.via, p.other, p.n, 0)
	}

	// Other people who logged both.
	rows, err = q.Query(ctx, `
		WITH mine AS (
			SELECT DISTINCT rl.dj_id FROM reviews r JOIN review_lineup rl ON rl.review_id = r.id WHERE r.user_id = $1
		), fans AS (
			SELECT DISTINCT r.user_id, rl.dj_id
			FROM reviews r JOIN review_lineup rl ON rl.review_id = r.id
			WHERE r.user_id <> $1
		)
		SELECT dm.name, dother.name, COUNT(DISTINCT f1.user_id)::int
		FROM fans f1
		JOIN mine ON mine.dj_id = f1.dj_id
		JOIN fans f2 ON f2.user_id = f1.user_id AND f2.dj_id <> f1.dj_id
		JOIN djs dm ON dm.id = f1.dj_id
		JOIN djs dother ON dother.id = f2.dj_id
		GROUP BY dm.id, dother.id`, userID)
	crowd, err := collect(rows, err, scan)
	if err != nil {
		return nil, err
	}
	for _, p := range crowd {
		add(p.via, p.other, 0, p.n)
	}

	out := make([]domain.SimilarDj, 0, len(found))
	for _, s := range found {
		if !own[s.Key] {
			out = append(out, *s)
		}
	}
	return out, nil
}
