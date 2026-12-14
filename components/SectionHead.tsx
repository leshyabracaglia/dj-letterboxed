import { Pressable, View } from "react-native";

import { Text } from "@/components/ui";

// A section's heading (on a profile, a venue's page): its name in display type, what's in
// it printed small beside it ("3 CLUBS · 2 CITIES"), and an optional action
// on the right ("SEE ALL").
export function SectionHead({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="shrink flex-row items-baseline gap-2.5">
        <Text variant="display" className="text-xl text-paper/85">
          {title}
        </Text>
        {!!meta && (
          <Text variant="label" numberOfLines={1} className="shrink text-[10px] text-paper/50">
            {meta}
          </Text>
        )}
      </View>
      {!!action && (
        <Pressable onPress={action.onPress} hitSlop={8} accessibilityRole="button">
          <Text variant="label" className="text-[11px] text-paper/70 underline">
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
