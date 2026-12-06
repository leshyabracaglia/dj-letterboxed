import { useMemo, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Link } from "expo-router";
import { FlatList, Image, Pressable, View } from "react-native";

import {
  Card,
  CardSeparator,
  type CardTint,
  EmptyState,
  GenreTags,
  Icon,
  KEYBOARD_DISMISS_PROPS,
  Page,
  Photo,
  Stamp,
  SegmentedTabs,
  Skeleton,
  skeletonTone,
  Text,
  TextField,
  usePageContentStyle,
} from "@/components/ui";
import { FollowButton } from "@/components/FollowButton";
import { useDjSearch, useEventSearch, useUserSearch, useVenueSearch } from "@/lib/api/hooks";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { Dj, EventSummary, PopularDj, User, VenueSummary } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { colors } from "@/lib/colors";
import { formatFollowedBy, plural } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

function DjCard({ dj }: { dj: Dj }) {
  return (
    <Card href={ROUTES.DJ(dj.slug)} tint="primary">
      <View className="flex-row items-center gap-4">
        <Photo uri={dj.imageUrl} width={64} height={72} framed rotate={-2} />
        <View className="flex-1">
          <Text variant="display" className="text-3xl leading-8 text-paper" numberOfLines={2}>
            {dj.name}
          </Text>
          {!!dj.genres?.length && (
            <View className="mt-1.5">
              <GenreTags genres={dj.genres} limit={3} />
            </View>
          )}
        </View>
      </View>
    </Card>
  );
}

// "Seen 14 times" and "mostly at Nowadays" (just "at" when it's one night).
function seenLines({ seenCount, topVenue }: PopularDj): [string, string | undefined] {
  const seen = seenCount === 1 ? "Seen once" : `Seen ${seenCount} times`;
  return [seen, topVenue ? `${seenCount === 1 ? "at" : "mostly at"} ${topVenue}` : undefined];
}

// The name printed on a sticker slapped over the corner of the photo.
function NameSticker({
  name,
  size,
  tint,
  rotate,
}: {
  name: string;
  size: "lg" | "md";
  tint: "primary" | "paper";
  rotate: number;
}) {
  return (
    <View
      className={`self-start px-2.5 py-0.5 ${tint === "primary" ? "bg-primary" : "bg-paper"}`}
      style={{ transform: [{ rotate: `${rotate}deg` }] }}
    >
      <Text
        variant="display"
        className={`${size === "lg" ? "text-4xl leading-10" : "text-2xl leading-7"} ${tint === "primary" ? "text-paper" : "text-ink"}`}
        numberOfLines={2}
      >
        {name}
      </Text>
    </View>
  );
}

// This month's #1 on Browse: a full-width photo like a flyer, with the name
// on a sticker, how often people saw them and a strip of genres.
function PopularDjFeature({ popular }: { popular: PopularDj }) {
  const { dj, recentCount } = popular;
  const [seen, where] = seenLines(popular);
  return (
    <Link href={ROUTES.DJ(dj.slug)} asChild>
      <Pressable className="h-60 overflow-hidden active:opacity-90">
        <Photo uri={dj.imageUrl} />
        <LinearGradient
          colors={["transparent", `${colors.ink}CC`]}
          locations={[0.35, 1]}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        />
        <Text variant="display" className="absolute left-3.5 top-3 text-base text-primary-dark">
          {recentCount ? "#1 · Popular this month" : "#1 · Most seen"}
        </Text>
        <View className="absolute bottom-0 left-0 right-0">
          <View className="-ml-1.5 pr-6">
            <NameSticker name={dj.name} size="lg" tint="primary" rotate={-2} />
          </View>
          <Text variant="display" className="mx-3.5 mt-1.5 text-lg text-paper" numberOfLines={1}>
            {where ? `${seen} · ${where}` : seen}
          </Text>
          <View className="mt-1.5 h-7 flex-row items-center gap-3 bg-paper px-3.5">
            <Text variant="display" className="text-base text-ink" numberOfLines={1}>
              {dj.genres.length ? dj.genres.slice(0, 3).join(" · ") : "On the lineup at beatboxd"}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

// The rest of the chart, two to a row like record sleeves in a crate.
function CrateDj({ popular, rank }: { popular: PopularDj; rank: number }) {
  const { dj } = popular;
  const [seen, where] = seenLines(popular);
  return (
    <Link href={ROUTES.DJ(dj.slug)} asChild>
      <Pressable className="flex-1 gap-2 active:opacity-80" style={{ maxWidth: "50%" }}>
        <View className="aspect-square">
          <Photo uri={dj.imageUrl} />
          <View className="absolute left-2 top-2">
            <Stamp label={`#${rank}`} rim="POPULAR · BEATBOXD · " size={44} accessibilityLabel={`Number ${rank}`} />
          </View>
          <View className="absolute bottom-2.5 -left-1.5 right-2">
            <NameSticker name={dj.name} size="md" tint={rank % 2 ? "primary" : "paper"} rotate={rank % 2 ? -3 : 2} />
          </View>
        </View>
        <View>
          <Text variant="display" className="text-lg leading-5 text-paper">
            {seen}
          </Text>
          {!!where && (
            <Text className="text-xs text-paper/70" numberOfLines={1}>
              {where}
            </Text>
          )}
        </View>
      </Pressable>
    </Link>
  );
}

function CrateSkeleton() {
  return (
    <View className="gap-5">
      <Skeleton className="h-60 w-full" />
      <View className="flex-row gap-3.5">
        <Skeleton className="aspect-square flex-1" />
        <Skeleton className="aspect-square flex-1" />
      </View>
    </View>
  );
}

function VenueCard({ venue }: { venue: VenueSummary }) {
  return (
    <Card href={ROUTES.VENUE(venue.id)}>
      <Text variant="display" className="text-3xl leading-8 text-paper">
        {venue.name}
      </Text>
      <Text variant="display" className="mt-1 text-base text-paper/60">
        {venue.city ? `${venue.city} · ` : ""}
        {plural(venue.reviewCount, "night")} logged
      </Text>
    </Card>
  );
}

// An event ("Innervisions NY") with its totals across every night of it.
function EventCard({ event }: { event: EventSummary }) {
  return (
    <Card href={ROUTES.EVENT(event.slug)} tint="accent">
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <Text variant="display" className="text-3xl leading-8 text-paper">
            {event.name}
          </Text>
          <Text variant="display" className="mt-1 text-base text-zine-red-ink">
            {plural(event.reviewCount, "night")} logged
          </Text>
        </View>
        <Stamp
          star
          rim="LOGGED · BEATBOXD · "
          size={52}
          accessibilityLabel={`${plural(event.reviewCount, "night")} logged`}
        />
      </View>
    </Card>
  );
}

const ROW_PHOTO = 62;

// A person as a row straight on the wall (the list splits rows with
// hairlines): their photo, their name with where they're based beside it, a
// line of their bio and, for a suggestion, who you know that follows them.
// Not one Link around the row: a pressable (the follow button) nested in a
// Link would trigger both, so only the photo/name side navigates.
function UserRow({ user, isSelf, followedBy }: { user: User; isSelf: boolean; followedBy?: string }) {
  return (
    <View className="flex-row items-center gap-3 py-3.5">
      <Link href={ROUTES.USER(user.username)} asChild>
        <Pressable className="flex-1 flex-row items-center gap-3.5 active:opacity-80">
          {/* Framed like the photo on their profile: square, white border,
              their initial in pixel type when there's no picture. */}
          <View className="border-[3px] border-paper bg-zine-panel shadow-md shadow-black/50">
            {user.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                style={{ width: ROW_PHOTO, height: ROW_PHOTO }}
                resizeMode="cover"
              />
            ) : (
              <View className="items-center justify-center" style={{ width: ROW_PHOTO, height: ROW_PHOTO }}>
                <Text variant="display" className="text-4xl uppercase text-paper/70">
                  {user.username.slice(0, 1)}
                </Text>
              </View>
            )}
          </View>
          <View className="flex-1 gap-1">
            <View className="flex-row items-baseline gap-2">
              <Text variant="display" className="shrink text-[22px] leading-[22px] text-paper" numberOfLines={1}>
                @{user.username}
              </Text>
              {!!user.city && (
                <View className="shrink-0 flex-row items-center gap-0.5">
                  <Icon name="location-sharp" size={11} className="text-primary-dark" />
                  <Text variant="display" className="text-base leading-4 text-primary-dark" numberOfLines={1}>
                    {user.city}
                  </Text>
                </View>
              )}
            </View>
            {!!user.bio && (
              <Text className="text-[13px] leading-[18px] text-paper/80" numberOfLines={1}>
                {user.bio}
              </Text>
            )}
            {!!followedBy && (
              <Text className="text-xs text-paper/55" numberOfLines={1}>
                {followedBy}
              </Text>
            )}
          </View>
        </Pressable>
      </Link>
      {!isSelf && <FollowButton userId={user.id} />}
    </View>
  );
}

function Hairline() {
  return <View className="h-px bg-paper/[0.12]" />;
}

function BrowseCardSkeleton({ tint }: { tint: CardTint }) {
  const tone = skeletonTone(tint);
  return (
    <View className="gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} blank tint={tint}>
          <View className="flex-row items-center gap-4">
            {tint !== "accent" && <Skeleton tone={tone} className="h-[72px] w-16" />}
            <View className="flex-1">
              <Skeleton tone={tone} className="h-7 w-40" />
              <Skeleton tone={tone} className="mt-2 h-4 w-28" />
            </View>
          </View>
        </Card>
      ))}
    </View>
  );
}

function CrateSeparator() {
  return <View className="h-5" />;
}

function SuggestionsLabel({ label }: { label: string }) {
  return (
    <Text variant="display" className="text-xl text-paper/80">
      {label}
    </Text>
  );
}

const BROWSE_TABS = {
  DJS: "djs",
  PEOPLE: "people",
  VENUES: "venues",
  EVENTS: "events",
} as const;

type BrowseTab = (typeof BROWSE_TABS)[keyof typeof BROWSE_TABS];

const BROWSE_TABS_COPY = {
  [BROWSE_TABS.DJS]: { label: "DJs", title: "Browse", placeholder: "Search DJs...", suggestions: "Popular DJs" },
  [BROWSE_TABS.PEOPLE]: {
    label: "People",
    title: "Browse",
    placeholder: "Search by name or username...",
    suggestions: "Suggested people",
  },
  [BROWSE_TABS.VENUES]: {
    label: "Venues",
    title: "Browse",
    placeholder: "Search venues...",
    suggestions: "Popular venues",
  },
  [BROWSE_TABS.EVENTS]: {
    label: "Events",
    title: "Browse",
    placeholder: "Search events like Innervisions...",
    suggestions: "Popular events",
  },
} as const satisfies Record<BrowseTab, { label: string; title: string; placeholder: string; suggestions: string }>;

type PersonRow = { user: User; followedBy?: string };

// With nothing typed, a signed-in person's suggestions start with friends of
// friends (people followed by those they follow, most shared connections
// first, each saying who), then the most-followed people they don't already
// see above. A search shows just the matches.
function useSuggestedPeople(
  users: User[] | undefined,
  suggesting: boolean,
  meId: string | undefined,
): PersonRow[] | undefined {
  const api = useApi();
  const { data: network, isError } = useQuery({
    queryKey: queryKeys.users.suggested(),
    queryFn: suggesting && meId ? () => unwrap(api.GET("/api/users/me/suggested", {})) : skipToken,
  });
  return useMemo(() => {
    // Wait for both, so the list doesn't reorder under someone's thumb.
    if (!users || (suggesting && meId && !network && !isError)) return undefined;
    const rows: PersonRow[] = users.map((user) => ({ user }));
    if (!suggesting || !network?.length) return rows;
    const seen = new Set(network.map((s) => s.user.id));
    return [
      ...network.map((s) => ({ user: s.user, followedBy: formatFollowedBy(s.followedBy, s.followedByCount) })),
      ...rows.filter((r) => !seen.has(r.user.id) && r.user.id !== meId),
    ];
  }, [users, network, isError, suggesting, meId]);
}

export default function BrowseScreen() {
  const [tab, setTab] = useState<BrowseTab>(BROWSE_TABS.DJS);
  const [query, setQuery] = useState("");
  const contentStyle = usePageContentStyle();
  const { me } = useCurrentUser();

  // Searches wait for a pause in typing rather than firing per keystroke.
  const trimmed = useDebouncedValue(query.trim(), 200);
  // An empty search shows the top few as suggestions instead of a blank list.
  const api = useApi();
  const { data: djs } = useDjSearch(trimmed, { enabled: tab === BROWSE_TABS.DJS });
  // With nothing typed, the DJs tab is a chart of who people saw most.
  const { data: popular, isError: popularFailed } = useQuery({
    queryKey: queryKeys.djs.popular(),
    queryFn: tab === BROWSE_TABS.DJS && !trimmed.length ? () => unwrap(api.GET("/api/djs/popular", {})) : skipToken,
  });
  // Lists every event until a search is typed - this tab doubles as the index.
  const { data: events } = useEventSearch(trimmed, tab === BROWSE_TABS.EVENTS);
  const { data: users } = useUserSearch(trimmed, { enabled: tab === BROWSE_TABS.PEOPLE, suggest: true });
  const people = useSuggestedPeople(users, !trimmed.length && tab === BROWSE_TABS.PEOPLE, me?.id);
  const { data: venues } = useVenueSearch(trimmed, { enabled: tab === BROWSE_TABS.VENUES, suggest: true });

  const suggestionsHeader = (hasRows: boolean) =>
    hasRows && !trimmed.length ? (
      <>
        <SuggestionsLabel label={BROWSE_TABS_COPY[tab].suggestions} />
        <View className="h-3" />
      </>
    ) : undefined;

  return (
    <Page
      title={BROWSE_TABS_COPY[tab].title}
      channel="CH 02 · Browse"
      header={
        <>
          <SegmentedTabs
            tabs={Object.values(BROWSE_TABS).map((tab) => ({ value: tab, label: BROWSE_TABS_COPY[tab].label }))}
            value={tab}
            onChange={setTab}
          />
          <TextField
            icon="search"
            placeholder={BROWSE_TABS_COPY[tab].placeholder}
            value={query}
            onChangeText={setQuery}
          />
        </>
      }
    >
      {tab === BROWSE_TABS.DJS && !trimmed.length ? (
        <FlatList
          key="crate"
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          numColumns={2}
          columnWrapperStyle={{ gap: 14 }}
          data={popular?.slice(1) ?? []}
          keyExtractor={(item) => item.dj.id}
          ItemSeparatorComponent={CrateSeparator}
          renderItem={({ item, index }) => <CrateDj popular={item} rank={index + 2} />}
          ListHeaderComponent={
            popular?.[0] && (
              <>
                <PopularDjFeature popular={popular[0]} />
                <View className="h-5" />
              </>
            )
          }
          ListEmptyComponent={
            popularFailed ? (
              <View className="mt-10">
                <EmptyState message="Couldn't load popular DJs. Search for one above." />
              </View>
            ) : !popular ? (
              <CrateSkeleton />
            ) : !popular.length ? (
              <View className="mt-10">
                <EmptyState message="No DJs yet. Add one when you review a set." />
              </View>
            ) : undefined
          }
        />
      ) : tab === BROWSE_TABS.DJS ? (
        <FlatList
          key="search"
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={djs ?? []}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) => <DjCard dj={item} />}
          ListEmptyComponent={
            !djs ? (
              <BrowseCardSkeleton tint="primary" />
            ) : (
              <View className="mt-10">
                <EmptyState message="No DJs found. Add one when you review a set." />
              </View>
            )
          }
        />
      ) : tab === BROWSE_TABS.EVENTS ? (
        <FlatList
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={events ?? []}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) => <EventCard event={item} />}
          ListEmptyComponent={
            !events ? (
              <BrowseCardSkeleton tint="accent" />
            ) : trimmed.length ? (
              <View className="mt-10">
                <EmptyState message="No events found. Add one when you review a set." />
              </View>
            ) : (
              <View className="mt-10">
                <EmptyState message="No events yet. Name one when you review a set." />
              </View>
            )
          }
        />
      ) : tab === BROWSE_TABS.PEOPLE ? (
        <FlatList
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={people ?? []}
          keyExtractor={(item) => item.user.id}
          ItemSeparatorComponent={Hairline}
          renderItem={({ item }) => (
            <UserRow user={item.user} isSelf={item.user.id === me?.id} followedBy={item.followedBy} />
          )}
          ListHeaderComponent={suggestionsHeader(!!people?.length)}
          ListEmptyComponent={
            !people ? (
              <BrowseCardSkeleton tint="neutral" />
            ) : trimmed.length ? (
              <View className="mt-10">
                <EmptyState message="No people found." />
              </View>
            ) : (
              <View className="mt-10">
                <EmptyState message="Search for people to follow and see their sets in your feed." />
              </View>
            )
          }
        />
      ) : (
        <FlatList
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={venues ?? []}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) => <VenueCard venue={item} />}
          ListHeaderComponent={suggestionsHeader(!!venues?.length)}
          ListEmptyComponent={
            !venues ? (
              <BrowseCardSkeleton tint="neutral" />
            ) : trimmed.length ? (
              <View className="mt-10">
                <EmptyState message="No venues found. Add one when you review a set." />
              </View>
            ) : (
              <View className="mt-10">
                <EmptyState message="No venues yet. Add one when you review a set." />
              </View>
            )
          }
        />
      )}
    </Page>
  );
}
