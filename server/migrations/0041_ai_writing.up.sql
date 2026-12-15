-- Short pieces Claude writes from what people logged (domain/ai_writing.go),
-- kept so showing them again costs nothing. Neither holds what was sent to
-- make it.

-- How people describe a DJ's sets, on the DJ's page: one for everyone, made
-- from everyone's set write-ups once at least two people have written about
-- them, and remade once enough new writing has come in. sets_read is how
-- many write-ups it read, to tell when that is.
CREATE TABLE ai_dj_summaries (
	dj_id uuid PRIMARY KEY REFERENCES djs (id) ON DELETE CASCADE,
	summary text NOT NULL,
	sets_read integer NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

-- Someone's sound, on their profile: made only when they ask for it, from
-- their nights and track posts; they can remake it once a day or remove it.
CREATE TABLE ai_sounds (
	user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	headline text NOT NULL,
	body text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);
