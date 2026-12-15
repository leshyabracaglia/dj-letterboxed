-- Who played together on Resident Advisor nights, kept from the listings
-- the app fetches anyway (Discover, the log tab's search) plus a one-time
-- look back over each area's last few weeks. Discover uses it to find DJs
-- who play the same lineups as the ones someone has seen. Only lineups of
-- 2-12 artists: a festival bill says little about who sounds like whom.
CREATE TABLE ra_lineup_artists (
	ra_event_id text NOT NULL,
	-- domain.LooseKey of the artist's name: how Discover matches RA names
	-- to the DJs people log.
	artist_key text NOT NULL,
	artist_name text NOT NULL,
	event_date date NOT NULL,
	PRIMARY KEY (ra_event_id, artist_key)
);

CREATE INDEX ra_lineup_artists_artist_key_idx ON ra_lineup_artists (artist_key);

-- Areas whose past few weeks of listings have been looked back over, so
-- it's done once per area, not on every visit.
CREATE TABLE ra_area_backfills (
	area_id text PRIMARY KEY,
	done_at timestamptz NOT NULL DEFAULT now()
);
