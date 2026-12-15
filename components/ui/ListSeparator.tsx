import { View } from "react-native";

// Space between stacked paper cards in a plain View (a `gap` class, for
// laying them out without a FlatList): room for the night stamp hanging 20px
// off a card's bottom corner.
export const PAPER_CARD_GAP = "gap-7";

// Space between a FlatList's items, as its ItemSeparatorComponent (a
// FlatList's content can't take a gap: it would also space out the header,
// footer and virtualized blanks). Paper card ones match PAPER_CARD_GAP.

export function RowSeparator() {
  return <View className="h-2" />;
}

export function CardSeparator() {
  return <View className="h-4" />;
}

export function PaperCardSeparator() {
  return <View className="h-7" />;
}

/** A thin rule between rows straight on the wall (people, settings,
 * dropdown results). `inset` starts it that far in, to line up with the
 * row's text past an avatar. */
export function Hairline({ inset = 0, className = "" }: { inset?: number; className?: string }) {
  return <View className={`h-px bg-paper/10 ${className}`} style={inset ? { marginLeft: inset } : undefined} />;
}
