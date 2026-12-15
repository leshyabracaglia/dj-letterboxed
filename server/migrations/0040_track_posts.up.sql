-- A track someone loves or keeps playing, posted on its own rather than on
-- a night: from a music service (source + external_id, its link and cover
-- art) or typed in ('manual'), with an optional note on why. Shown on their
-- profile and in their followers' feeds.
CREATE TABLE "track_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"source" text NOT NULL CHECK ("source" IN ('spotify', 'soundcloud', 'apple', 'shazam', 'manual')),
	"external_id" text,
	"url" text,
	"title" text NOT NULL,
	"artist" text,
	"artwork_url" text,
	"note" text,
	"created_at" timestamptz NOT NULL DEFAULT now(),
	CONSTRAINT "track_posts_external_needs_id" CHECK (("source" = 'manual') = ("external_id" IS NULL))
);

CREATE INDEX "track_posts_user_id_idx" ON "track_posts" ("user_id", "created_at" DESC);
