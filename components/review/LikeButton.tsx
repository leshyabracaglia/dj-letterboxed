import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pressable } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
} from "react-native-reanimated";

import { usePromptSignIn } from "@/components/SignInPromptModal";
import { CLEAR_CONTROL, Icon, Text } from "@/components/ui";
import { track } from "@/lib/analytics";
import { patchCachedReview } from "@/lib/api/cache";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import { useCurrentUser } from "@/lib/auth";
import { tap } from "@/lib/haptics";
import { ACTION_BOX_SHAPE } from "./actionBox";

export function LikeButton({
  reviewId,
  likeCount,
  isLiked,
  disabled = false,
}: {
  reviewId: string;
  likeCount: number;
  isLiked: boolean;
  disabled?: boolean;
}) {
  const { isSignedIn } = useCurrentUser();
  const promptSignIn = usePromptSignIn();
  const api = useApi();
  const queryClient = useQueryClient();
  const reviewKey = queryKeys.reviews.byId(reviewId);

  // Written to the detail query and every list card's copy, so the counts
  // match on the way back.
  const setLiked = (liked: boolean) =>
    patchCachedReview(queryClient, reviewId, (review) =>
      !!review.isLikedByMe === liked
        ? review
        : { ...review, isLikedByMe: liked, likeCount: Math.max(0, (review.likeCount ?? 0) + (liked ? 1 : -1)) },
    );

  const applyOptimistic = async (liked: boolean) => {
    await queryClient.cancelQueries({ queryKey: reviewKey });
    setLiked(liked);
    return { liked };
  };

  const rollback = (ctx?: { liked: boolean }) => {
    if (ctx) setLiked(!ctx.liked);
  };

  const invalidate = () => queryClient.invalidateQueries({ queryKey: reviewKey });

  const like = useMutation({
    mutationFn: () => unwrap(api.POST("/api/reviews/{id}/like", { params: { path: { id: reviewId } } })),
    onMutate: () => applyOptimistic(true),
    onSuccess: () => track("review_liked"),
    onError: (_err, _vars, ctx) => rollback(ctx),
    onSettled: invalidate,
  });
  const unlike = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/reviews/{id}/like", { params: { path: { id: reviewId } } })),
    onMutate: () => applyOptimistic(false),
    onSuccess: () => track("review_unliked"),
    onError: (_err, _vars, ctx) => rollback(ctx),
    onSettled: invalidate,
  });
  const pending = like.isPending || unlike.isPending;

  // Liking pops the heart: up past its size and back, with a light tap.
  const reduceMotion = useReducedMotion();
  const heartScale = useSharedValue(1);
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: heartScale.get() }] }));
  const onPress = () => {
    if (!isSignedIn) return promptSignIn({ trigger: "like" });
    tap();
    if (isLiked) return unlike.mutate();
    if (!reduceMotion) {
      heartScale.set(
        withSequence(withSpring(1.35, { damping: 10, stiffness: 600 }), withSpring(1, { damping: 12, stiffness: 300 })),
      );
    }
    like.mutate();
  };

  return (
    <Pressable
      disabled={pending || disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={isLiked ? "Unlike" : "Like"}
      accessibilityState={{ selected: isLiked }}
      // Liked, the border and the heart go violet.
      className={`flex-1 ${ACTION_BOX_SHAPE} ${isLiked ? "border-primary bg-primary/15" : CLEAR_CONTROL}`}
    >
      <Animated.View style={heartStyle}>
        <Icon
          name={isLiked ? "heart" : "heart-outline"}
          size={16}
          className={isLiked ? "text-primary" : "text-paper"}
        />
      </Animated.View>
      <Text className="font-numeric text-lg leading-5 text-paper">{likeCount}</Text>
    </Pressable>
  );
}
