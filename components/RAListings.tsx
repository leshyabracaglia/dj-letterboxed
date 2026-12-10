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

// A night from RA as a row: its flyer (or a little ringed poster), name,
// venue, lineup, and how many people said they were going. Discover adds
// the reasons it fits you under the lineup.
export function RAEventRow({
  event,
  index,
  loading = false,
  disabled = false,
  reasons,
  onPress,
}: {
  event: RAEvent;
  index: number;
  loading?: boolean;
  disabled?: boolean;
  reasons?: string[];
  onPress: () => void;
}) {
  const paper = paperAt(index);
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
        {!!event.artists.length && (
          <Text numberOfLines={1} variant="display" className="mt-0.5 text-sm leading-4 text-primary-dark">
            {event.artists.map((a) => a.name).join(" · ")}
          </Text>
        )}
        {reasons?.map((reason) => (
          <View key={reason} className="mt-1 flex-row items-center gap-1">
            <Icon name="star" size={11} className="text-paper" />
            <Text numberOfLines={1} className="flex-1 text-xs text-paper">
              {reason}
            </Text>
          </View>
        ))}
        <View className="mt-1 flex-row items-center gap-2">
          <View className="border border-paper/60 px-1">
            <Text variant="display" className="text-xs leading-4 text-paper">
              RA
            </Text>
          </View>
          {!!event.attending && <Text className="text-xs text-paper/60">{event.attending.toLocaleString()} going</Text>}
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
