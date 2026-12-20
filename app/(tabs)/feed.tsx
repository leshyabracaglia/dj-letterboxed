import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { FlatList, View } from "react-native";

import {
  ChannelLabel,
  EmptyState,
  Page,
  PageHeader,
  SegmentedTabs,
  Text,
  PaperCardSeparator,
  useIsDesktopWeb,
  usePageContentStyle,
  usePullToRefresh,
} from "@/components/ui";
import { BrandWordmark } from "@/components/BrandWordmark";
import { NotificationsBell } from "@/components/NotificationsBell";
import { CheckInCard } from "@/components/CheckInCard";
import { TrackPostCard } from "@/components/TrackPostCard";
import { nightListKey, withCheckIns } from "@/lib/checkIns";
import { ReviewCard, ReviewCardSkeleton } from "@/components/ReviewCard";
import { unwrap, useApi } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import { useFeed, usePopularFeed } from "@/lib/api/hooks";
import { useCurrentUser } from "@/lib/auth";
import { useTabReselect } from "@/lib/tabReselect";
import { useTabViews } from "@/lib/analytics";

const FEED_TABS = {
  FOLLOWING: "following",
  POPULAR: "popular",
} as const;

type FeedTab = (typeof FEED_TABS)[keyof typeof FEED_TABS];

const FEED_TAB_OPTIONS: { value: FeedTab; label: string }[] = [
  { value: FEED_TABS.FOLLOWING, label: "Following" },
  { value: FEED_TABS.POPULAR, label: "Popular" },
];

export default function FeedScreen() {
  const { isSignedIn } = useCurrentUser();
  const [tab, setTab] = useState<FeedTab>(FEED_TABS.FOLLOWING);
  const contentStyle = usePageContentStyle();
  const isDesktopWeb = useIsDesktopWeb();

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } = useFeed(!!isSignedIn);

  const pages = data?.pages ?? [];
  const reviews = pages.flatMap((page) => page.items);
  // Check-ins you and your friends haven't logged, slotted in by date: those
  // since the oldest night loaded while more nights are to come, else all.
  const api = useApi();
  const checkInsSince = hasNextPage ? (reviews.at(-1)?.createdAt ?? null) : null;
  const { data: checkIns, refetch: refetchCheckIns } = useQuery({
    queryKey: queryKeys.feed.checkIns(checkInsSince),
    queryFn: () =>
      unwrap(api.GET("/api/feed/check-ins", { params: { query: checkInsSince ? { since: checkInsSince } : {} } })),
    enabled: !!isSignedIn && !!data,
    placeholderData: keepPreviousData,
  });
  // Tracks you and the people you follow posted on their own, the same way.
  const { data: trackPosts, refetch: refetchTrackPosts } = useQuery({
    queryKey: queryKeys.feed.trackPosts(checkInsSince),
    queryFn: () =>
      unwrap(api.GET("/api/feed/track-posts", { params: { query: checkInsSince ? { since: checkInsSince } : {} } })),
    enabled: !!isSignedIn && !!data,
    placeholderData: keepPreviousData,
  });
  const items = withCheckIns(reviews, checkIns ?? [], (review) => review.createdAt, trackPosts ?? []);
  const followingCount = pages[0]?.followingCount ?? 0;
  const noFollowing = !isSignedIn || (!isLoading && followingCount === 0);
  const effectiveTab: FeedTab = !isSignedIn
    ? FEED_TABS.POPULAR
    : tab === FEED_TABS.FOLLOWING && noFollowing
      ? FEED_TABS.POPULAR
      : tab;

  const {
    data: popularData,
    isLoading: isPopularLoading,
    refetch: refetchPopular,
  } = usePopularFeed(effectiveTab === FEED_TABS.POPULAR);

  const followingRefresh = usePullToRefresh(() => Promise.all([refetch(), refetchCheckIns(), refetchTrackPosts()]));
  // Popular is also what shows while you follow nobody, so a pull there
  // rechecks the Following feed too: once you've followed someone, it (and the
  // tab switcher) appears.
  const popularRefresh = usePullToRefresh(() => Promise.all([refetchPopular(), isSignedIn && refetch()]));

  // Tapping Feed while already on it jumps back to the top and reloads.
  const listRef = useRef<FlatList>(null);
  useTabReselect("feed", () => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    void (effectiveTab === FEED_TABS.POPULAR ? popularRefresh : followingRefresh).refresh();
  });

  // With nobody followed there's only Popular to show, so the switcher is
  // hidden entirely (also while loading, so it doesn't flash in and out).
  const showTabs = !!isSignedIn && !isLoading && !!followingCount;
  // Only once there's a choice: with nobody followed it's always Popular.
  useTabViews("feed", showTabs && effectiveTab);
  const tabs = showTabs && <SegmentedTabs tabs={FEED_TAB_OPTIONS} value={effectiveTab} onChange={setTab} />;

  return (
    // Desktop web already shows the Front Left wordmark in its top navbar;
    // phone widths have no navbar, so the wordmark heads the feed instead
    // (the bottom tab bar already says "Feed").
    <Page title={isDesktopWeb ? "Feed" : undefined} channel="CH 01 · Feed" header={tabs}>
      {!isDesktopWeb && (
        <PageHeader tight>
          <View className="flex-row items-center justify-between">
            <BrandWordmark />
            {isSignedIn ? <NotificationsBell /> : <ChannelLabel label="CH 01 · Feed" />}
          </View>
          {tabs}
        </PageHeader>
      )}
      {effectiveTab === FEED_TABS.POPULAR ? (
        <FlatList
          contentContainerStyle={contentStyle}
          data={popularData?.items ?? []}
          keyExtractor={(item) => item.id}
          ref={listRef}
          refreshControl={popularRefresh.control}
          renderItem={({ item, index }) => <ReviewCard review={item} index={index} />}
          ItemSeparatorComponent={PaperCardSeparator}
          ListHeaderComponent={
            noFollowing ? (
              <>
                {isSignedIn && (
                  <Text className="text-center text-paper/60">Follow some people to see their reviews here.</Text>
                )}
                <View className="h-4" />
              </>
            ) : undefined
          }
          ListEmptyComponent={
            isPopularLoading ? (
              <ReviewCardSkeleton count={4} />
            ) : (
              <View className="mt-4">
                <EmptyState message="No reviews yet — be the first to review a set." />
              </View>
            )
          }
        />
      ) : (
        <FlatList
          contentContainerStyle={contentStyle}
          data={items}
          keyExtractor={nightListKey}
          ref={listRef}
          refreshControl={followingRefresh.control}
          renderItem={({ item }) =>
            item.kind === "review" ? (
              <ReviewCard review={item.review} index={item.index} />
            ) : item.kind === "checkIn" ? (
              <CheckInCard checkIn={item.checkIn} />
            ) : (
              <TrackPostCard trackPost={item.trackPost} />
            )
          }
          ItemSeparatorComponent={PaperCardSeparator}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          ListFooterComponent={
            isFetchingNextPage ? (
              <>
                <PaperCardSeparator />
                <ReviewCardSkeleton count={2} />
              </>
            ) : undefined
          }
          ListEmptyComponent={
            isLoading ? (
              <ReviewCardSkeleton count={4} />
            ) : (
              <View className="mt-10">
                <EmptyState message="Follow some people to see their reviews here." />
              </View>
            )
          }
        />
      )}
    </Page>
  );
}
