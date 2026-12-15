import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import {
  Button,
  DashedButton,
  Icon,
  type IconName,
  PressScale,
  PromptCard,
  KeyboardScrollView,
  Sheet,
  Text,
  TextField,
  usePageContentStyle,
} from "@/components/ui";
import { usePromptSignIn } from "@/components/SignInPromptModal";
import { AreaSheet, EventRowSkeleton, FilterChip, RAEventRow, useRAWhere } from "@/components/RAListings";
import { track } from "@/lib/analytics";
import { select, success, warn } from "@/lib/haptics";
import { useCurrentUser } from "@/lib/auth";
import { ApiError, useApi, unwrap } from "@/lib/api/client";
import { useEventSearch } from "@/lib/api/hooks";
import { invalidateReviewLists } from "@/lib/api/cache";
import { queryKeys } from "@/lib/api/queryKeys";
import type { CheckInInput, CheckInPlace, EventSummary, NearbyVenue, RAArea, RAEvent } from "@/lib/api/types";
import { parseDateInputValue, toDateInputValue } from "@/lib/format";
import { getPreciseFix, type PreciseFixError } from "@/lib/checkInLocation";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { addDays, type BlankSeed, nightsLogged, shortDayLabel, startOfTonight } from "./draft";
import { FieldLabel, SheetSkeletonRow } from "./fields";
import { TrackPostSheet } from "./TrackPostSheet";
import { colors } from "@/lib/colors";

// ---- Find the night ----------------------------------------------------

// How far back the search looks: most logs are about last night.
const RANGES = [
  { days: 3, label: "Last 3 nights" },
  { days: 7, label: "Past week" },
] as const;

// "Tonight", "Last night", else "Sat 3 Oct".
function nightLabel(day: string) {
  const tonight = startOfTonight();
  if (day === toDateInputValue(tonight)) return "Tonight";
  if (day === toDateInputValue(addDays(tonight, -1))) return "Last night";
  const date = parseDateInputValue(day);
  return date ? shortDayLabel(date) : day;
}

function raEventMatchesQuery(event: RAEvent, q: string) {
  const needle = q.toLowerCase();
  return [event.title, event.venue.name, ...event.artists.map((a) => a.name)].some((s) =>
    s.toLowerCase().includes(needle),
  );
}

// Nothing on RA matched: start a poster with the typed text in a slot.
function NotOnTheWall({ query, onStart }: { query: string; onStart: (seed: BlankSeed) => void }) {
  const options: {
    type: "event" | "dj" | "venue";
    title: string;
    subtitle: string;
    icon: IconName;
    className: string;
  }[] = [
    {
      type: "event",
      title: "The party's name",
      subtitle: "Then where, when, who played",
      icon: "albums-outline",
      className: "bg-zine-red",
    },
    {
      type: "dj",
      title: "A DJ",
      subtitle: "We'll check Spotify, then ask where you saw them",
      icon: "headset-outline",
      className: "bg-primary",
    },
    {
      type: "venue",
      title: "A venue",
      subtitle: "Search Google Places for it",
      icon: "location-outline",
      className: "bg-print border border-white/15",
    },
  ];
  return (
    <View>
      <Text variant="display" className="text-2xl leading-6 text-paper">
        Not on the wall yet
      </Text>
      <Text className="mt-1 text-sm text-paper/70">
        Nothing on Resident Advisor matches &ldquo;{query}&rdquo;. Make the first poster for it.
      </Text>
      <View className="mt-4 gap-2">
        <Text variant="display" className="text-sm text-paper/50">
          &ldquo;{query}&rdquo; is…
        </Text>
        {options.map((o) => (
          <Pressable
            key={o.type}
            onPress={() => onStart({ type: o.type, text: query })}
            className={`flex-row items-center gap-3 px-3 py-3 active:opacity-80 ${o.className}`}
          >
            <Icon name={o.icon} size={20} className="text-paper" />
            <View className="flex-1">
              <Text variant="display" className="text-xl leading-5 text-paper">
                {o.title}
              </Text>
              <Text className="text-xs text-paper/75">{o.subtitle}</Text>
            </View>
            <Icon name="chevron-forward" size={18} className="text-paper" />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// Out right now: check in at the venue, so your review of tonight there shows
// as verified whenever you post it. Location is read only on tapping (a fresh
// precise fix), sent to find the clubs and bars around you (saved venues and
// Google Places), and not kept. You always pick which one you're at.
// What to tell someone whose check-in the server turned down, by error code.
const CHECK_IN_ERRORS: Record<string, string> = {
  TOO_FAR: "You don't seem to be there. Try again once you're inside.",
  IMPRECISE_LOCATION: "Your location is too rough to check in. Turn on precise location and try again.",
};

// What to tell someone whose location couldn't be read, by reason.
const LOCATE_ERRORS: Record<PreciseFixError, string> = {
  denied: "Allow Beatboxd to use your location (in Settings) to check in.",
  services_off: "Location is turned off on your phone. Turn it on to check in.",
  unavailable: "Couldn't pin down where you are. Turning on Wi-Fi helps indoors, even without joining a network.",
};

// A nearby venue is a saved one (id) or a Google place not on Beatboxd yet.
function checkInPlace(venue: NearbyVenue): CheckInPlace {
  return venue.id ? { venueId: venue.id } : { placeId: venue.placeId ?? "" };
}

// Not about a night: posting a track you love or have had on repeat, to
// your profile and your followers' feeds. Signed out, it asks for an
// account first.
function TrackPostStrip() {
  const { isSignedIn } = useCurrentUser();
  const promptSignIn = usePromptSignIn();
  const [sheet, setSheet] = useState(false);
  const [posted, setPosted] = useState(false);
  const open = () =>
    isSignedIn
      ? setSheet(true)
      : promptSignIn({ trigger: "log_track", title: "Post what's on repeat", message: "Make an account to post it." });
  return (
    <>
      <PressScale
        onPress={open}
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel={posted ? "Posted. Log another track" : "Not about a night? Log a track"}
        className="flex-row items-center gap-3 border-2 border-white/10 bg-ink/70 px-3 py-2.5"
      >
        <View className="h-8 w-8 items-center justify-center rounded-full bg-zine-red">
          <Icon name={posted ? "checkmark-circle" : "musical-notes"} size={16} className="text-paper" />
        </View>
        <View className="flex-1">
          <Text variant="display" className="text-lg leading-5 text-paper">
            {posted ? "Posted. Log another?" : "Not about a night? Log a track"}
          </Text>
          <Text className="text-xs leading-4 text-paper/60">
            {posted ? "It's on your profile and in your followers' feeds." : "Something you love or have on repeat."}
          </Text>
        </View>
        <Icon name="arrow-forward" size={18} className="text-paper/70" />
      </PressScale>
      {sheet && <TrackPostSheet onClose={() => setSheet(false)} onPosted={() => setPosted(true)} />}
    </>
  );
}

function CheckInStrip() {
  const api = useApi();
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState(false);
  const [choices, setChoices] = useState<{ fix: Omit<CheckInInput, keyof CheckInPlace>; venues: NearbyVenue[] }>();
  const [picked, setPicked] = useState<NearbyVenue>();
  const [message, setMessage] = useState<string>();

  const checkIn = useMutation({
    mutationFn: (input: CheckInInput) => unwrap(api.POST("/api/check-ins", { body: input })),
    onSuccess: ({ friendsHere }) => {
      track("checked_in", { friendsHere: friendsHere.length });
      success();
      setSheet(false);
      setChoices(undefined);
      setMessage(undefined);
      // A review of tonight already posted there now shows as verified.
      invalidateReviewLists(queryClient);
    },
    onError: (err) => {
      track("check_in_failed", { reason: err instanceof ApiError ? err.code : "unknown" });
      warn();
      setMessage((err instanceof ApiError && CHECK_IN_ERRORS[err.code]) || "Couldn't check in. Try again.");
    },
  });
  const locate = useMutation({
    mutationFn: async () => {
      const result = await getPreciseFix();
      if ("error" in result) return result;
      const { fix } = result;
      const { venues } = await unwrap(
        api.GET("/api/check-ins/nearby", {
          params: {
            query: {
              lat: fix.latitude,
              lng: fix.longitude,
            },
          },
        }),
      );
      return {
        fix: { latitude: fix.latitude, longitude: fix.longitude, accuracyM: fix.accuracy },
        venues,
      };
    },
    onSuccess: (found) => {
      if ("error" in found) {
        setMessage(LOCATE_ERRORS[found.error]);
      } else if (!found.venues.length) {
        setMessage("Couldn't find a club or bar right where you are.");
      } else {
        setChoices(found);
        // The closest is most likely it; still yours to change.
        setPicked(found.venues[0]);
      }
    },
    onError: () => {
      track("check_in_failed", { reason: "locating" });
      setMessage("Couldn't find where you are. Try again.");
    },
  });
  // Reads a fresh fix each time: where you were an hour ago isn't where
  // you are now.
  const findNearby = () => {
    setMessage(undefined);
    setChoices(undefined);
    setPicked(undefined);
    locate.mutate();
  };
  const open = () => {
    setSheet(true);
    findNearby();
  };

  if (checkIn.data) {
    const friends = checkIn.data.friendsHere;
    return (
      <View className="flex-row items-center gap-3 border-2 border-primary bg-ink px-3 py-3">
        <Icon name="checkmark-circle" size={22} className="text-primary" />
        <View className="flex-1">
          <Text variant="display" className="text-xl leading-5 text-paper">
            Checked in at {checkIn.data.venue.name}
          </Text>
          {/* Friends (mutual follows) who checked in there tonight; you've
              each been told the other's here. */}
          {!!friends.length && (
            <Text variant="display" className="text-lg leading-5 text-paper">
              {friends.map((u) => `@${u.username}`).join(", ")} {friends.length === 1 ? "is" : "are"} here too
            </Text>
          )}
          <Text className="text-xs text-paper/70">Log tonight any time and it&apos;ll show as verified.</Text>
        </View>
      </View>
    );
  }
  return (
    <>
      <PressScale
        onPress={open}
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel="Out right now? Check in"
        className="flex-row items-center gap-3 border-2 border-primary/60 bg-ink/70 px-3 py-2.5"
      >
        <View className="h-8 w-8 items-center justify-center rounded-full bg-primary">
          <Icon name="location-sharp" size={16} className="text-paper" />
        </View>
        <View className="flex-1">
          <Text variant="display" className="text-lg leading-5 text-paper">
            Out right now? Check in
          </Text>
          <Text className="text-xs leading-4 text-paper/60">Your log of tonight shows as verified.</Text>
        </View>
        <Icon name="arrow-forward" size={18} className="text-primary" />
      </PressScale>
      {sheet && (
        <Sheet title="Where are you?" onClose={() => setSheet(false)}>
          <View className="gap-3 px-4 pb-2 pt-3">
            {locate.isPending ? (
              <>
                <Text variant="label" size="sm" className="text-paper/60">
                  Finding clubs and bars around you…
                </Text>
                <View className="-mx-4">
                  {[0, 1, 2].map((i) => (
                    <SheetSkeletonRow key={i} />
                  ))}
                </View>
              </>
            ) : choices ? (
              <>
                <Text variant="label" size="sm" className="text-paper/60">
                  Pick the one you&apos;re at
                </Text>
                <View className="gap-2">
                  {choices.venues.map((venue) => {
                    const selected = picked === venue;
                    return (
                      <Pressable
                        key={venue.id ?? venue.placeId}
                        onPress={() => {
                          select();
                          setPicked(venue);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        className={`flex-row items-center gap-3 border-2 px-3 py-2.5 active:opacity-80 ${
                          selected ? "border-primary bg-primary/15" : "border-white/10 bg-ink/40"
                        }`}
                      >
                        <View
                          className={`h-5 w-5 items-center justify-center rounded-full border-2 ${
                            selected ? "border-primary bg-primary" : "border-paper/40"
                          }`}
                        >
                          {selected && <View className="h-2 w-2 rounded-full bg-paper" />}
                        </View>
                        <View className="flex-1">
                          <Text numberOfLines={1} variant="display" className="text-lg leading-5 text-paper">
                            {venue.name}
                          </Text>
                          {!!venue.city && (
                            <Text variant="label" size="xs" className="text-paper/55">
                              {venue.city}
                            </Text>
                          )}
                        </View>
                        <Text variant="label" size="xs" className="text-paper/60">
                          {venue.distanceM}m
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {!!message && <Text className="text-sm text-paper/75">{message}</Text>}
                <Button
                  disabled={!picked || checkIn.isPending}
                  onPress={() => picked && checkIn.mutate({ ...choices.fix, ...checkInPlace(picked) })}
                  className="mt-1 py-3.5"
                >
                  {checkIn.isPending ? (
                    <ActivityIndicator size="small" color={colors.paper} />
                  ) : (
                    <Text variant="display" numberOfLines={1} className="px-3 text-xl text-paper">
                      {picked ? `Check in at ${picked.name}` : "Check in"}
                    </Text>
                  )}
                </Button>
                <Pressable onPress={findNearby} hitSlop={8} className="self-center py-1 active:opacity-60">
                  <Text variant="label" size="sm" className="text-paper/55 underline">
                    Not here? Look again
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text className="text-sm text-paper/75">{message ?? "Couldn't find where you are."}</Text>
                <Button onPress={findNearby} className="py-3">
                  <Text variant="display" className="text-xl text-paper">
                    Try again
                  </Text>
                </Button>
              </>
            )}
          </View>
        </Sheet>
      )}
    </>
  );
}

// The log tab opens here: one box over the nights listed on Resident
// Advisor near you lately (most logs are about last night), and parties
// already on Beatboxd. Picking an RA night fills the poster from it; a blank
// poster is always one tap away.
export function FindTheNight({
  drafts,
  matchingId,
  onPickRA,
  onPickEvent,
  onStartBlank,
}: {
  // Shown above the search until something's typed: the nights you
  // started and haven't posted.
  drafts?: ReactNode;
  matchingId?: string;
  onPickRA: (event: RAEvent) => void;
  onPickEvent: (event: EventSummary) => void;
  onStartBlank: (seed?: BlankSeed) => void;
}) {
  const api = useApi();
  const { isSignedIn } = useCurrentUser();
  const contentStyle = usePageContentStyle();
  const [value, setValue] = useState("");
  // A city picked by hand; unset = where you are now, as the server finds it
  // (or, without location, the city of your latest log).
  const [area, setArea] = useState<RAArea>();
  const [rangeIndex, setRangeIndex] = useState(0);
  const [areaSheet, setAreaSheet] = useState(false);
  const query = value.trim();
  const range = RANGES[rangeIndex];
  // Counted back from the night going on now, so after midnight the night
  // you're still out on is "Tonight" and tomorrow's listings stay out.
  const tonight = startOfTonight();
  const to = toDateInputValue(tonight);
  const from = toDateInputValue(addDays(tonight, -(range.days - 1)));

  const { where, locating } = useRAWhere(area);

  const { data, isLoading, isError } = useQuery({
    queryKey: queryKeys.ra.events(where, from, to),
    queryFn: () => unwrap(api.GET("/api/ra/events", { params: { query: { ...where, from, to } } })),
    // Wait for a location before falling back to your latest log's city.
    enabled: !!area || !locating,
    placeholderData: keepPreviousData,
    retry: 1,
  });
  const debounced = useDebouncedValue(query, 200);
  const { data: parties } = useEventSearch(debounced);
  const shownArea = area ?? data?.area ?? undefined;

  const events = (data?.events ?? []).filter((e) => !query || raEventMatchesQuery(e, query));
  // Newest night first; within a night, RA's most-attended order.
  const days = [...new Set(events.map((e) => e.date))].sort().reverse();
  const matchingParties = query ? (parties ?? []).slice(0, 3) : [];
  const nothingFound = !!query && !isLoading && !events.length && !matchingParties.length;

  return (
    <>
      <KeyboardScrollView contentContainerStyle={contentStyle}>
        <View className="mt-2" />
        {!query && !!drafts && (
          <>
            {drafts}
            <View className="mt-6" />
          </>
        )}
        <FieldLabel>Who, where, or what party?</FieldLabel>
        <TextField
          icon="search"
          placeholder="DJ, venue or party name"
          value={value}
          onChangeText={setValue}
          autoCorrect={false}
          className="mt-2"
          trailing={
            !!value && (
              <Pressable onPress={() => setValue("")} hitSlop={8} accessibilityLabel="Clear search">
                <Icon name="close" size={18} className="text-paper/70" />
              </Pressable>
            )
          }
        />
        <View className="mt-3 flex-row flex-wrap gap-2">
          <FilterChip
            icon="location-outline"
            label={shownArea?.name ? `Near ${shownArea.name}` : locating && !area ? "Finding you…" : "Pick your city"}
            onPress={() => setAreaSheet(true)}
          />
          <FilterChip
            icon="calendar-outline"
            label={range.label}
            onPress={() => setRangeIndex((i) => (i + 1) % RANGES.length)}
          />
        </View>
        {/* Checking in needs an account (it's kept against it). */}
        {!query && isSignedIn && (
          <>
            <View className="mt-4" />
            <CheckInStrip />
          </>
        )}
        {!query && (
          <>
            <View className="mt-2" />
            <TrackPostStrip />
          </>
        )}

        {(isLoading || (locating && !area)) && (
          <View className="mt-4 gap-3">
            {[0, 1, 2].map((i) => (
              <EventRowSkeleton key={i} />
            ))}
          </View>
        )}
        {isError && !data && (
          <Text className="mt-4 text-paper/60">Couldn&apos;t reach Resident Advisor. Start a blank poster below.</Text>
        )}
        {!isLoading && !(locating && !area) && !shownArea && !query && (
          <PromptCard
            title="Where do you go out?"
            message="Pick your city to see the nights on Resident Advisor near you."
            onPress={() => setAreaSheet(true)}
            className="mt-4"
          />
        )}

        {days.map((day, dayIndex) => (
          <View key={day} className="mt-4 gap-2">
            <View className="flex-row items-end justify-between">
              <View className="flex-row items-end gap-2">
                <Text className="font-numeric text-2xl leading-7 text-primary">
                  {String(dayIndex + 1).padStart(2, "0")}
                </Text>
                <Text variant="display" className="text-xl leading-6 text-paper">
                  {nightLabel(day)}
                  {shownArea?.name ? ` near ${shownArea.name}` : ""}
                </Text>
              </View>
            </View>
            <View className="gap-3">
              {events
                .filter((e) => e.date === day)
                .map((event, i) => (
                  <RAEventRow
                    key={event.id}
                    event={event}
                    index={i}
                    loading={matchingId === event.id}
                    disabled={!!matchingId}
                    onPress={() => onPickRA(event)}
                  />
                ))}
            </View>
          </View>
        ))}

        {!!matchingParties.length && (
          <View className="mt-4 gap-2">
            <Text variant="display" className="text-sm text-paper/50">
              Parties on Beatboxd
            </Text>
            {matchingParties.map((event, i) => (
              <Pressable
                key={event.id}
                onPress={() => onPickEvent(event)}
                className="flex-row items-center gap-3 border border-white/10 bg-zine-panel/90 px-3 py-2 active:opacity-80"
              >
                <View
                  className={`h-8 w-8 items-center justify-center rounded-full ${i % 2 ? "bg-zine-red" : "bg-primary"}`}
                >
                  <Text className="font-numeric text-base leading-5 text-paper">{event.reviewCount}</Text>
                </View>
                <View className="flex-1">
                  <Text numberOfLines={1} variant="display" className="text-lg leading-5 text-paper">
                    {event.name}
                  </Text>
                  <Text className="text-xs text-paper/60">{nightsLogged(event.reviewCount)}</Text>
                </View>
                <View className="border border-paper/60 px-1">
                  <Text variant="display" className="text-xs leading-4 text-paper">
                    Beatboxd
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        {nothingFound ? (
          <>
            <View className="mt-4" />
            <NotOnTheWall query={query} onStart={onStartBlank} />
          </>
        ) : (
          <DashedButton
            label={query ? `Not here? Start a poster with “${query}”` : "Start a blank poster"}
            onPress={() => onStartBlank(query ? { type: "event", text: query } : undefined)}
            className="mt-4 py-3"
          />
        )}
        {!!data?.events.length && (
          <Text className="mt-6 text-right text-[10px] text-paper/40">Listings from Resident Advisor</Text>
        )}
      </KeyboardScrollView>
      {areaSheet && (
        <AreaSheet
          onPick={(picked) => {
            track("area_picked", { screen: "log" });
            setArea(picked);
            setAreaSheet(false);
          }}
          onClose={() => setAreaSheet(false)}
        />
      )}
    </>
  );
}
