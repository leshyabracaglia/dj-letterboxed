import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { addDays, shortDayLabel, startOfTonight } from "@/components/log/draft";
import { AreaSheet, EventRowSkeleton, FilterChip, RAEventRow, useRAWhere } from "@/components/RAListings";
import { usePromptSignIn } from "@/components/SignInPromptModal";
import { Icon, Page, Photo, Text, usePageContentStyle } from "@/components/ui";
import { track } from "@/lib/analytics";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { DiscoverNight, RAArea } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { colors } from "@/lib/colors";
import { parseDateInputValue, toDateInputValue } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

// At most this many nights in "For you"; the rest are listed by day.
const FOR_YOU_LIMIT = 8;

// "Tonight", "Tomorrow", else "Sat 3 Oct".
function dayLabel(day: string) {
  const tonight = startOfTonight();
  if (day === toDateInputValue(tonight)) return "Tonight";
  if (day === toDateInputValue(addDays(tonight, 1))) return "Tomorrow";
  const date = parseDateInputValue(day);
  return date ? shortDayLabel(date) : day;
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="display" className="text-2xl leading-7 text-paper">
      {children}
    </Text>
  );
}

// "@amy saw them", "@amy and @bo saw them", "@amy and 3 friends saw them".
function friendsLine(friends: string[], count: number) {
  const [first, second] = friends;
  if (count === 1) return `@${first} saw them`;
  if (count === 2 && second) return `@${first} and @${second} saw them`;
  return `@${first} and ${count - 1} friends saw them`;
}

// DJs your friends saw in the last year that you haven't, most friends
// first, as a row of photos to swipe through. Signed in only; left out when
// none of your friends has seen anyone new to you.
function FriendsDjs() {
  const api = useApi();
  const { isSignedIn } = useCurrentUser();
  const { data } = useQuery({
    queryKey: queryKeys.djs.fromFriends(),
    queryFn: isSignedIn ? () => unwrap(api.GET("/api/djs/from-friends")) : skipToken,
  });
  if (!data?.length) return null;
  return (
    <View className="mt-6 gap-2">
      <SectionTitle>Your friends have seen</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3">
        {data.map(({ dj, friends, friendCount }) => (
          <Pressable
            key={dj.id}
            onPress={() => {
              track("discover_friend_dj_opened", { djSlug: dj.slug });
              router.push(ROUTES.DJ(dj.slug));
            }}
            accessibilityRole="link"
            className="w-24 gap-1.5 active:opacity-80"
          >
            <Photo uri={dj.imageUrl} width={96} height={96} framed />
            <Text variant="display" className="text-lg leading-5 text-paper" numberOfLines={2}>
              {dj.name}
            </Text>
            <Text variant="label" className="text-[9px] leading-[13px] text-primary-dark" numberOfLines={2}>
              {friendsLine(friends, friendCount)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// Nothing logged to rank by yet: what logging does to this page.
function PicksNudge({ isSignedIn }: { isSignedIn: boolean }) {
  const promptSignIn = usePromptSignIn();
  return (
    <Pressable
      onPress={() =>
        isSignedIn
          ? router.navigate(ROUTES.REVIEW)
          : promptSignIn({
              trigger: "discover",
              title: "Picks from your nights",
              message: "Log the nights you've been to and the ones with DJs you've seen come up first here.",
            })
      }
      className="flex-row items-center gap-3 border border-dashed border-paper/50 p-4 active:opacity-70"
    >
      <View className="flex-1">
        <Text variant="display" className="text-xl leading-6 text-paper">
          Picks from your nights
        </Text>
        <Text className="text-sm text-paper/60">
          {isSignedIn
            ? "Log a few nights and the ones with DJs you've seen, at clubs you go to, come up first here."
            : "Make an account and log a few nights. The ones with DJs you've seen come up first here."}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} className="text-paper/60" />
    </Pressable>
  );
}

export default function DiscoverScreen() {
  const api = useApi();
  const { isSignedIn } = useCurrentUser();
  const contentStyle = usePageContentStyle();
  // A city picked by hand; unset = where you are now, as the server finds
  // it (or, without location, the city of your latest log).
  const [area, setArea] = useState<RAArea>();
  const [areaSheet, setAreaSheet] = useState(false);
  const { where, locating } = useRAWhere(area);
  const from = toDateInputValue(startOfTonight());

  const { data, isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: queryKeys.ra.discover(where, from),
    queryFn: () => unwrap(api.GET("/api/ra/discover", { params: { query: { ...where, from } } })),
    // Wait for a location before falling back to your latest log's city.
    enabled: !locating,
    placeholderData: keepPreviousData,
    retry: 1,
  });
  const shownArea = area ?? data?.area ?? undefined;
  const nights = data?.nights ?? [];
  const forYou = data?.personalized ? nights.filter((n) => n.score > 0).slice(0, FOR_YOU_LIMIT) : [];
  const forYouIds = new Set(forYou.map((n) => n.event.id));
  // Everything else by day, soonest first; within a day, most attended.
  const rest = nights.filter((n) => !forYouIds.has(n.event.id)).sort((a, b) => b.event.attending - a.event.attending);
  const days = [...new Set(rest.map((n) => n.event.date))].sort();
  const loading = isLoading || locating;

  const open = (night: DiscoverNight) => {
    track("discover_night_opened", { eventId: night.event.id, forYou: forYouIds.has(night.event.id) });
    void Linking.openURL(night.event.url);
  };

  return (
    <Page title="Discover" channel="CH 04 · Discover">
      <ScrollView
        contentContainerStyle={contentStyle}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={colors.paper}
            colors={[colors.chrome]}
          />
        }
      >
        <View className="mt-2 flex-row flex-wrap gap-2">
          <FilterChip
            icon="location-outline"
            label={shownArea?.name ? `Near ${shownArea.name}` : locating ? "Finding you…" : "Pick your city"}
            onPress={() => setAreaSheet(true)}
          />
        </View>

        {loading && (
          <View className="mt-4 gap-3">
            {[0, 1, 2].map((i) => (
              <EventRowSkeleton key={i} />
            ))}
          </View>
        )}
        {isError && !data && (
          <Text className="mt-4 text-paper/60">Couldn&apos;t reach Resident Advisor. Pull down to try again.</Text>
        )}
        {!loading && !!data && !shownArea && (
          <Pressable
            onPress={() => setAreaSheet(true)}
            className="mt-4 border border-dashed border-paper/50 p-4 active:opacity-70"
          >
            <Text variant="display" className="text-xl text-paper">
              Where do you go out?
            </Text>
            <Text className="text-sm text-paper/60">Pick your city to see what&apos;s on in the next two weeks.</Text>
          </Pressable>
        )}

        {!loading && !!data && !!shownArea && (
          <>
            {!data.personalized && (
              <>
                <View className="mt-4" />
                <PicksNudge isSignedIn={isSignedIn} />
              </>
            )}

            {!!forYou.length && (
              <View className="mt-6 gap-2">
                <SectionTitle>For you</SectionTitle>
                <View className="gap-3">
                  {forYou.map((night, i) => (
                    <View key={night.event.id} className="gap-1">
                      <Text variant="label" className="text-[10px] text-paper/50">
                        {dayLabel(night.event.date)}
                      </Text>
                      <RAEventRow
                        event={night.event}
                        index={i}
                        reasons={night.reasons}
                        seenArtists={night.seenArtists}
                        venueVisits={night.venueVisits}
                        onPress={() => open(night)}
                      />
                    </View>
                  ))}
                </View>
              </View>
            )}

            <FriendsDjs />

            {!nights.length && (
              <Text className="mt-4 text-paper/60">
                Nothing on Resident Advisor near {shownArea.name} in the next two weeks yet.
              </Text>
            )}

            {days.map((day) => (
              <View key={day} className="mt-6 gap-2">
                <SectionTitle>{dayLabel(day)}</SectionTitle>
                <View className="gap-3">
                  {rest
                    .filter((n) => n.event.date === day)
                    .map((night, i) => (
                      <RAEventRow
                        key={night.event.id}
                        event={night.event}
                        index={i}
                        seenArtists={night.seenArtists}
                        // Only with some history to go on: otherwise every
                        // club would read "new".
                        venueVisits={data.personalized ? night.venueVisits : undefined}
                        onPress={() => open(night)}
                      />
                    ))}
                </View>
              </View>
            ))}
          </>
        )}
        <View className="mt-6" />
      </ScrollView>
      {areaSheet && (
        <AreaSheet
          onPick={(picked) => {
            setArea(picked);
            setAreaSheet(false);
          }}
          onClose={() => setAreaSheet(false)}
        />
      )}
    </Page>
  );
}
