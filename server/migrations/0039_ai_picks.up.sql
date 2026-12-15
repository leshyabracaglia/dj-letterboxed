-- Discover's weekend picks: up to three of a weekend's RA nights that Claude
-- picked for someone from what they've logged, with why. Made at most once
-- per person, weekend (its Friday) and area, the first time they open
-- Discover then, and kept so opening it again costs nothing. Holds only the
-- nights and the reasons, not what was sent to make them.
CREATE TABLE ai_picks (
	user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	weekend date NOT NULL,
	area_id text NOT NULL,
	picks jsonb NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (user_id, weekend, area_id)
);
