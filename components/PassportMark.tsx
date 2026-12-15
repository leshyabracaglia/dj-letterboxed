import { View } from "react-native";

import { Text } from "@/components/ui";

// Whether the venue is in your passport: a ringed stamp and how many nights
// you've been if you have, a dashed ring (an empty stamp slot) if it'd be a
// new club. `compact` leaves out the count, for a narrow tile.
export function PassportMark({ visits, compact = false }: { visits: number; compact?: boolean }) {
  return (
    <View className="flex-row items-center gap-1">
      <View
        className={`h-2.5 w-2.5 rounded-full border-[1.5px] ${visits ? "border-paper" : "border-dashed border-paper/50"}`}
      />
      <Text variant="label" size="xs" className={visits ? "text-paper" : "text-paper/50"}>
        {visits > 1 && !compact ? `In your passport · ${visits} nights` : visits ? "In your passport" : "New club"}
      </Text>
    </View>
  );
}
