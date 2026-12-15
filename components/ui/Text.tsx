import { Text as RNText, type TextProps } from "react-native";

// Google Fonts ships each weight as its own named font file rather than a
// single family RN can pick a weight from, so `font-bold`/`font-semibold`
// className would otherwise silently fall back to Roboto_400Regular's cut on
// native. Map them to the loaded weight explicitly; `font-display`,
// `font-numeric` and `font-hand` opt out entirely since Jersey 10 and
// Permanent Marker each only ship one weight, and `font-mono` picks JetBrains Mono's
// regular or bold cut.
const FONT_BY_WEIGHT_CLASS: Record<string, string> = {
  "font-medium": "Roboto_500Medium",
  "font-semibold": "Roboto_500Medium",
  "font-bold": "Roboto_700Bold",
  "font-extrabold": "Roboto_700Bold",
};

function resolveFontFamily(className: string): string | undefined {
  const classes = className.split(/\s+/);
  if (classes.includes("font-mono")) {
    return classes.includes("font-bold") ? "JetBrainsMono_700Bold" : "JetBrainsMono_400Regular";
  }
  if (["font-display", "font-numeric", "font-hand"].some((cls) => classes.includes(cls))) return undefined;
  const weightClass = classes.find((cls) => cls in FONT_BY_WEIGHT_CLASS);
  return FONT_BY_WEIGHT_CLASS[weightClass ?? ""] ?? "Roboto_400Regular";
}

// `display` is the heading type: Jersey 10, uppercased. `label` is the small
// printed type on a stub (dates, venues, who posted, counts): JetBrains Mono,
// uppercased and spaced out. Size, leading and color stay in className.
const VARIANT_CLASS = {
  body: "",
  display: "font-display uppercase",
  label: "font-mono uppercase tracking-widest",
} as const;

// A `label`'s sizes: `xs` for the tiniest print (a strip on a card),
// `sm` for most labels, `md` for one that's read first (a date line,
// an action).
const LABEL_SIZE = {
  xs: "text-[9px]",
  sm: "text-[10px]",
  md: "text-[11px]",
} as const;

export function Text({
  variant = "body",
  size,
  className = "",
  style,
  ...props
}: TextProps & { variant?: keyof typeof VARIANT_CLASS; size?: keyof typeof LABEL_SIZE; className?: string }) {
  const classes = `${VARIANT_CLASS[variant]} ${size ? LABEL_SIZE[size] : ""} ${className}`.replace(/\s+/g, " ").trim();
  const fontFamily = resolveFontFamily(classes);
  return <RNText className={classes} style={fontFamily ? [{ fontFamily }, style] : style} {...props} />;
}
