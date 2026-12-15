import type { Href } from "expo-router";
import { Link } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";

import { PressScale } from "./PressScale";
import { LoadingFade } from "./Skeleton";
import { colors } from "@/lib/colors";

// Paper panels: square-cornered, flat on the wall. `neutral` is the
// near-black panel (DJ page panels, people, form sections); `primary` is the
// electric violet paper and `accent` the near-black one it alternates with.
// `light` and `outline` are a night's stub (see PAPERS): light paper, and
// near-black card with a hairline edge.
const TINTS = {
  neutral: { className: "bg-zine-panel/90 border border-white/10", color: colors.zine.panel },
  primary: { className: "bg-zine-purple", color: colors.zine.purple },
  accent: { className: "bg-zine-red", color: colors.zine.red },
  light: { className: "bg-stub-light", color: colors.stub.light },
  outline: { className: "bg-stub-dark border border-stub-edge", color: colors.stub.dark },
} as const;

// Loading placeholders: the same papers, faded to unprinted stock.
const BLANK_TINTS = {
  neutral: "bg-zine-panel/40 border border-white/5",
  primary: "bg-zine-purple/30",
  accent: "bg-zine-red/50 border border-white/5",
  light: "bg-stub-light/25",
  outline: "bg-stub-dark/60 border border-stub-edge/60",
} as const;

export type CardTint = keyof typeof TINTS;

/** Each card tint's paper color, for what's drawn to match it (the share
 * image). */
export const CARD_COLORS: Record<CardTint, string> = {
  primary: TINTS.primary.color,
  accent: TINTS.accent.color,
  neutral: TINTS.neutral.color,
  light: TINTS.light.color,
  outline: TINTS.outline.color,
};

// What's printed on each stub: the main text color, the lighter ink for
// small printed labels, the violet rule under its date and the poster's
// @handle, a panel for a track, and a
// placeholder for missing photos. `light` says the stock is light, for
// pieces that pick dark text for it (tracks, tags).
const PAPERS = {
  light: {
    tint: "light",
    light: true,
    textClassName: "text-ink",
    inkClassName: "text-ink/60",
    ruleClassName: "bg-primary",
    handleClassName: "text-primary",
    borderClassName: "border-ink/15",
    trackClassName: "border border-ink/15",
    idClassName: "border border-dashed border-ink",
    photoPlaceholderClassName: "bg-photo-placeholder-violet",
    photoSilhouetteClassName: "text-photo-silhouette-violet",
  },
  dark: {
    tint: "outline",
    light: false,
    textClassName: "text-paper",
    inkClassName: "text-paper/60",
    ruleClassName: "bg-primary",
    handleClassName: "text-paper",
    borderClassName: "border-stub-edge",
    trackClassName: "bg-black/40",
    idClassName: "bg-paper",
    photoPlaceholderClassName: "bg-photo-placeholder",
    photoSilhouetteClassName: "text-photo-silhouette",
  },
} as const;

export type Paper = (typeof PAPERS)[keyof typeof PAPERS];

/** The Skeleton tone for blocks on a blank card of `tint`: dark ink on the
 * violet, light blocks on the near-black ones. */
export function skeletonTone(tint: CardTint): "paper" | "wall" {
  return tint === "primary" || tint === "light" ? "paper" : "wall";
}

/** Light and dark stubs taking turns down a list, by the item's index. */
export function paperAt(index: number): Paper {
  return index % 2 ? PAPERS.dark : PAPERS.light;
}

/** The paper for a tint handed along from elsewhere (a route param), so a
 * card opened from a list keeps its stock; anything else is light. */
export function paperFor(tint: string | undefined): Paper {
  return tint === PAPERS.dark.tint ? PAPERS.dark : PAPERS.light;
}

export function Card({
  href,
  tint = "neutral",
  blank = false,
  flush = false,
  className = "",
  children,
}: {
  // Omit for a non-interactive card (e.g. a loading skeleton in the same frame).
  href?: Href;
  tint?: CardTint;
  // Faded, unprinted paper for a loading skeleton: no shadow, held back and
  // faded in like Skeleton. Put `tone="paper"` Skeletons on it.
  blank?: boolean;
  // No padding, for a card laid out in full-width bands (a night's stub).
  flush?: boolean;
  // Extra classes for the paper itself (padding, overflow…).
  className?: string;
  children: ReactNode;
}) {
  const tintClass = blank ? BLANK_TINTS[tint] : TINTS[tint].className;

  const paper = <View className={`${flush ? "" : "p-4"} ${tintClass} ${className}`}>{children}</View>;

  if (blank) return <LoadingFade>{paper}</LoadingFade>;

  if (!href) return <View className="shadow-lg shadow-black/60">{paper}</View>;

  return (
    <Link href={href} asChild>
      <PressScale scaleTo={0.985} className="shadow-lg shadow-black/60">
        {paper}
      </PressScale>
    </Link>
  );
}
