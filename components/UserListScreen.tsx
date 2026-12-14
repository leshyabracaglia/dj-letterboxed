import { skipToken, useQuery } from "@tanstack/react-query";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { FlatList, Pressable, View } from "react-native";

import { Avatar, Icon, Page, Skeleton, Text, useIsDesktopWeb, usePageContentStyle } from "@/components/ui";
import { unwrap, useApi } from "@/lib/api/client";
import { useUserProfile } from "@/lib/api/hooks";
import { queryKeys } from "@/lib/api/queryKeys";
import type { User } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";

const USER_LIST_TYPES = {
  FOLLOWING: "following",
  FOLLOWERS: "followers",
};

type UserListType = (typeof USER_LIST_TYPES)[keyof typeof USER_LIST_TYPES];

const USER_LIST_TYPE_COPY = {
  [USER_LIST_TYPES.FOLLOWERS]: {
    title: "Followers",
    empty: "No followers yet.",
    emptyYours: "No one's following you yet. Log a night and they'll find you.",
  },
  [USER_LIST_TYPES.FOLLOWING]: {
    title: "Following",
    empty: "Not following anyone yet.",
    emptyYours: "Follow people to see their nights in your feed.",
  },
} as const;

// Avatar plus the gap after it: dividers start under the names, not the
// avatars, so the column of faces reads as one.
const AVATAR_SIZE = 40;
const DIVIDER_INSET = AVATAR_SIZE + 12;

function UserRow({ user }: { user: User }) {
  // A display name leads when there is one; the handle is always there.
  const subtitle = [user.displayName && `@${user.username}`, user.city].filter(Boolean).join(" · ");
  return (
    <Link href={ROUTES.USER(user.username)} asChild>
      <Pressable className="flex-row items-center gap-3 py-3 hover:opacity-80 active:opacity-60">
        <Avatar uri={user.avatarUrl} name={user.username} size={AVATAR_SIZE} />
        <View className="flex-1">
          <Text numberOfLines={1} variant="display" className="text-xl leading-6 text-paper">
            {user.displayName || `@${user.username}`}
          </Text>
          {!!subtitle && (
            <Text numberOfLines={1} variant="label" className="text-[10px] text-paper/50">
              {subtitle}
            </Text>
          )}
        </View>
        <Icon name="chevron-forward" size={16} className="text-paper/30" />
      </Pressable>
    </Link>
  );
}

function Divider() {
  return <View className="h-px bg-paper/[0.08]" style={{ marginLeft: DIVIDER_INSET }} />;
}

function UserRowSkeleton() {
  return (
    <View className="flex-row items-center gap-3 py-3">
      <Skeleton className="h-10 w-10" />
      <View>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-1.5 h-3 w-20" />
      </View>
    </View>
  );
}

export function UserListScreen({ userListMode }: { userListMode: UserListType }) {
  const { username } = useLocalSearchParams<{ username: string }>();
  const api = useApi();
  const { me } = useCurrentUser();
  const isDesktopWeb = useIsDesktopWeb();
  const contentStyle = usePageContentStyle();

  const { data: profile } = useUserProfile(username);
  const userId = profile?.user.id;
  const isFollowers = userListMode === USER_LIST_TYPES.FOLLOWERS;
  const isYours = !!me && me.username === username;
  const { data: list } = useQuery({
    queryKey: isFollowers ? queryKeys.users.followers(userId ?? "") : queryKeys.users.following(userId ?? ""),
    queryFn: userId
      ? () => {
          const init = { params: { path: { userId } } };
          return unwrap(
            isFollowers
              ? api.GET("/api/users/{userId}/followers", init)
              : api.GET("/api/users/{userId}/following", init),
          );
        }
      : skipToken,
  });

  const { title, empty, emptyYours } = USER_LIST_TYPE_COPY[userListMode];
  const count = list?.length ?? (isFollowers ? profile?.followerCount : profile?.followingCount);

  return (
    // Under the stack header, which already clears the status bar.
    <Page underHeader>
      <Stack.Screen options={{ title }} />
      <FlatList
        contentContainerStyle={contentStyle}
        data={list ?? []}
        keyExtractor={(user) => user.id}
        renderItem={({ item: user }) => <UserRow user={user} />}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <View className="mb-1 gap-1">
            {/* Desktop web has no stack header, so the title goes here. */}
            {isDesktopWeb && (
              <Text variant="display" className="text-4xl text-paper">
                {title}
              </Text>
            )}
            <Text variant="label" className="text-[11px] text-paper/50">
              @{username}
              {!!count && ` · ${count} ${count === 1 ? "person" : "people"}`}
            </Text>
          </View>
        }
        ListEmptyComponent={
          list ? (
            <View className="mt-4 items-center gap-2 border border-dashed border-white/20 px-6 py-8">
              <Icon name="people-outline" size={28} className="text-paper/50" />
              <Text className="text-center text-sm text-paper/60">{isYours ? emptyYours : empty}</Text>
            </View>
          ) : (
            <View>
              {Array.from({ length: 6 }).map((_, i) => (
                <View key={i}>
                  {i > 0 && <Divider />}
                  <UserRowSkeleton />
                </View>
              ))}
            </View>
          )
        }
      />
    </Page>
  );
}
