import { useMemo, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { FlatList, Pressable, View } from "react-native";

import {
  Avatar,
  Card,
  CardSeparator,
  type CardTint,
  EmptyState,
  GenreTags,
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
import type { Dj, EventSummary, User, VenueSummary } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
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
          label={String(event.reviewCount)}
          rim="LOGGED · BEATBOXD · "
          size={52}
          accessibilityLabel={`${plural(event.reviewCount, "night")} logged`}
        />
      </View>
    </Card>
  );
}

// Not a Card href: the follow button sits inside, and a pressable nested in
// a Link would trigger both. Only the avatar/name side navigates.
function UserCard({ user, isSelf, followedBy }: { user: User; isSelf: boolean; followedBy?: string }) {
  return (
    <Card>
      <View className="flex-row items-center gap-3">
        <Link href={ROUTES.USER(user.username)} asChild>
          <Pressable className="flex-1 flex-row items-center gap-3 active:opacity-80">
            <Avatar uri={user.avatarUrl} name={user.username} size={48} />
            <View className="flex-1">
              <Text variant="display" className="text-2xl text-paper">
                @{user.username}
              </Text>
              {!!followedBy && (
                <Text className="text-sm text-paper/60" numberOfLines={1}>
                  {followedBy}
                </Text>
              )}
            </View>
          </Pressable>
        </Link>
        {!isSelf && <FollowButton userId={user.id} />}
      </View>
    </Card>
  );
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

function SuggestionsLabel({ label }: { label: string }) {
  return (
    <Text variant="display" className="text-xl text-paper/80">
      {label}
    </Text>
  );
}

const BROWSE_TABS = {
  DJS: "djs",
  EVENTS: "events",
  VENUES: "venues",
  PEOPLE: "people",
} as const;

type BrowseTab = (typeof BROWSE_TABS)[keyof typeof BROWSE_TABS];

const BROWSE_TABS_COPY = {
  [BROWSE_TABS.DJS]: { label: "DJs", title: "Browse DJs", placeholder: "Search DJs...", suggestions: "Popular DJs" },
  [BROWSE_TABS.EVENTS]: {
    label: "Events",
    title: "Browse Events",
    placeholder: "Search events like Innervisions...",
    suggestions: "Popular events",
  },
  [BROWSE_TABS.VENUES]: {
    label: "Venues",
    title: "Browse Venues",
    placeholder: "Search venues...",
    suggestions: "Popular venues",
  },
  [BROWSE_TABS.PEOPLE]: {
    label: "People",
    title: "Find People",
    placeholder: "Search by name or username...",
    suggestions: "Suggested people",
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
  const { data: djs } = useDjSearch(trimmed, { enabled: tab === BROWSE_TABS.DJS, suggest: true });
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
          <TextField placeholder={BROWSE_TABS_COPY[tab].placeholder} value={query} onChangeText={setQuery} />
        </>
      }
    >
      {tab === BROWSE_TABS.DJS ? (
        <FlatList
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={djs ?? []}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) => <DjCard dj={item} />}
          ListHeaderComponent={suggestionsHeader(!!djs?.length)}
          ListEmptyComponent={
            !djs ? (
              <BrowseCardSkeleton tint="primary" />
            ) : trimmed.length ? (
              <View className="mt-10">
                <EmptyState message="No DJs found. Add one when you review a set." />
              </View>
            ) : (
              <View className="mt-10">
                <EmptyState message="No DJs yet. Add one when you review a set." />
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
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) => (
            <UserCard user={item.user} isSelf={item.user.id === me?.id} followedBy={item.followedBy} />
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
