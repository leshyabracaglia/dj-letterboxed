import { View } from "react-native";

import { Skeleton } from "./Skeleton";
import { Text } from "./Text";

/** One of a row of big counts (a profile's nights/DJs/clubs, a venue's
 * nights and check-ins): the number over its printed label, a skeleton
 * while it's `undefined`. Rows share the width equally. */
export function Stat({ value, label }: { value: number | undefined; label: string }) {
  return (
    <View className="flex-1 items-center">
      {value === undefined ? (
        <Skeleton className="h-8 w-10" />
      ) : (
        <Text className="pt-1.5 font-numeric text-[40px] leading-[42px] text-paper">{value}</Text>
      )}
      <Text variant="label" size="sm" className="text-paper/50">
        {label}
      </Text>
    </View>
  );
}
