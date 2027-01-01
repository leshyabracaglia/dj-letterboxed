import { useState } from "react";
import { View } from "react-native";

import { Text } from "./Text";

/** The big titles' face (a night's name on its stub, an event's title, the
 * logo wordmark): Anton, with its line box trimmed to its capitals
 * (scripts/trim-anton.mjs). Everything else in display type is Jersey 10. */
export const HEADLINE_FONT = "Anton_400Regular";

// Uppercase advance widths, in ems (measured from each font): M and W, the
// narrow letters, and the rest. Used to estimate a word's width without
// rendering it, which works the same on native and web.
const WIDTHS = {
  jersey: { wide: 0.59, narrow: 0.2, other: 0.43 },
  anton: { wide: 0.68, narrow: 0.25, other: 0.5 },
};
const WIDE = /[MW]/;
const NARROW = /[I1.,'·:;!| ]/;
function emWidth(word: string, widths: (typeof WIDTHS)[keyof typeof WIDTHS]): number {
  let w = 0;
  for (const ch of word.toUpperCase())
    w += WIDE.test(ch) ? widths.wide : NARROW.test(ch) ? widths.narrow : widths.other;
  return w;
}

/** About how wide a line set in the headline face is, in ems. */
export function headlineWidth(text: string): number {
  return emWidth(text, WIDTHS.anton);
}

/** A big uppercase display heading that keeps its size, unless its longest
 * single word wouldn't fit on one line at that size (a long one-word DJ
 * name) - then it steps down just enough for that word to fit, instead of
 * breaking it mid-word. Multi-word names still wrap normally at full size.
 * `className` sets color/margins; size comes from `fontSize`.
 * `lastWordClassName` sets the last of several words apart (a poster title's
 * red last line). `headline` sets it in Anton (HEADLINE_FONT) instead of
 * Jersey 10. */
export function FitText({
  children,
  fontSize,
  minFontSize = fontSize * 0.5,
  numberOfLines,
  className = "",
  lastWordClassName,
  headline = false,
}: {
  children: string;
  fontSize: number;
  minFontSize?: number;
  numberOfLines?: number;
  className?: string;
  lastWordClassName?: string;
  headline?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const widths = headline ? WIDTHS.anton : WIDTHS.jersey;
  const longest = Math.max(...children.split(/\s+/).map((word) => emWidth(word, widths)), 0.01);
  // 4% slack for rounding and the font's side bearings.
  const fitting = width ? Math.min(fontSize, (width * 0.96) / longest) : fontSize;
  const size = Math.max(minFontSize, Math.floor(fitting));
  const words = children.trim().split(/\s+/);
  const lastWord = lastWordClassName && words.length > 1 ? words.pop() : undefined;

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Text
        variant="display"
        className={className}
        // Anton is left to its own line height: a tighter one cuts the tops
        // of its capitals off on iOS.
        style={
          headline
            ? { fontFamily: HEADLINE_FONT, fontSize: size }
            : { fontSize: size, lineHeight: Math.round(size * 0.94) }
        }
        numberOfLines={numberOfLines}
      >
        {lastWord ? (
          <>
            {words.join(" ")}{" "}
            <Text
              className={`font-display ${lastWordClassName}`}
              style={headline ? { fontFamily: HEADLINE_FONT } : undefined}
            >
              {lastWord}
            </Text>
          </>
        ) : (
          children
        )}
      </Text>
    </View>
  );
}
