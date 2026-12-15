import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { ModerationButton } from "./ModerationSheet";
import { TrackRow } from "./TrackRow";
import { Avatar, Card, Icon, Stamp, Text } from "./ui";

import { track } from "@/lib/analytics";
import { invalidateTrackPosts } from "@/lib/api/cache";
import { unwrap, useApi } from "@/lib/api/client";
import type { TrackPost } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { confirmDestructive, showAlert } from "@/lib/dialog";
import { formatCardDate } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

/** A track someone loves or has on repeat, posted on its own: who, when,
 * the track (opening its link) and what they said about it. Your own can be
 * deleted; anyone else's reported. */
export function TrackPostCard({ trackPost }: { trackPost: TrackPost }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { me } = useCurrentUser();
  const { user } = trackPost;
  const mine = me?.id === user.id;

  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/track-posts/{id}", { params: { path: { id: trackPost.id } } })),
    onSuccess: () => {
      track("track_post_deleted");
      invalidateTrackPosts(queryClient);
    },
    onError: () => showAlert("Couldn't delete it", "Try again in a moment."),
  });
  const confirmRemove = async () => {
    const confirmed = await confirmDestructive({
      title: "Delete this track",
      message: "It comes off your profile and your followers' feeds.",
    });
    if (confirmed) remove.mutate();
  };

  return (
    <Card tint="neutral" className={remove.isPending ? "opacity-50" : undefined}>
      <View className="flex-row gap-3 pr-16">
        <Pressable
          hitSlop={4}
          onPress={() => router.push(ROUTES.USER(user.username))}
          accessibilityRole="link"
          accessibilityLabel={`@${user.username}`}
          className="active:opacity-80"
        >
          <Avatar uri={user.avatarUrl} name={user.username} size={36} />
        </Pressable>
        <View className="flex-1">
          <Text variant="display" className="text-base uppercase text-zine-red-ink">
            {formatCardDate(trackPost.createdAt)} · Track
          </Text>
          <Text variant="display" className="text-lg leading-5 text-paper/80">
            {mine ? "You've had this on repeat" : `@${user.username} has had this on repeat`}
          </Text>
        </View>
      </View>
      <View className="mt-3">
        <TrackRow track={trackPost} />
      </View>
      <View className="mt-2 flex-row justify-end">
        {mine ? (
          <Pressable
            onPress={() => void confirmRemove()}
            disabled={remove.isPending}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Delete this track"
            className="p-1 active:opacity-70"
          >
            <Icon name="trash-outline" size={18} className="text-paper/60" />
          </Pressable>
        ) : (
          <ModerationButton user={user} target={{ trackPostId: trackPost.id }} />
        )}
      </View>
      <View className="absolute right-3 top-3">
        <Stamp
          label={["ON", "REPEAT"]}
          rim="NOW PLAYING · "
          size={56}
          rotate={-8}
          color="purple"
          accessibilityLabel="On repeat"
        />
      </View>
    </Card>
  );
}
