import { router } from "expo-router";
import { FlatList, Pressable, View } from "react-native";

import { EmptyState, Icon, Page, PaperCardSeparator, usePageContentStyle, usePullToRefresh } from "@/components/ui";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ReviewCard, ReviewCardSkeleton } from "@/components/ReviewCard";
import { CheckInCard } from "@/components/CheckInCard";
import { checkInsSince, nightListKey, withCheckIns } from "@/lib/checkIns";
import { useRefreshProfile, useUserCheckIns, useUserProfile, useUserReviews } from "@/lib/api/hooks";
import { useCurrentUser } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

export default function ProfileScreen() {
  const contentStyle = usePageContentStyle("flush");

  const { me } = useCurrentUser();
  const { data } = useUserReviews(me?.username);
  // Your check-ins you haven't logged, slotted in among your nights.
  const reviews = data?.items ?? [];
  const { data: checkIns } = useUserCheckIns(me?.username, checkInsSince(data));
  const items = withCheckIns(reviews, checkIns ?? [], (review) => review.seenAt);
  const { data: profile } = useUserProfile(me?.username);
  const pullToRefresh = usePullToRefresh(useRefreshProfile(me?.username));

  return (
    <Page>
      <FlatList
        contentContainerStyle={contentStyle}
        refreshControl={pullToRefresh.control}
        ListHeaderComponent={
          <>
            <ProfileHeader
              user={me}
              profile={profile}
              channel="CH 05 · Profile"
              action={
                // Dropped a little off the top of the screen.
                <View>
                  <View className="h-3" />
                  <Pressable
                    onPress={() => router.push(ROUTES.SETTINGS)}
                    accessibilityLabel="Settings"
                    hitSlop={8}
                    // A stamp seal, like the feed's notifications bell.
                    className="h-11 w-11 items-center justify-center rounded-full border-2 border-paper bg-ink active:opacity-80"
                  >
                    <Icon name="settings-outline" size={20} className="text-paper" />
                  </Pressable>
                </View>
              }
            />
            <View className="h-4" />
          </>
        }
        data={items}
        keyExtractor={nightListKey}
        renderItem={({ item }) =>
          item.kind === "review" ? (
            <ReviewCard review={{ ...item.review, user: me }} index={item.index} />
          ) : (
            <CheckInCard checkIn={item.checkIn} />
          )
        }
        ItemSeparatorComponent={PaperCardSeparator}
        ListEmptyComponent={
          data ? (
            <View className="mt-10">
              <EmptyState message="You haven't reviewed any sets yet." />
            </View>
          ) : (
            <ReviewCardSkeleton count={3} />
          )
        }
      />
    </Page>
  );
}
