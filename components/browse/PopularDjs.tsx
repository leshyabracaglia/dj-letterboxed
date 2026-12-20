import { LinearGradient } from "expo-linear-gradient";
import { Link } from "expo-router";
import { Pressable, View } from "react-native";

import { Photo, Skeleton, Stamp, Text } from "@/components/ui";
import type { PopularDj } from "@/lib/api/types";
import { colors } from "@/lib/colors";
import { ROUTES } from "@/lib/routes";

// Browse's DJs tab with nothing typed: a chart of who people saw most, #1 as
// a flyer and the rest as record sleeves.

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
export function PopularDjFeature({ popular }: { popular: PopularDj }) {
  const { dj, recentCount } = popular;
  const [seen, where] = seenLines(popular);
  return (
    <Link href={ROUTES.DJ(dj.slug)} asChild>
      <Pressable className="h-60 active:opacity-90">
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
              {dj.genres?.length ? dj.genres.slice(0, 3).join(" · ") : "On the lineup at Front Left"}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

// The rest of the chart, two to a row like record sleeves in a crate.
export function CrateDj({ popular, rank }: { popular: PopularDj; rank: number }) {
  const { dj } = popular;
  const [seen, where] = seenLines(popular);
  return (
    <Link href={ROUTES.DJ(dj.slug)} asChild>
      <Pressable className="flex-1 gap-2 active:opacity-80" style={{ maxWidth: "50%" }}>
        <View className="aspect-square">
          <Photo uri={dj.imageUrl} />
          <View className="absolute left-2 top-2">
            <Stamp
              label={`#${rank}`}
              rim="POPULAR · FRONT LEFT · "
              size={44}
              backed
              accessibilityLabel={`Number ${rank}`}
            />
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

export function CrateSkeleton() {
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

export function CrateSeparator() {
  return <View className="h-5" />;
}
