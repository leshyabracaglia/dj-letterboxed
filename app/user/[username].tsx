import { useLocalSearchParams } from "expo-router";
import { FlatList, View } from "react-native";
import { Button, EmptyState, Text, PaperCardSeparator, usePageContentStyle } from "@/components/ui";

import { DetailPage } from "@/components/DetailPage";
import { FollowButton } from "@/components/FollowButton";
import { ModerationButton } from "@/components/ModerationSheet";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ReviewCard, ReviewCardSkeleton } from "@/components/ReviewCard";
import { useCurrentUser } from "@/lib/auth";
import { CheckInCard } from "@/components/CheckInCard";
import { SoundCard } from "@/components/SoundCard";
import { TrackPostCard } from "@/components/TrackPostCard";
import { checkInsSince, nightListKey, withCheckIns } from "@/lib/checkIns";
import {
  useBlockedUsers,
  useSetBlocked,
  useUserCheckIns,
  useUserProfile,
  useUserReviews,
  useUserTrackPosts,
} from "@/lib/api/hooks";
import type { UserProfile } from "@/lib/api/types";

function UserProfileSkeleton() {
  const contentStyle = usePageContentStyle("roomy");
  return (
    <View style={contentStyle} className="gap-4">
      <ProfileHeader user={undefined} profile={undefined} />
      <ReviewCardSkeleton count={3} />
    </View>
  );
}

export default function UserProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const query = useUserProfile(username);

  return (
    <DetailPage
      underHeader
      query={query}
      title={(profile) => `@${profile.user.username}`}
      skeleton={<UserProfileSkeleton />}
      missing="There's no one here by that name."
    >
      {(profile) => <UserProfileList profile={profile} />}
    </DetailPage>
  );
}

function UserProfileList({ profile }: { profile: UserProfile }) {
  const contentStyle = usePageContentStyle("roomy");
  const { me } = useCurrentUser();
  const { data: reviews } = useUserReviews(profile.user.username);
  // Their check-ins they haven't logged: only there if you're friends.
  const { data: checkIns } = useUserCheckIns(profile.user.username, checkInsSince(reviews));
  // And the tracks they've posted on their own.
  const { data: trackPosts } = useUserTrackPosts(profile.user.username, checkInsSince(reviews));
  const { data: blocked } = useBlockedUsers();
  const setBlocked = useSetBlocked(profile.user.id);

  const isSelf = me?.id === profile.user.id;
  const isBlocked = !!blocked?.some((u) => u.id === profile.user.id);

  return (
    <FlatList
      contentContainerStyle={contentStyle}
      // Nothing to pull for above a profile: no stretching past the top.
      bounces={false}
      overScrollMode="never"
      ListHeaderComponent={
        <>
          <ProfileHeader
            user={profile.user}
            profile={profile}
            actions={
              !isSelf && (
                <View className="flex-row items-center gap-2">
                  {!isBlocked && <FollowButton userId={profile.user.id} username={profile.user.username} />}
                  <ModerationButton user={profile.user} target={{ userId: profile.user.id }} boxed />
                </View>
              )
            }
          />
          <View className="h-4" />
          {!isBlocked && (
            <>
              <SoundCard username={profile.user.username} mine={isSelf} />
              <View className="h-4" />
            </>
          )}
        </>
      }
      data={
        isBlocked ? [] : withCheckIns(reviews?.items ?? [], checkIns ?? [], (review) => review.seenAt, trackPosts ?? [])
      }
      keyExtractor={nightListKey}
      renderItem={({ item }) =>
        item.kind === "review" ? (
          <ReviewCard review={{ ...item.review, user: profile.user }} index={item.index} />
        ) : item.kind === "checkIn" ? (
          <CheckInCard checkIn={item.checkIn} />
        ) : (
          <TrackPostCard trackPost={item.trackPost} />
        )
      }
      ItemSeparatorComponent={PaperCardSeparator}
      ListEmptyComponent={
        isBlocked ? (
          <View className="items-center gap-3 py-8">
            <Text className="text-paper/70">You&apos;ve blocked @{profile.user.username}.</Text>
            <Button onPress={() => setBlocked.mutate(false)} disabled={setBlocked.isPending} className="px-4 py-2">
              <Text className="text-paper">Unblock</Text>
            </Button>
          </View>
        ) : reviews ? (
          <View className="mt-10">
            <EmptyState message="No reviews yet." />
          </View>
        ) : (
          <ReviewCardSkeleton count={3} />
        )
      }
    />
  );
}
