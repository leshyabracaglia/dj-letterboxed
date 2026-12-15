import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pressable } from "react-native";

import { usePromptSignIn } from "./SignInPromptModal";
import { CLEAR_CONTROL, Icon, Text } from "./ui";
import { tap } from "@/lib/haptics";
import { track } from "@/lib/analytics";
import { useCurrentUser } from "@/lib/auth";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { UserProfile } from "@/lib/api/types";

type FollowingSnapshot = { following: boolean } | undefined;

/** `username` is optional so this still works anywhere we only have a userId;
 * pass it when available so the profile's follower count updates in step. */
export function FollowButton({ userId, username }: { userId: string; username?: string }) {
  const { isSignedIn, me } = useCurrentUser();
  const promptSignIn = usePromptSignIn();
  const api = useApi();
  const queryClient = useQueryClient();
  const followingKey = queryKeys.follows.isFollowing(userId);
  const profileKey = username ? queryKeys.users.byUsername(username) : undefined;

  const { data } = useQuery({
    queryKey: followingKey,
    queryFn: () => unwrap(api.GET("/api/follows/is-following/{userId}", { params: { path: { userId } } })),
    enabled: isSignedIn,
  });

  const applyOptimistic = async (following: boolean) => {
    await queryClient.cancelQueries({ queryKey: followingKey });
    const previousFollowing = queryClient.getQueryData<FollowingSnapshot>(followingKey);
    queryClient.setQueryData<{ following: boolean }>(followingKey, { following });

    let previousProfile: UserProfile | undefined;
    if (profileKey) {
      await queryClient.cancelQueries({ queryKey: profileKey });
      previousProfile = queryClient.getQueryData<UserProfile>(profileKey);
      if (previousProfile) {
        queryClient.setQueryData<UserProfile>(profileKey, {
          ...previousProfile,
          followerCount: previousProfile.followerCount + (following ? 1 : -1),
        });
      }
    }
    return { previousFollowing, previousProfile };
  };

  const rollback = (ctx?: { previousFollowing: FollowingSnapshot; previousProfile?: UserProfile }) => {
    if (!ctx) return;
    queryClient.setQueryData(followingKey, ctx.previousFollowing);
    if (profileKey && ctx.previousProfile) {
      queryClient.setQueryData(profileKey, ctx.previousProfile);
    }
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: followingKey });
    if (profileKey) queryClient.invalidateQueries({ queryKey: profileKey });
    // Your own following count and list.
    if (me) {
      queryClient.invalidateQueries({ queryKey: queryKeys.users.byUsername(me.username), exact: true });
      queryClient.invalidateQueries({ queryKey: queryKeys.users.following(me.id) });
    }
    // Who you follow decides what's on (and whether there is) a Following feed.
    queryClient.invalidateQueries({ queryKey: queryKeys.feed.activity(), exact: true });
  };

  const follow = useMutation({
    mutationFn: () => unwrap(api.POST("/api/follows/{userId}", { params: { path: { userId } } })),
    onMutate: () => applyOptimistic(true),
    onSuccess: () => track("user_followed"),
    onError: (_err, _vars, ctx) => rollback(ctx),
    onSettled: invalidate,
  });
  const unfollow = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/follows/{userId}", { params: { path: { userId } } })),
    onMutate: () => applyOptimistic(false),
    onSuccess: () => track("user_unfollowed"),
    onError: (_err, _vars, ctx) => rollback(ctx),
    onSettled: invalidate,
  });

  const isFollowing = data?.following ?? false;
  const pending = follow.isPending || unfollow.isPending;

  return (
    <Pressable
      disabled={pending}
      onPress={() => {
        if (!isSignedIn) return promptSignIn({ trigger: "follow" });
        tap();
        if (isFollowing) unfollow.mutate();
        else follow.mutate();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: isFollowing }}
      // Following is a main action, so violet like Button; once you follow,
      // see-through like the text inputs (CLEAR_CONTROL).
      className={`h-9 flex-row items-center gap-1.5 border-2 px-3.5 active:opacity-80 ${
        isFollowing ? CLEAR_CONTROL : "border-primary bg-primary"
      }`}
    >
      <Icon name={isFollowing ? "checkmark" : "add"} size={14} className="text-paper" />
      <Text variant="label" size="md" className="font-bold text-paper">
        {isFollowing ? "Following" : "Follow"}
      </Text>
    </Pressable>
  );
}
