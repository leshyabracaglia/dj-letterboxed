-- Likes on comments: one per person per comment, gone with the comment or
-- the person.
CREATE TABLE "comment_likes" (
	"comment_id" uuid NOT NULL REFERENCES "review_comments" ("id") ON DELETE CASCADE,
	"user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
	"created_at" timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY ("comment_id", "user_id")
);

-- A comment_like notification is about a comment (comment_id) on a night
-- (review_id), so the 0018 check that only comments carry a comment_id
-- widens to take it.
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check"
	CHECK ("type" IN ('follow', 'like', 'comment', 'tag', 'id_suggested', 'id_accepted', 'here_too', 'comment_like'));

-- The unnamed CHECK ((type = 'comment') = (comment_id IS NOT NULL)) from
-- 0018, found by what it says rather than the name Postgres gave it.
DO $$
DECLARE c text;
BEGIN
	SELECT conname INTO c FROM pg_constraint
	WHERE conrelid = 'notifications'::regclass AND contype = 'c'
		AND pg_get_constraintdef(oid) LIKE '%''comment''%comment_id IS NOT NULL%';
	EXECUTE format('ALTER TABLE notifications DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_comment_check"
	CHECK (("type" IN ('comment', 'comment_like')) = ("comment_id" IS NOT NULL));

-- One per liker per comment, so unliking and reliking doesn't notify twice.
CREATE UNIQUE INDEX "notifications_comment_like_uniq" ON "notifications" ("user_id", "actor_id", "comment_id") WHERE "type" = 'comment_like';
