import { Image, View } from "react-native";

import { HEADLINE_FONT, Text } from "./ui";

// The logo - the violet star stamp (assets/logo-mark.png, rendered by
// scripts/generate-icons.mjs) - beside "BeatBox'd" in glowing Anton
// (HEADLINE_FONT, left to its own line height so the tops of its capitals
// aren't cut off), until there's a lettered logo. `compact` is the smaller
// cut for the desktop navbar.
// Which face "BeatBox'd" is set in, to compare: "anton" or "jersey".
const WORDMARK_FONT: "anton" | "jersey" = "jersey";

export function BrandWordmark({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <View className={`flex-row items-center ${compact ? "gap-2" : "gap-3"} ${className}`}>
      <Image
        source={require("@/assets/logo-mark.png")}
        accessibilityIgnoresInvertColors
        style={{ width: compact ? 36 : 52, height: compact ? 36 : 52 }}
      />
      <Text
        className={`font-display text-paper ${compact ? "text-4xl" : "text-6xl"} ${
          WORDMARK_FONT === "jersey" ? (compact ? "leading-10" : "leading-[62px]") : ""
        }`}
        // The padding gives the glow room inside the text's own box (it's
        // cut off at the box's edges), and the negative margin takes that
        // room back out of the layout.
        style={{
          ...(WORDMARK_FONT === "anton" && { fontFamily: HEADLINE_FONT }),
          textShadowColor: "rgba(255,255,255,0.35)",
          textShadowRadius: 8,
          paddingVertical: 10,
          marginVertical: -10,
          // Anton's capitals sit high in their line; down a little to sit
          // level with the logo's middle.
          transform: [{ translateY: WORDMARK_FONT === "anton" ? (compact ? 2 : 3) : 0 }],
        }}
      >
        BeatBox&apos;d
      </Text>
    </View>
  );
}
