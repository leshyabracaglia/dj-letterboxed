import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { type RefObject, useState } from "react";
import { Pressable, TextInput, type TextInputInstance, View } from "react-native";

import { Avatar, Icon, SectionTitle, Skeleton, Text } from "@/components/ui";
import { ModerationButton } from "@/components/ModerationSheet";
import { usePromptSignIn } from "@/components/SignInPromptModal";
import { track } from "@/lib/analytics";
import { tap } from "@/lib/haptics";
import { patchCachedReview } from "@/lib/api/cache";
import { useApi, unwrap } from "@/lib/api/client";
import { useReviewComments } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { ReviewComment } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { colors } from "@/lib/colors";
import { confirmDestructive } from "@/lib/dialog";
import { formatTimeAgo } from "@/lib/format";
import { isWeb } from "@/lib/platform";
import { ROUTES } from "@/lib/routes";
import { ACTION_BOX } from "./actionBox";

// Comments go up before the server confirms them, under a temporary id.
const TEMP_ID_PREFIX = "temp-";

export function CommentSection({
  reviewId,
  inputRef,
}: {
  reviewId: string;
  // The box you write in, for CommentButton to open.
  inputRef: RefObject<TextInputInstance | null>;
}) {
  const { isSignedIn, me } = useCurrentUser();
  const promptSignIn = usePromptSignIn();
  const api = useApi();
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [focused, setFocused] = useState(false);
  const { data: comments } = useReviewComments(reviewId);

  const commentsKey = queryKeys.reviews.comments(reviewId);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: commentsKey });
  // The detail query and every list card both carry the count.
  const bumpCommentCount = (by: number) =>
    patchCachedReview(queryClient, reviewId, (review) => ({
      ...review,
      commentCount: Math.max(0, (review.commentCount ?? 0) + by),
    }));

  const addComment = useMutation({
    mutationFn: (input: { body: string }) =>
      unwrap(api.POST("/api/reviews/{id}/comments", { params: { path: { id: reviewId } }, body: input })),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: commentsKey });
      const previous = queryClient.getQueryData<ReviewComment[]>(commentsKey);
      const optimisticComment: ReviewComment = {
        id: `${TEMP_ID_PREFIX}${Date.now()}`,
        reviewId,
        userId: me?.id ?? "",
        user: me,
        body: input.body,
        createdAt: new Date().toISOString(),
        likeCount: 0,
        isLikedByMe: false,
      };
      queryClient.setQueryData<ReviewComment[]>(commentsKey, (old) => [...(old ?? []), optimisticComment]);
      setBody("");
      bumpCommentCount(1);
      return { previous, submittedBody: input.body };
    },
    onSuccess: () => {
      tap();
      track("comment_posted");
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(commentsKey, ctx.previous);
      if (ctx?.submittedBody) setBody(ctx.submittedBody);
      bumpCommentCount(-1);
    },
    onSettled: invalidate,
  });
  const deleteComment = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/api/comments/{id}", { params: { path: { id } } })),
    onSuccess: () => track("comment_deleted"),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: commentsKey });
      const previous = queryClient.getQueryData<ReviewComment[]>(commentsKey);
      queryClient.setQueryData<ReviewComment[]>(commentsKey, (old) => (old ?? []).filter((c) => c.id !== id));
      bumpCommentCount(-1);
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(commentsKey, ctx.previous);
      bumpCommentCount(1);
    },
    onSettled: invalidate,
  });

  // Liking a comment flips its heart and count straight away, and puts them
  // back if the server says no.
  const likeComment = useMutation({
    mutationFn: ({ id, like }: { id: string; like: boolean }) => {
      const params = { params: { path: { id } } };
      return unwrap(like ? api.POST("/api/comments/{id}/like", params) : api.DELETE("/api/comments/{id}/like", params));
    },
    onMutate: async ({ id, like }) => {
      tap();
      await queryClient.cancelQueries({ queryKey: commentsKey });
      const previous = queryClient.getQueryData<ReviewComment[]>(commentsKey);
      queryClient.setQueryData<ReviewComment[]>(commentsKey, (old) =>
        (old ?? []).map((c) =>
          c.id === id ? { ...c, isLikedByMe: like, likeCount: Math.max(0, c.likeCount + (like ? 1 : -1)) } : c,
        ),
      );
      return { previous };
    },
    onSuccess: (_data, { like }) => track(like ? "comment_liked" : "comment_unliked"),
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(commentsKey, ctx.previous);
    },
    onSettled: invalidate,
  });
  const toggleLike = (comment: ReviewComment) => {
    if (!isSignedIn) return promptSignIn({ trigger: "like" });
    likeComment.mutate({ id: comment.id, like: !comment.isLikedByMe });
  };

  const remove = async (id: string) => {
    const confirmed = await confirmDestructive({
      title: "Delete comment",
      message: "This removes your comment for everyone.",
    });
    if (confirmed) deleteComment.mutate(id);
  };
  const post = () => {
    const text = body.trim();
    if (text && !addComment.isPending) addComment.mutate({ body: text });
  };

  return (
    <View className="gap-3">
      <SectionTitle>{comments?.length ? `Comments · ${comments.length}` : "Comments"}</SectionTitle>
      {/* Comments run straight on the wall, split by hairlines. */}
      <View>
        {comments?.map((comment) => (
          <CommentRow
            key={comment.id}
            comment={comment}
            isMine={me?.id === comment.userId}
            onDelete={() => void remove(comment.id)}
            onToggleLike={() => toggleLike(comment)}
          />
        ))}
        {!comments &&
          Array.from({ length: 2 }).map((_, i) => (
            <View key={i} className="flex-row items-start gap-3 border-b border-white/10 py-3">
              <Skeleton className="h-7 w-7 rounded-full" />
              <View className="flex-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="mt-2 h-3.5 w-3/4" />
              </View>
            </View>
          ))}
        {!!comments && !comments.length && (
          <Text className="py-1 text-sm text-paper/60">No comments yet. Were you there too?</Text>
        )}
      </View>

      {isSignedIn ? (
        // One bar: the text grows as you type, "Comment" sits at its bottom
        // right.
        <View
          className={`flex-row items-end gap-2 border bg-ink/60 py-1 pl-3 pr-1 ${focused ? "border-primary" : "border-white/15"}`}
        >
          <TextInput
            ref={inputRef}
            value={body}
            onChangeText={setBody}
            placeholder="Add a comment"
            placeholderTextColor={colors.muted}
            multiline
            maxLength={MAX_COMMENT}
            accessibilityLabel="Comment"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            className="max-h-32 flex-1 py-2 font-sans text-[15px] text-paper"
            // The bar around it shows focus.
            style={isWeb ? ({ outlineStyle: "none" } as object) : undefined}
          />
          <Pressable
            onPress={post}
            disabled={!body.trim() || addComment.isPending}
            accessibilityRole="button"
            accessibilityLabel="Post comment"
            hitSlop={6}
            className={`h-9 justify-center px-2 active:opacity-70 ${body.trim() ? "" : "opacity-30"}`}
          >
            <Text variant="label" className="text-xs font-bold text-paper">
              Comment
            </Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => promptSignIn({ trigger: "comment" })}
          className="items-center border border-white/15 py-3 active:opacity-80"
        >
          <Text variant="label" className="text-xs text-paper">
            Sign in to comment
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// The longest comment the API takes.
const MAX_COMMENT = 500;

// One comment, a row on the wall: who (linked to their profile) and how long ago,
// what they said, a heart with its likes, and a way to delete your own or
// report someone else's. A comment still on its way up is faded with
// "Posting…".
function CommentRow({
  comment,
  isMine,
  onDelete,
  onToggleLike,
}: {
  comment: ReviewComment;
  isMine: boolean;
  onDelete: () => void;
  onToggleLike: () => void;
}) {
  const pending = comment.id.startsWith(TEMP_ID_PREFIX);
  const user = comment.user;
  const openProfile = () => user && router.push(ROUTES.USER(user.username));
  return (
    <View className={`flex-row items-start gap-3 border-b border-white/10 py-3 ${pending ? "opacity-60" : ""}`}>
      <Pressable onPress={openProfile} disabled={!user} accessibilityRole="link" className="active:opacity-80">
        <View className="overflow-hidden rounded-full">
          <Avatar uri={user?.avatarUrl} name={user?.username ?? "?"} size={28} />
        </View>
      </Pressable>
      <View className="flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <Pressable onPress={openProfile} disabled={!user} className="shrink active:opacity-80">
            <Text variant="label" size="md" className="font-bold text-paper" numberOfLines={1}>
              @{user?.username ?? "someone"}
            </Text>
          </Pressable>
          <Text variant="label" size="sm" className="text-paper/45">
            {pending ? "Posting…" : formatTimeAgo(comment.createdAt)}
          </Text>
        </View>
        <Text className="text-[15px] leading-5 text-paper/90">{comment.body}</Text>
      </View>
      {/* The heart and the menu share one center line, level with the
          comment's middle. */}
      {!pending && (
        <View className="flex-row items-center gap-1 self-center">
          <Pressable
            onPress={onToggleLike}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityState={{ selected: comment.isLikedByMe }}
            accessibilityLabel={`${comment.isLikedByMe ? "Unlike" : "Like"} comment, ${comment.likeCount} likes`}
            className="flex-row items-center gap-1 p-1 active:opacity-70"
          >
            <Icon
              name={comment.isLikedByMe ? "heart" : "heart-outline"}
              size={15}
              className={comment.isLikedByMe ? "text-primary" : "text-paper/40"}
            />
            {!!comment.likeCount && (
              <Text variant="label" size="sm" className={comment.isLikedByMe ? "text-primary" : "text-paper/45"}>
                {comment.likeCount}
              </Text>
            )}
          </Pressable>
          {isMine ? (
            <Pressable
              onPress={onDelete}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Delete comment"
              className="p-1 active:opacity-70"
            >
              <Icon name="trash-outline" size={15} className="text-paper/40" />
            </Pressable>
          ) : (
            !!user && <ModerationButton user={user} target={{ commentId: comment.id }} />
          )}
        </View>
      )}
    </View>
  );
}

// The comment button beside the like button: how many there are (the loaded
// comments' once they're in, the review's own count until then), and a tap
// starts writing one. Focusing the box brings it into view: the page's
// KeyboardScrollView does on a phone, the browser on web.
export function CommentButton({
  reviewId,
  fallback,
  inputRef,
}: {
  reviewId: string;
  fallback: number;
  inputRef: RefObject<TextInputInstance | null>;
}) {
  const { isSignedIn } = useCurrentUser();
  const promptSignIn = usePromptSignIn();
  const { data: comments } = useReviewComments(reviewId);
  const count = comments?.length ?? fallback;
  return (
    <Pressable
      onPress={() => (isSignedIn ? inputRef.current?.focus() : promptSignIn({ trigger: "comment" }))}
      accessibilityRole="button"
      accessibilityLabel={`Write a comment, ${count} so far`}
      className={`flex-1 ${ACTION_BOX}`}
    >
      <Icon name="chatbubble-outline" size={15} className="text-paper" />
      <Text className="font-numeric text-lg leading-5 text-paper">{count}</Text>
    </Pressable>
  );
}
