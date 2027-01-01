import { memo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { HEADLINE_FONT, headlineWidth, Icon, Text } from "@/components/ui";
import { colors } from "@/lib/colors";
import { stampDate, type Visit, visitCity } from "@/lib/passport";
import { fitLines, inkFlecks, ringPoints, roughOutline, seededRandom } from "@/lib/stampInk";

// The stamps a passport takes turns through: a border seal with the club
// and city round its rim, a visa box, and an octagon, in white or violet.
const STAMPS = [
  { shape: "round", ink: colors.accent, tilt: -7 },
  { shape: "box", ink: colors.paper, tilt: 4 },
  { shape: "octagon", ink: colors.accent, tilt: 6 },
  { shape: "round", ink: colors.paper, tilt: 5 },
  { shape: "box", ink: colors.accent, tilt: -4 },
] as const;

// A visa box's height for its width.
const BOX_RATIO = 0.76;
// A line of the headline face's height, and a mono letter's width, in ems.
const HEADLINE_LINE = 1.2;
const MONO_WIDTH = 0.6;
// About how many letters go round a seal's rim.
const RIM_LETTERS = 44;

// The club and city, repeated to run the whole way round the rim.
function Rim({ text, size, ink }: { text: string; size: number; ink: string }) {
  const letters = text.repeat(Math.max(1, Math.round(RIM_LETTERS / text.length))).split("");
  const fontSize = Math.min(size * 0.075, (size * 2.5) / letters.length / MONO_WIDTH);
  // Each letter sits at the top of its own full-size, turned layer, as on
  // the ui Stamp.
  return letters.map((letter, i) => (
    <View
      key={i}
      className="absolute inset-0 items-center"
      style={{ transform: [{ rotate: `${(360 / letters.length) * i}deg` }] }}
    >
      <Text
        allowFontScaling={false}
        className="font-mono font-bold"
        style={{ color: ink, fontSize, lineHeight: fontSize * 1.2, marginTop: size * 0.083 - fontSize * 0.6 }}
      >
        {letter}
      </Text>
    </View>
  ));
}

/** A club's stamp in the full passport, as if pressed on by hand: a rough
 * outline, its name, its city, the date of the first visit, and flecks where
 * the ink didn't take. `index` is its place in the passport, oldest first,
 * so a stamp keeps its look as new ones land. */
export const ClubStamp = memo(function ClubStamp({
  stamp,
  index,
  size,
}: {
  stamp: Visit;
  index: number;
  size: number;
}) {
  const { shape, ink, tilt } = STAMPS[index % STAMPS.length];
  const random = seededRandom(index);
  const width = size;
  const height = shape === "box" ? size * BOX_RATIO : size;
  const city = visitCity(stamp)?.toUpperCase();
  const name = stamp.name.toUpperCase();

  const thick = size * 0.028;
  const thin = size * 0.012;
  const outline = (inset: number) => {
    const points =
      shape === "box"
        ? ([
            [inset, inset],
            [width - inset, inset],
            [width - inset, height - inset],
            [inset, height - inset],
          ] as const)
        : ringPoints(size / 2, size / 2 - inset, shape === "octagon" ? 8 : 72);
    return roughOutline(points, size * 0.05, size * 0.004, random);
  };
  const innerInset = size * (shape === "round" ? 0.155 : 0.065);

  const nameBox = {
    round: { width: size * 0.58, height: size * 0.33 },
    octagon: { width: size * 0.76, height: size * 0.38 },
    box: { width: size * 0.8, height: size * 0.29 },
  }[shape];
  const { lines, size: nameSize } = fitLines(name, nameBox, headlineWidth, HEADLINE_LINE, size * 0.24);

  const print = (text: string, room: number) => (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      className="font-mono font-bold"
      style={{
        color: ink,
        fontSize: Math.min(size * 0.075, room / (text.length * MONO_WIDTH)),
        lineHeight: size * 0.1,
      }}
    >
      {text}
    </Text>
  );
  // The ruled line between the name and what's printed above and below it.
  const rule = shape !== "round" && (
    <View
      style={{ width: shape === "box" ? width - 2 * innerInset : size * 0.6, height: thin, backgroundColor: ink }}
    />
  );

  return (
    <View pointerEvents="none" style={{ width, height, opacity: 0.94, transform: [{ rotate: `${tilt}deg` }] }}>
      <Svg width={width} height={height} style={{ position: "absolute" }}>
        <Path d={outline(thick / 2 + 1)} stroke={ink} strokeWidth={thick} fill="none" />
        <Path d={outline(innerInset)} stroke={ink} strokeWidth={thin} fill="none" />
      </Svg>
      {shape === "round" && <Rim text={`${[name, city].filter(Boolean).join(" · ")} · `} size={size} ink={ink} />}
      <View className="flex-1 items-center justify-center" style={{ gap: size * 0.025 }}>
        {shape === "round" ? (
          <Icon name="star" size={size * 0.09} color={ink} />
        ) : (
          print(city ?? "FRONT LEFT", size * (shape === "box" ? 0.8 : 0.5))
        )}
        {rule}
        <View className="items-center">
          {lines.map((line, i) => (
            <Text
              key={i}
              allowFontScaling={false}
              numberOfLines={1}
              className="font-display"
              style={{ color: ink, fontFamily: HEADLINE_FONT, fontSize: nameSize }}
            >
              {line}
            </Text>
          ))}
        </View>
        {rule}
        {print(stampDate(stamp.firstVisitAt), size * 0.5)}
      </View>
      {/* The page showing through, over the ink. */}
      <Svg width={width} height={height} style={{ position: "absolute" }}>
        <Path d={inkFlecks(width, height, 90, size * 0.016, random)} fill={colors.zine.panel} />
      </Svg>
    </View>
  );
});
