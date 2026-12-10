import { View } from "react-native";

import { Icon } from "./Icon";
import { Text } from "./Text";
import { colors } from "@/lib/colors";

// About how many glyphs fit evenly around the rim at the rim's type size.
const RIM_GLYPHS = 40;
const DEFAULT_RIM = "BEATBOXD · ";

/** The rim text, repeated to run the whole way round. */
function rimText(rim: string): string {
  return rim.repeat(Math.max(1, Math.round(RIM_GLYPHS / rim.length)));
}

/** A rubber-stamp seal in violet ink: `label` (one line, or a few) in the
 * middle, or with `star` the logo's star, and `rim` set around its edge.
 * `labelScale` shrinks (or grows) the label from the size that fills the
 * inner ring. */
export function Stamp({
  label = [],
  star = false,
  rim = DEFAULT_RIM,
  size = 72,
  color = "red",
  rotate = -8,
  labelScale = 1,
  backed = false,
  accessibilityLabel,
}: {
  label?: string | string[];
  // A white star in the middle instead of a label.
  star?: boolean;
  rim?: string;
  size?: number;
  color?: "red" | "purple";
  rotate?: number;
  labelScale?: number;
  // Stamped on white, for one over a photo, where the ink alone is lost.
  backed?: boolean;
  accessibilityLabel: string;
}) {
  const ring = colors.stamp[color];
  const chars = rimText(rim.toUpperCase()).split("");
  // A long rim (a club's name and city) sets its glyphs a little smaller so
  // they still fit the whole way round.
  const charSize = Math.max(5, size * 0.115 * Math.min(1, RIM_GLYPHS / chars.length));
  const inset = size * 0.2;
  const lines = typeof label === "string" ? [label] : label;
  const longest = Math.max(1, ...lines.map((line) => line.length));
  // Big for a number, shrinking to keep a word or a few lines inside the
  // inner ring (Jersey 10 runs about half an em wide).
  const fontSize = labelScale * Math.min(size * 0.4, (size * 0.56) / (longest * 0.5), (size * 0.5) / lines.length);

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: Math.max(1.5, size * 0.025),
        borderColor: ring,
        backgroundColor: backed ? colors.paper : colors.stamp.wash,
        transform: [{ rotate: `${rotate}deg` }],
      }}
    >
      {/* Each glyph sits at the top of its own full-size, rotated layer,
          which walks the text around the rim without needing SVG paths. */}
      {chars.map((char, i) => (
        <View
          key={i}
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            alignItems: "center",
            transform: [{ rotate: `${(360 / chars.length) * i}deg` }],
          }}
        >
          <Text
            className="font-display"
            style={{ color: ring, fontSize: charSize, lineHeight: charSize * 1.1, marginTop: size * 0.03 }}
          >
            {char}
          </Text>
        </View>
      ))}
      <View
        style={{
          position: "absolute",
          top: inset,
          left: inset,
          right: inset,
          bottom: inset,
          borderRadius: size,
          borderWidth: Math.max(1, size * 0.015),
          borderColor: ring,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {star && <Icon name="star" size={size * 0.32} className="text-primary" />}
        {!star &&
          lines.map((line, i) => (
            <Text
              key={i}
              className="font-display uppercase"
              // Jersey 10's capitals fill about half its line, so stacked
              // lines (DEC over 8) are pulled together; the line height
              // itself stays, or iOS cuts their tops off.
              style={{ color: ring, fontSize, lineHeight: fontSize * 1.05, marginTop: i ? -fontSize * 0.3 : 2 }}
              numberOfLines={1}
            >
              {line}
            </Text>
          ))}
      </View>
    </View>
  );
}

/** An empty spot on a passport page where a stamp will go: a dashed ring
 * with what it's for ("Club") in the middle. `highlight` rings it in violet
 * (the one that's yours to fill next). */
export function StampSlot({
  label,
  size = 48,
  highlight = false,
}: {
  label: string;
  size?: number;
  highlight?: boolean;
}) {
  return (
    <View
      className={`items-center justify-center rounded-full border-2 border-dashed ${
        highlight ? "border-primary" : "border-paper/25"
      }`}
      style={{ width: size, height: size }}
    >
      <Text
        variant="display"
        className={highlight ? "text-zine-red-ink" : "text-paper/45"}
        style={{ fontSize: size * 0.26 }}
      >
        {label}
      </Text>
    </View>
  );
}
