import { View } from "react-native";

import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";

/** What a list shows with nothing in it. A plain line of text, or, with an
 * `icon` (and optionally a `title`), a dashed box around them, for a
 * screen that is nothing but the list (notifications, followers). */
export function EmptyState({
  message,
  title,
  icon,
  className = "",
}: {
  message: string;
  title?: string;
  icon?: IconName;
  className?: string;
}) {
  if (!icon && !title) return <Text className={`text-center text-paper/60 ${className}`}>{message}</Text>;
  return (
    <View className={`items-center gap-2 border border-dashed border-paper/20 px-6 py-8 ${className}`}>
      {!!icon && <Icon name={icon} size={28} className="text-paper/50" />}
      {!!title && (
        <Text variant="display" className="text-2xl text-paper">
          {title}
        </Text>
      )}
      <Text className="text-center text-sm text-paper/60">{message}</Text>
    </View>
  );
}
