import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link, router, Stack } from "expo-router";
import { useEffect, useRef } from "react";
import { FlatList, Pressable, View } from "react-native";

import { Avatar, EmptyState, Icon, type IconName, Page, Skeleton, Text, usePageContentStyle } from "@/components/ui";
import { useApi, unwrap } from "@/lib/api/client";
import { NOTIFICATION_TYPES } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { Notification, UnreadNotificationsResponse } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { formatTimeAgo } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { track } from "@/lib/analytics";

export default function NotificationsScreen() {
  const api = useApi();
  const queryClient = useQueryClient();
  const contentStyle = usePageContentStyle();
  const { isSignedIn } = useCurrentUser();

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: queryKeys.notifications.list(),
    queryFn: ({ pageParam }: { pageParam?: string }) =>
      unwrap(
        api.GET("/api/notifications", {
          params: { query: { cursor: pageParam, limit: 30, types: NOTIFICATION_TYPES } },
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: !!isSignedIn,
  });
  const items = withSections(data?.pages.flatMap((page) => page.items) ?? []);

  // Opening the list reads everything in it. The rows fetched before this
  // keep their unread highlight until the list is next fetched.
  const markedSeen = useRef(false);
  useEffect(() => {
    if (!data || markedSeen.current) return;
    markedSeen.current = true;
    unwrap(api.POST("/api/notifications/seen"))
      .then(() =>
        queryClient.setQueryData<UnreadNotificationsResponse>(queryKeys.notifications.unreadCount(), { count: 0 }),
      )
      .catch(() => {});
  }, [data, api, queryClient]);

  return (
    <Page underHeader>
      <Stack.Screen options={{ title: "Notifications" }} />
      <FlatList
        contentContainerStyle={[contentStyle, { paddingTop: 12 }]}
        data={items}
        keyExtractor={(item) => (item.kind === "section" ? `section-${item.label}` : item.notification.id)}
        renderItem={({ item, index }) =>
          item.kind === "section" ? (
            <SectionLabel label={item.label} first={!index} />
          ) : (
            <NotificationRow notification={item.notification} />
          )
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) fetchNextPage();
        }}
        ListFooterComponent={
          isFetchingNextPage ? (
            <>
              <View className="mt-2" />
              <NotificationSkeleton count={2} />
            </>
          ) : undefined
        }
        ListEmptyComponent={
          isSignedIn && isLoading ? (
            <NotificationSkeleton count={6} />
          ) : (
            <EmptyState
              icon="notifications-outline"
              title="Nothing yet"
              message="Follows, likes, comments, tags and IDs people name will show up here."
              className="mt-10"
            />
          )
        }
      />
    </Page>
  );
}

type ListItem = { kind: "section"; label: string } | { kind: "notification"; notification: Notification };

// Unread notifications under "New", the rest under "Earlier" (no headings
// when they're all one or the other).
function withSections(notifications: Notification[]): ListItem[] {
  const unread = notifications.filter((n) => n.isUnread);
  const read = notifications.filter((n) => !n.isUnread);
  const rows = (list: Notification[]): ListItem[] =>
    list.map((notification) => ({ kind: "notification", notification }));
  if (!unread.length || !read.length) return rows(notifications);
  return [{ kind: "section", label: "New" }, ...rows(unread), { kind: "section", label: "Earlier" }, ...rows(read)];
}

// "New" in violet over a violet rule, "Earlier" in grey.
function SectionLabel({ label, first }: { label: string; first: boolean }) {
  const isNew = label === "New";
  return (
    <View className={`flex-row items-center gap-2.5 pb-2 ${first ? "" : "pt-6"}`}>
      <Text variant="display" className={`text-xl ${isNew ? "text-zine-red-ink" : "text-paper/55"}`}>
        {label}
      </Text>
      <View className={`h-px flex-1 ${isNew ? "bg-accent/50" : "bg-paper/10"}`} />
    </View>
  );
}

function describe(n: Notification): string {
  const of = n.subject ? ` of ${n.subject}` : "";
  switch (n.type) {
    case "follow":
      return "started following you";
    case "like":
      return `liked your review${of}`;
    case "comment":
      return `commented on your review${of}`;
    case "comment_like":
      return "liked your comment";
    case "tag":
      return n.subject ? `tagged you at ${n.subject}` : "tagged you in their night out";
    case "id_suggested":
      return `knows the ID on your night${of}`;
    case "id_accepted":
      return `says you got the ID${of} right`;
    case "here_too":
      return n.subject ? `is at ${n.subject} too` : "is here too";
  }
}

// The seal on the avatar: what happened, at a glance.
const TYPE_ICONS: Record<Notification["type"], IconName> = {
  follow: "person-add",
  like: "heart",
  comment: "chatbubble",
  comment_like: "heart",
  tag: "people",
  id_suggested: "musical-notes",
  id_accepted: "checkmark",
  here_too: "location",
};

const AVATAR = 44;

function NotificationRow({ notification: n }: { notification: Notification }) {
  const href = n.reviewId ? ROUTES.REVIEW_DETAIL(n.reviewId) : ROUTES.USER(n.actor.username);
  return (
    <Link href={href} asChild onPress={() => track("notification_opened", { type: n.type, via: "in_app" })}>
      {/* Open rows on the wall, a thin rule under each; unread ones washed violet. */}
      <Pressable
        className={`flex-row items-start gap-3 border-b border-paper/[0.08] px-3 py-3.5 active:opacity-80 ${
          n.isUnread ? "bg-primary/15" : ""
        }`}
      >
        <Pressable
          hitSlop={4}
          className="active:opacity-80"
          onPress={(e) => {
            e.stopPropagation();
            router.push(ROUTES.USER(n.actor.username));
          }}
        >
          <View className="overflow-hidden rounded-full" style={{ width: AVATAR, height: AVATAR }}>
            <Avatar uri={n.actor.avatarUrl} name={n.actor.username} size={AVATAR} />
          </View>
          <View className="absolute -bottom-1 -right-1.5 h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-paper bg-ink">
            <Icon name={TYPE_ICONS[n.type]} size={11} className="text-paper" />
          </View>
        </Pressable>
        <View className="flex-1 gap-1.5">
          <View className="flex-row items-start gap-2">
            <View className="flex-1">
              <Text variant="display" className="text-[21px] leading-5 text-paper">
                {n.actor.username}
              </Text>
              <Text className="text-[15px] leading-5 text-paper/80">{describe(n)}</Text>
            </View>
            <Text variant="display" className={`text-[17px] ${n.isUnread ? "text-primary-dark" : "text-paper/50"}`}>
              {formatTimeAgo(n.createdAt)}
            </Text>
          </View>
          {!!n.commentBody && (
            <Text
              className="border border-paper/10 bg-zine-panel px-2.5 py-2 text-sm leading-5 text-paper/75"
              numberOfLines={2}
            >
              {n.commentBody}
            </Text>
          )}
          {n.type === "tag" && !n.nightLogged && !!n.reviewId && (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                router.push(ROUTES.REVIEW_FROM(n.reviewId!));
              }}
              className="mt-0.5 flex-row items-center gap-1.5 self-start bg-primary px-3 py-1.5 active:opacity-80"
            >
              <Icon name="add" size={14} className="text-paper" />
              <Text variant="display" className="text-base leading-5 text-paper">
                Log this night too
              </Text>
            </Pressable>
          )}
        </View>
      </Pressable>
    </Link>
  );
}

function NotificationSkeleton({ count }: { count: number }) {
  return (
    <View>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} className="flex-row items-center gap-3 border-b border-paper/[0.08] px-3 py-3.5">
          <Skeleton className="h-11 w-11 rounded-full" />
          <View className="flex-1">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="mt-1.5 h-3 w-12" />
          </View>
        </View>
      ))}
    </View>
  );
}
