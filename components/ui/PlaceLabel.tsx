import { View } from "react-native";

import { Icon } from "./Icon";
import { Text } from "./Text";

/** Where something is (a club's city, where someone's based): a violet pin
 * and the place in small printed type. */
export function PlaceLabel({ children, size = "sm" }: { children: string; size?: "sm" | "md" }) {
  return (
    <View className="shrink flex-row items-center gap-1">
      <Icon name="location-sharp" size={size === "md" ? 12 : 11} className="text-primary-dark" />
      <Text variant="label" size={size} className="shrink text-primary-dark" numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}
