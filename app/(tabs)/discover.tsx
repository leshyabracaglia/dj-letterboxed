import { keepPreviousData, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, ScrollView, View } from "react-native";

import { addDays, shortDayLabel, startOfTonight } from "@/components/log/draft";
import { AreaSheet, EventRowSkeleton, FilterChip, RAEventRow, useRAWhere } from "@/components/RAListings";
import { usePromptSignIn } from "@/components/SignInPromptModal";
import {
  Page,
  Photo,
  PressScale,
  PromptCard,
  SectionTitle,
  Skeleton,
  Text,
  usePageContentStyle,
  usePullToRefresh,
} from "@/components/ui";
import { track } from "@/lib/analytics";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { AIPickNight, AIPicksResponse, DiscoverNight, RAArea } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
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
          <PressScale
            key={dj.id}
            onPress={() => {
              track("discover_friend_dj_opened", { djSlug: dj.slug });
              router.push(ROUTES.DJ(dj.slug));
            }}
            accessibilityRole="link"
            className="w-24 gap-1.5"
          >
            <Photo uri={dj.imageUrl} width={96} height={96} framed />
            <Text variant="display" className="text-lg leading-5 text-paper" numberOfLines={2}>
              {dj.name}
            </Text>
            <Text variant="label" size="xs" className="leading-[13px] text-primary-dark" numberOfLines={2}>
              {friendsLine(friends, friendCount)}
            </Text>
          </PressScale>
        ))}
      </ScrollView>
    </View>
  );
}

// Nothing logged to rank by yet: what logging does to this page.
function PicksNudge({ isSignedIn }: { isSignedIn: boolean }) {
  const promptSignIn = usePromptSignIn();
  return (
    <PromptCard
      title="Picks from your nights"
      message={
        isSignedIn
          ? "Log a few nights and the ones with DJs you've seen, at clubs you go to, come up first here."
          : "Make an account and log a few nights. The ones with DJs you've seen come up first here."
      }
      onPress={() =>
        isSignedIn
          ? router.navigate(ROUTES.REVIEW)
          : promptSignIn({
              trigger: "discover",
              title: "Picks from your nights",
              message: "Log the nights you've been to and the ones with DJs you've seen come up first here.",
            })
      }
    />
  );
}

// What the picks section says while Claude reads your nights, a line at a time.
const AI_LOADING_LINES = [
  "Reading your nights…",
  "Going back over the sets you wrote about…",
  "Checking this weekend's lineups…",
  "Picking your weekend…",
];

function AIPicksLoading() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setLine((l) => (l + 1) % AI_LOADING_LINES.length), 2200);
    return () => clearInterval(id);
  }, []);
  return (
    <View className="gap-3 border border-primary/50 bg-zine-panel/90 p-3">
      <View className="flex-row items-center gap-2">
        <View className="h-2 w-2 rounded-full bg-primary" />
        <Text variant="label" size="sm" className="text-paper/70">
          {AI_LOADING_LINES[line]}
        </Text>
      </View>
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-3/4" />
    </View>
  );
}

// Up to three nights this weekend that Claude picked from the nights you've
// logged, each with why. Made once a weekend, the first time you open
// Discover; while that runs the server answers "pending" and this asks again.
function AIPicks({
  picks,
  status,
  onOpen,
}: {
  picks: AIPickNight[];
  status: AIPicksResponse["status"] | "loading";
  onOpen: (pick: AIPickNight) => void;
}) {
  if (status === "off") return null;
  return (
    <View className="mt-6 gap-2">
      <SectionTitle meta="AI">Picked for your weekend</SectionTitle>
      {status === "ready" ? (
        picks.length ? (
          <View className="gap-4">
            {picks.map((pick, i) => (
              <View key={pick.event.id} className="gap-1">
                <Text variant="label" size="sm" className="text-paper/50">
                  {dayLabel(pick.event.date)}
                </Text>
                <RAEventRow
                  event={pick.event}
                  index={i}
                  seenArtists={pick.seenArtists}
                  venueVisits={pick.venueVisits}
                  onPress={() => onOpen(pick)}
                />
                <View className="border-l-2 border-primary pl-3 pt-1">
                  <Text className="text-[15px] leading-5 text-paper/85">{pick.reason}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text className="text-paper/60">
            Nothing on this weekend lines up with your nights. The full list is below.
          </Text>
        )
      ) : (
        <AIPicksLoading />
      )}
    </View>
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

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.ra.discover(where, from),
    queryFn: () => unwrap(api.GET("/api/ra/discover", { params: { query: { ...where, from } } })),
    // Wait for a location before falling back to your latest log's city.
    enabled: !locating,
    placeholderData: keepPreviousData,
    retry: 1,
  });
  const shownArea = area ?? data?.area ?? undefined;
  // Only for someone with nights to reason from, once Discover knows where.
  const aiPicksOn = isSignedIn && !locating && !!data?.personalized && !!shownArea;
  const aiPicks = useQuery({
    queryKey: queryKeys.ra.aiPicks(where, from),
    queryFn: aiPicksOn
      ? () => unwrap(api.GET("/api/ra/ai-picks", { params: { query: { ...where, from } } }))
      : skipToken,
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 3000 : false),
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
  const picks = aiPicks.data?.status === "ready" ? aiPicks.data.picks : [];
  const pickIds = new Set(picks.map((p) => p.event.id));
  const shownWeekend = aiPicks.data?.status === "ready" ? aiPicks.data.weekend : undefined;
  useEffect(() => {
    if (shownWeekend) track("ai_picks_shown", { count: picks.length });
    // Once per weekend's picks, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownWeekend]);
  const nights = data?.nights ?? [];
  // The AI's picks have their own section, so For you skips them.
  const forYou = data?.personalized
    ? nights.filter((n) => n.score > 0 && !pickIds.has(n.event.id)).slice(0, FOR_YOU_LIMIT)
    : [];
  const forYouIds = new Set(forYou.map((n) => n.event.id));
  // Everything else by day, soonest first; within a day, most attended.
  const rest = nights
    .filter((n) => !forYouIds.has(n.event.id) && !pickIds.has(n.event.id))
    .sort((a, b) => b.event.attending - a.event.attending);
  const days = [...new Set(rest.map((n) => n.event.date))].sort();
  const loading = isLoading || locating;
  const queryClient = useQueryClient();
  const pullToRefresh = usePullToRefresh(() =>
    Promise.all([
      refetch(),
      queryClient.refetchQueries({ queryKey: queryKeys.djs.fromFriends() }),
      queryClient.refetchQueries({ queryKey: queryKeys.ra.aiPicksAll() }),
    ]),
  );

  const open = (night: DiscoverNight) => {
    track("discover_night_opened", { eventId: night.event.id, forYou: forYouIds.has(night.event.id) });
    void Linking.openURL(night.event.url);
  };

  return (
    <Page title="Discover" channel="CH 04 · Discover">
      <ScrollView contentContainerStyle={contentStyle} refreshControl={pullToRefresh.control}>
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
          <PromptCard
            title="Where do you go out?"
            message="Pick your city to see what's on in the next two weeks."
            onPress={() => setAreaSheet(true)}
            className="mt-4"
          />
        )}

        {!loading && !!data && !!shownArea && (
          <>
            {!data.personalized && (
              <>
                <View className="mt-4" />
                <PicksNudge isSignedIn={isSignedIn} />
              </>
            )}

            {aiPicksOn && (
              <AIPicks
                picks={picks}
                status={aiPicks.isError ? "off" : (aiPicks.data?.status ?? "loading")}
                onOpen={(pick) => {
                  track("ai_pick_opened", { eventId: pick.event.id });
                  void Linking.openURL(pick.event.url);
                }}
              />
            )}

            {!!forYou.length && (
              <View className="mt-6 gap-2">
                <SectionTitle>For you</SectionTitle>
                <View className="gap-3">
                  {forYou.map((night, i) => (
                    <View key={night.event.id} className="gap-1">
                      <Text variant="label" size="sm" className="text-paper/50">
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
            track("area_picked", { screen: "discover" });
            setArea(picked);
            setAreaSheet(false);
          }}
          onClose={() => setAreaSheet(false)}
        />
      )}
    </Page>
  );
}
