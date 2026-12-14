import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, View } from "react-native";

import { SearchField, SheetRow, SheetSkeletonRow } from "@/components/log/fields";
import {
  HEADLINE_FONT,
  Icon,
  type IconName,
  KEYBOARD_DISMISS_PROPS,
  paperAt,
  Sheet,
  Skeleton,
  Text,
} from "@/components/ui";
import { useApi, unwrap } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { RAArea, RAEvent } from "@/lib/api/types";
import { withTimeout } from "@/lib/async";
import { colors } from "@/lib/colors";
import { getCurrentPlace } from "@/lib/location";
import { useDebouncedValue } from "@/lib/useDebouncedValue";

// Resident Advisor listings, shared by the log tab's search (nights just
// gone) and Discover (nights coming up).

// How long to wait on the location prompt and a fix before falling back to
// the city of your latest log.
const LOCATE_TIMEOUT_MS = 10_000;

// The area params for an RA listing: the area picked by hand, else where
// you are now, each time the screen is opened (a fix from the last ten
// minutes is reused). The OS asks for permission the first time; saying no
// - or a prompt left unanswered, or no fix within a few seconds - leaves
// it empty, and the server falls back to your latest log's city.
export function useRAWhere(area: RAArea | undefined) {
  const queryClient = useQueryClient();
  const { data: here, isPending: locating } = useQuery({
    queryKey: queryKeys.location(),
    queryFn: () => withTimeout(getCurrentPlace(), LOCATE_TIMEOUT_MS).catch(() => null),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  useFocusEffect(
    useCallback(() => {
      queryClient.refetchQueries({ queryKey: queryKeys.location(), stale: true });
    }, [queryClient]),
  );
  // The device names the city where it can; on web the server geocodes the
  // coordinates, rounded to 2 decimals (about 1km) since only the city is
  // needed - App Store privacy counts 3+ decimals as precise location.
  const where = area
    ? { areaId: area.id }
    : here
      ? here.city || here.region
        ? { city: here.city, region: here.region }
        : { lat: Number(here.latitude.toFixed(2)), lng: Number(here.longitude.toFixed(2)) }
      : {};
  return { where, locating: locating && !area };
}

// Pick an RA area (city or region) to list nights from.
export function AreaSheet({ onPick, onClose }: { onPick: (area: RAArea) => void; onClose: () => void }) {
  const api = useApi();
  const [value, setValue] = useState("");
  const query = useDebouncedValue(value.trim(), 250);
  const { data, isFetching } = useQuery({
    queryKey: queryKeys.ra.areas(query),
    queryFn: () => unwrap(api.GET("/api/ra/areas", { params: { query: { q: query } } })),
    enabled: query.length > 1,
    retry: false,
  });
  const areas = query.length > 1 ? (data ?? []) : [];
  return (
    <Sheet title="Where are you?" onClose={onClose}>
      <SearchField value={value} onChangeText={setValue} placeholder="Berlin, New York, London…" />
      <ScrollView className="mt-3 shrink" {...KEYBOARD_DISMISS_PROPS}>
        {isFetching && !areas.length && <SheetSkeletonRow />}
        {areas.map((area) => (
          <SheetRow
            key={area.id}
            left={<Icon name="location" size={20} className="text-primary-dark" />}
            title={area.name}
            subtitle={area.country}
            onPress={() => onPick(area)}
          />
        ))}
        {!isFetching && query.length > 1 && !areas.length && (
          <Text className="px-4 py-3 text-paper/60">No Resident Advisor area matches &ldquo;{query}&rdquo;</Text>
        )}
      </ScrollView>
    </Sheet>
  );
}

// A small square chip under the search box ("NEAR BROOKLYN").
export function FilterChip({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-1.5 border-2 border-paper/70 px-2 py-1 active:opacity-70"
    >
      <Icon name={icon} size={12} className="text-paper" />
      <Text variant="display" className="text-base leading-5 text-paper">
        {label}
      </Text>
    </Pressable>
  );
}

// Stands in for an RA night's row while they load: flyer, title, lineup.
export function EventRowSkeleton() {
  return (
    <View className="flex-row gap-3 border border-white/10 bg-zine-panel/60 p-2">
      <Skeleton className="h-[72px] w-14" />
      <View className="flex-1 gap-1.5 pt-0.5">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="mt-1 h-4 w-8" />
      </View>
    </View>
  );
}

// RA's mark on a night: a little square stamp, inked slightly crooked.
function RAStamp() {
  return (
    <View style={{ transform: [{ rotate: "-6deg" }] }} className="border-2 border-paper/80 px-[3px]">
      <Text variant="display" className="text-[11px] leading-[13px] text-paper">
        RA
      </Text>
    </View>
  );
}

// Whether the venue is in your passport: a ringed stamp and how many nights
// you've been if you have, a dashed ring (an empty stamp slot) if it'd be a
// new club.
function PassportMark({ visits }: { visits: number }) {
  return (
    <View className="flex-row items-center gap-1">
      <View
        className={`h-2.5 w-2.5 rounded-full border-[1.5px] ${visits ? "border-paper" : "border-dashed border-paper/50"}`}
      />
      <Text variant="label" className={`text-[9px] ${visits ? "text-paper" : "text-paper/50"}`}>
        {visits > 1 ? `In your passport · ${visits} nights` : visits ? "In your passport" : "New club"}
      </Text>
    </View>
  );
}

// A night from RA as a row: its flyer (or a little ringed poster), name,
// venue, lineup, and how many people said they were going. Discover adds
// why it fits you as violet strips, picks out the DJs you've seen
// (`seenArtists`, listed first) and marks whether the club is in your
// passport (`venueVisits`; left out when there's no history to go on).
export function RAEventRow({
  event,
  index,
  loading = false,
  disabled = false,
  reasons,
  seenArtists = [],
  venueVisits,
  onPress,
}: {
  event: RAEvent;
  index: number;
  loading?: boolean;
  disabled?: boolean;
  reasons?: string[];
  seenArtists?: string[];
  venueVisits?: number;
  onPress: () => void;
}) {
  const paper = paperAt(index);
  const seen = new Set(seenArtists);
  // The DJs you've seen lead, so a one-line lineup never cuts them off.
  const lineup = [...event.artists.filter((a) => seen.has(a.name)), ...event.artists.filter((a) => !seen.has(a.name))];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className="flex-row gap-3 border border-white/10 bg-zine-panel/90 p-2 active:opacity-80"
    >
      {event.flyerUrl ? (
        <Image source={{ uri: event.flyerUrl }} style={{ width: 56, height: 72 }} resizeMode="cover" />
      ) : (
        <View
          style={{ width: 56, height: 72 }}
          className={`items-center justify-center ${paper.light ? "bg-zine-purple" : "bg-zine-red"}`}
        >
          <View className="h-8 w-8 rounded-full border-2 border-paper/70 bg-ink" />
        </View>
      )}
      <View className="flex-1">
        {/* The title in Anton like a stub's (left to its own line height, or
            iOS cuts its tops off), the venue printed under it. */}
        <Text
          numberOfLines={2}
          variant="display"
          className="text-[19px] text-paper"
          style={{ fontFamily: HEADLINE_FONT }}
        >
          {event.title}
        </Text>
        <Text numberOfLines={1} variant="label" className="mt-0.5 text-[10px] text-paper/60">
          {[event.venue.name, event.venue.area].filter(Boolean).join(" · ")}
        </Text>
        {!!lineup.length && (
          <Text numberOfLines={1} variant="display" className="mt-0.5 text-sm leading-4 text-paper/50">
            {lineup.map((a, i) => (
              <Text
                key={`${a.name}-${i}`}
                variant="display"
                className={`text-sm leading-4 ${seen.has(a.name) ? "text-primary-dark" : seen.size ? "text-paper/45" : "text-paper/75"}`}
              >
                {i ? " · " : ""}
                {a.name}
              </Text>
            ))}
          </Text>
        )}
        {reasons?.map((reason) => (
          <View key={reason} className="mt-1.5 self-start bg-primary px-1.5 py-0.5">
            <Text variant="label" numberOfLines={1} className="text-[9px] leading-3 text-paper">
              {reason}
            </Text>
          </View>
        ))}
        <View className="mt-2 flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <RAStamp />
          {!!event.attending && (
            <Text variant="label" className="text-[9px] text-paper/60">
              {event.attending.toLocaleString()} going
            </Text>
          )}
          {venueVisits !== undefined && <PassportMark visits={venueVisits} />}
        </View>
      </View>
      <View className="justify-center pr-1">
        {loading ? (
          <ActivityIndicator size="small" color={colors.paper} />
        ) : (
          <Icon name="chevron-forward" size={18} className="text-paper/60" />
        )}
      </View>
    </Pressable>
  );
}
