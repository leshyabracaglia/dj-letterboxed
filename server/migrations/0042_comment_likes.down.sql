DELETE FROM "notifications" WHERE "type" = 'comment_like';
DROP INDEX "notifications_comment_like_uniq";
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_comment_check";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_check2" CHECK (("type" = 'comment') = ("comment_id" IS NOT NULL));
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check"
	CHECK ("type" IN ('follow', 'like', 'comment', 'tag', 'id_suggested', 'id_accepted', 'here_too'));
DROP TABLE "comment_likes";
