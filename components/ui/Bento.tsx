import { LinearGradient } from "expo-linear-gradient";
import { useState, type ReactNode } from "react";
import { Image, View } from "react-native";

import { HEADLINE_FONT } from "./FitText";
import { Skeleton } from "./Skeleton";
import { PressScale } from "./PressScale";
import { Text } from "./Text";

export { bentoRows, type BentoKind, type BentoRow } from "./bentoRows";

// With no flyer, a printed one: a flat color with the name set huge in
// Anton, bleeding off the edge like a wheat-pasted poster.
const POSTER_COLORS = [
  { bg: "bg-zine-purple", text: "text-paper/25" },
  { bg: "bg-zine-red", text: "text-paper/20" },
  { bg: "bg-paper", text: "text-ink/20" },
];

/** A flyer filling its box, or, with none, `title` printed as a poster in
 * one of three colors picked by `index`. */
export function FlyerArt({
  uri,
  title,
  index,
  size,
}: {
  uri?: string | null;
  title: string;
  index: number;
  size: number;
}) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  if (uri) {
    return (
      <Image source={{ uri }} style={{ position: "absolute", width: "100%", height: "100%" }} resizeMode="cover" />
    );
  }
  const poster = POSTER_COLORS[index % POSTER_COLORS.length];
  // A word a line (a hyphenated name split after its hyphens), never broken
  // inside one: as big as fills the tile, at most `size`, with the longest
  // word still fitting across (Anton's capitals run about half an em wide).
  const words = title.toUpperCase().replace(/-/g, "- ").split(/\s+/).filter(Boolean);
  const longest = Math.max(1, ...words.map((w) => w.length));
  const fontSize = Math.min(size, (box.width - 4) / (longest * 0.5), box.height / (words.length * 1.15));
  return (
    <View
      className={`absolute inset-0 overflow-hidden ${poster.bg}`}
      onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {!!box.width &&
        words.map((word, i) => (
          <Text
            key={`${word}-${i}`}
            numberOfLines={1}
            className={poster.text}
            style={{ fontFamily: HEADLINE_FONT, fontSize, lineHeight: fontSize * 1.15, marginLeft: 2 }}
          >
            {word}
          </Text>
        ))}
    </View>
  );
}

/** A small printed tag on a tile: `ink` (a date over a flyer) or `primary`
 * (why it's here). */
export function BentoChip({ children, tone = "ink" }: { children: string; tone?: "ink" | "primary" }) {
  return (
    <View className={`self-start px-1.5 py-0.5 ${tone === "primary" ? "bg-primary" : "bg-ink"}`}>
      <Text variant="label" size="sm" numberOfLines={1} className="leading-4 text-paper">
        {children}
      </Text>
    </View>
  );
}

type TileProps = {
  // The flyer; without one, `title` is printed as a poster instead.
  image?: string | null;
  title: string;
  // Which poster color a flyer-less tile gets, so neighbors differ.
  index: number;
  onPress: () => void;
  accessibilityLabel?: string;
  children: ReactNode;
};

/** The big tile: the flyer full bleed, darkened toward the bottom, with
 * `topLeft`/`topRight` over its top corners and `children` along its foot. */
export function BentoHero({
  image,
  title,
  index,
  onPress,
  accessibilityLabel,
  topLeft,
  topRight,
  children,
}: TileProps & { topLeft?: ReactNode; topRight?: ReactNode }) {
  return (
    <PressScale
      onPress={onPress}
      scaleTo={0.985}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? title}
      className="h-[300px] overflow-hidden border border-white/10"
    >
      <FlyerArt uri={image} title={title} index={index} size={120} />
      <LinearGradient
        colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.92)"]}
        locations={[0.25, 0.85]}
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View className="flex-1 justify-between p-3">
        <View className="flex-row items-start justify-between gap-2">
          <View>{topLeft}</View>
          <View>{topRight}</View>
        </View>
        <View className="gap-1.5">{children}</View>
      </View>
    </PressScale>
  );
}

/** Two halves side by side; each `BentoHalf` takes an equal share. */
export function BentoPair({ children }: { children: ReactNode }) {
  return <View className="flex-row gap-3">{children}</View>;
}

/** Half a row: the flyer on top, `children` on a dark panel under it. */
export function BentoHalf({ image, title, index, onPress, accessibilityLabel, children }: TileProps) {
  return (
    <PressScale
      onPress={onPress}
      scaleTo={0.97}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? title}
      className="flex-1 border border-white/10 bg-zine-panel"
    >
      <View style={{ height: 150 }} className="overflow-hidden">
        <FlyerArt uri={image} title={title} index={index} size={64} />
      </View>
      <View className="gap-1 p-2">{children}</View>
    </PressScale>
  );
}

/** A full-width strip in violet: a square of the flyer, `children` beside it. */
export function BentoWide({ image, title, index, onPress, accessibilityLabel, children }: TileProps) {
  return (
    <PressScale
      onPress={onPress}
      scaleTo={0.985}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? title}
      className="flex-row items-center gap-3 bg-zine-purple p-3"
    >
      <View style={{ width: 64, height: 64 }} className="overflow-hidden">
        {/* Never a violet poster on the violet strip. */}
        <FlyerArt uri={image} title={title} index={(index % 2) + 1} size={30} />
      </View>
      <View className="flex-1 gap-0.5">{children}</View>
    </PressScale>
  );
}

/** A title on a half or wide tile, in Anton. */
export function BentoTitle({ children, size = 17, lines = 2 }: { children: string; size?: number; lines?: number }) {
  return (
    <Text
      numberOfLines={lines}
      className="uppercase text-paper"
      style={{ fontFamily: HEADLINE_FONT, fontSize: size, lineHeight: size * 1.25 }}
    >
      {children}
    </Text>
  );
}

/** Stands in for a bento while it loads: a hero, a pair and a strip, the
 * same sizes as the real tiles. */
export function BentoSkeleton() {
  return (
    <View className="gap-3">
      <View className="h-[300px] justify-end gap-2 border border-white/10 bg-zine-panel/60 p-3">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-10 w-4/5" />
        <Skeleton className="h-5 w-1/2" />
      </View>
      <BentoPair>
        {[0, 1].map((i) => (
          <View key={i} className="flex-1 border border-white/10 bg-zine-panel/60">
            <Skeleton className="h-[150px] w-full" />
            <View className="gap-1.5 p-2">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-5 w-11/12" />
              <Skeleton className="h-3 w-1/2" />
            </View>
          </View>
        ))}
      </BentoPair>
      <View className="flex-row items-center gap-3 bg-zine-purple/40 p-3">
        <Skeleton className="h-16 w-16" />
        <View className="flex-1 gap-1.5">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-5 w-3/4" />
        </View>
      </View>
    </View>
  );
}
