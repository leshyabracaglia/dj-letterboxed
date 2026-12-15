import { Pressable, View } from "react-native";

import { Text } from "./Text";

/** A section's heading: its name in display type, an optional count or
 * summary printed small beside it (`meta`: "3 CLUBS · 2 CITIES"), and an
 * optional action on the right (`action`: "SEE ALL"). */
export function SectionTitle({
  children,
  meta,
  action,
}: {
  children: string;
  meta?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="shrink flex-row items-baseline gap-2.5">
        <Text variant="display" className="text-2xl leading-7 text-paper/85">
          {children}
        </Text>
        {!!meta && (
          <Text variant="label" size="sm" numberOfLines={1} className="shrink text-paper/50">
            {meta}
          </Text>
        )}
      </View>
      {!!action && (
        <Pressable onPress={action.onPress} hitSlop={8} accessibilityRole="button">
          <Text variant="label" size="md" className="text-paper/70 underline">
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
