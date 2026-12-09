-- Nights someone started logging and means to finish later: the log form
-- as they left it, private to them, so it can be picked up on any device.
-- The app owns its shape (the form's own state, versioned inside `data`),
-- so it's stored whole; the id is made by the app, so autosaves can upsert
-- without waiting on a create.
CREATE TABLE "review_drafts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "review_drafts_user_id_idx" ON "review_drafts" ("user_id", "updated_at" DESC);
