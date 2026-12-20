import { useEffect, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { FlatList, View } from "react-native";

import {
  BrowseCardSkeleton,
  DjCard,
  SpotifyDjCard,
  EventCard,
  EventWall,
  EventWallSkeleton,
  ListEmpty,
  SuggestionsLabel,
  UserRow,
  VenueCard,
} from "@/components/browse/cards";
import { CrateDj, CrateSeparator, CrateSkeleton, PopularDjFeature } from "@/components/browse/PopularDjs";
import { useSuggestedPeople } from "@/components/browse/useSuggestedPeople";
import {
  CardSeparator,
  Hairline,
  KEYBOARD_DISMISS_PROPS,
  Page,
  SegmentedTabs,
  TextField,
  usePageContentStyle,
} from "@/components/ui";
import { useDjSearch, useEventSearch, useSpotifyArtistSearch, useUserSearch, useVenueSearch } from "@/lib/api/hooks";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { Dj, SpotifyArtist } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { track, useTabViews } from "@/lib/analytics";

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

type DjSearchRow =
  | { kind: "dj"; key: string; dj: Dj }
  | { kind: "label"; key: string }
  | { kind: "spotify"; key: string; artist: SpotifyArtist };

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Front Left's DJs first, then the Spotify artists who aren't any of them (by
// Spotify id, or by name for one typed in by hand), under "On Spotify".
function djSearchRows(djs: Dj[], artists: SpotifyArtist[]): DjSearchRow[] {
  const onFrontLeft = (a: SpotifyArtist) => djs.some((dj) => dj.spotifyId === a.spotifyId || sameName(dj.name, a.name));
  const newArtists = artists.filter((a) => !onFrontLeft(a));
  return [
    ...djs.map((dj) => ({ kind: "dj" as const, key: dj.id, dj })),
    ...(newArtists.length ? [{ kind: "label" as const, key: "spotify-label" }] : []),
    ...newArtists.map((artist) => ({ kind: "spotify" as const, key: `spotify-${artist.spotifyId}`, artist })),
  ];
}

export default function BrowseScreen() {
  const [tab, setTab] = useState<BrowseTab>(BROWSE_TABS.DJS);
  const [query, setQuery] = useState("");
  const contentStyle = usePageContentStyle();
  const { me } = useCurrentUser();

  // Searches wait for a pause in typing rather than firing per keystroke.
  const trimmed = useDebouncedValue(query.trim(), 200);
  // A search, once typing pauses on two or more letters: which tab, never
  // what was typed.
  const searching = trimmed.length >= 2;
  useTabViews("browse", tab);
  useEffect(() => {
    if (searching) track("browse_searched", { tab });
  }, [searching, trimmed, tab]);
  // An empty search shows the top few as suggestions instead of a blank list.
  const api = useApi();
  const { data: djs } = useDjSearch(trimmed, { enabled: tab === BROWSE_TABS.DJS });
  // Searching DJs reaches past Front Left to everyone on Spotify: the ones
  // nobody's logged yet follow, under their own label.
  const { data: spotifyArtists, isFetching: spotifyLoading } = useSpotifyArtistSearch(
    trimmed,
    tab === BROWSE_TABS.DJS && searching,
  );
  const djRows = djSearchRows(djs ?? [], searching ? (spotifyArtists ?? []) : []);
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
            popular?.length ? undefined : (
              <ListEmpty
                loading={!popular && !popularFailed}
                skeleton={<CrateSkeleton />}
                message={
                  popularFailed
                    ? "Couldn't load popular DJs. Search for one above."
                    : "No DJs yet. Add one when you review a set."
                }
              />
            )
          }
        />
      ) : tab === BROWSE_TABS.DJS ? (
        <FlatList
          key="search"
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={djRows}
          keyExtractor={(item) => item.key}
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) =>
            item.kind === "dj" ? (
              <DjCard dj={item.dj} />
            ) : item.kind === "spotify" ? (
              <SpotifyDjCard artist={item.artist} />
            ) : (
              <View className="pt-3">
                <SuggestionsLabel label="On Spotify" />
              </View>
            )
          }
          ListEmptyComponent={
            <ListEmpty
              loading={!djs || (searching && spotifyLoading)}
              skeleton={<BrowseCardSkeleton tint="primary" />}
              message="No DJs found, here or on Spotify."
            />
          }
        />
      ) : tab === BROWSE_TABS.EVENTS && !trimmed.length ? (
        <FlatList
          key="event-wall"
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          // One row, the whole wall: its two columns fall out of step, which
          // a list of rows can't do.
          data={events?.length ? [events] : []}
          keyExtractor={() => "wall"}
          renderItem={({ item }) => <EventWall events={item} />}
          ListEmptyComponent={
            <ListEmpty
              loading={!events}
              skeleton={<EventWallSkeleton />}
              message="No events yet. Name one when you review a set."
            />
          }
        />
      ) : tab === BROWSE_TABS.EVENTS ? (
        <FlatList
          key="event-search"
          {...KEYBOARD_DISMISS_PROPS}
          contentContainerStyle={contentStyle}
          data={events ?? []}
          keyExtractor={(item) => item.id}
          ItemSeparatorComponent={CardSeparator}
          renderItem={({ item }) => <EventCard event={item} />}
          ListEmptyComponent={
            <ListEmpty
              loading={!events}
              skeleton={<BrowseCardSkeleton tint="accent" stamp />}
              message="No events found. Add one when you review a set."
            />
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
            <ListEmpty
              loading={!people}
              skeleton={<BrowseCardSkeleton tint="neutral" />}
              message={
                trimmed.length ? "No people found." : "Search for people to follow and see their sets in your feed."
              }
            />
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
            <ListEmpty
              loading={!venues}
              skeleton={<BrowseCardSkeleton tint="neutral" stamp />}
              message={
                trimmed.length
                  ? "No venues found. Add one when you review a set."
                  : "No venues yet. Add one when you review a set."
              }
            />
          }
        />
      )}
    </Page>
  );
}
